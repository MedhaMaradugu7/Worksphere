const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Organization = require("../models/Organization");
const OrganizationMembership = require("../models/OrganizationMembership");
const RefreshSession = require("../models/RefreshSession");
const AccountToken = require("../models/AccountToken");
const OAuthTransaction = require("../models/OAuthTransaction");
const env = require("../config/env");
const {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  CSRF_COOKIE,
  randomToken,
  sha256,
  signAccessToken,
  issueSession,
  clearAuthCookies,
  rotateRefreshToken,
  revokeFamily,
  revokeSessionByRawToken,
  revokeAllUserSessions,
} = require("../utils/token");
const { roleLabel } = require("../utils/permissions");
const mailer = require("../utils/mailer");
const auditService = require("../services/auditService");
const emailValidator = require("../utils/emailValidator");
const pwnedPassword = require("../utils/pwnedPassword");
const googleOAuth = require("../utils/googleOAuth");

const OAUTH_TX_COOKIE = "ws_oauth_tx";

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

// Precomputed dummy hash so login always runs a bcrypt comparison,
// keeping response timing similar for unknown emails (anti-enumeration).
let dummyHashPromise = null;
const getDummyHash = () => {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt.hash("workosphere-dummy-password", 10);
  }
  return dummyHashPromise;
};

const publicUser = (user) => (typeof user.toSafeJSON === "function" ? user.toSafeJSON() : user);

/**
 * Build the /me payload: user + organizations with org-scoped roles +
 * active organization. Never includes password hashes or tokens.
 */
async function buildMePayload(user) {
  const memberships = await OrganizationMembership.find({
    user: user._id,
    status: "active",
  }).sort({ createdAt: 1 });

  const orgIds = memberships.map((m) => m.organization);
  const organizations = await Organization.find({ _id: { $in: orgIds }, status: "active" });

  const orgById = new Map(organizations.map((o) => [String(o._id), o]));
  const orgList = memberships
    .filter((m) => orgById.has(String(m.organization)))
    .map((m) => {
      const org = orgById.get(String(m.organization));
      return {
        _id: org._id,
        name: org.name,
        slug: org.slug,
        role: m.role,
        roleLabel: roleLabel(m.role),
      };
    });

  let activeOrganization = null;
  const activeId = user.activeOrganizationId ? String(user.activeOrganizationId) : null;
  if (activeId) {
    activeOrganization = orgList.find((o) => String(o._id) === activeId) || null;
  }
  if (!activeOrganization && orgList.length > 0) {
    activeOrganization = orgList[0];
  }

  let safeUser = publicUser(user);
  if (typeof user.hasLocalPassword !== "boolean" && !user.password) {
    const pwExists = Boolean(await User.exists({ _id: user._id, password: { $nin: [null, ""] } }));
    safeUser = { ...safeUser, hasPassword: pwExists };
  }

  return {
    user: safeUser,
    organizations: orgList,
    activeOrganization,
    activeOrganizationId: activeOrganization ? activeOrganization._id : null,
    hasOrganization: orgList.length > 0,
  };
}

const sendAuthResponse = async (res, statusCode, user, req, familyId, extra = {}) => {
  await issueSession(res, user, { req, familyId });
  const me = await buildMePayload(user);
  res.status(statusCode).json({ success: true, data: { ...me, ...extra } });
};

const register = async (req, res, next) => {
  try {
    const { name, password } = req.body;
    const emailCheck = await emailValidator.validateEmailDeliverability(req.body.email);
    if (!emailCheck.valid) {
      const err = createError(400, emailCheck.message);
      err.code = emailCheck.code;
      err.suggestion = emailCheck.suggestion;
      return next(err);
    }

    const email = emailCheck.normalizedEmail;
    const exists = await User.findOne({ email });
    if (exists) return next(createError(400, "User already exists"));

    const breachCheck = await pwnedPassword.assertPasswordNotCompromised(password);

    // NOTE: role is intentionally NOT read from the body. New users
    // start with no organization and no privileges; roles are granted
    // only via organization creation/invitation/membership management.
    const user = await User.create({ name, email, password, hasLocalPassword: true });
    return sendAuthResponse(res, 201, user, req, undefined, {
      securityChecks: {
        emailDnsStatus: emailCheck.dnsStatus,
        passwordBreachStatus: breachCheck.status,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const email = emailValidator.normalizeEmail(req.body.email);
    const { password } = req.body;
    const user = await User.findOne({ email }).select("+password");

    // Constant-time-ish path: always run a bcrypt comparison.
    const hashToCheck = user?.password ? user.password : await getDummyHash();
    const passwordOk = await bcrypt.compare(password, hashToCheck);

    if (!user || !user.password || !passwordOk) {
      return next(createError(401, "Invalid email or password"));
    }

    return sendAuthResponse(res, 200, user, req);
  } catch (error) {
    return next(error);
  }
};

const refresh = async (req, res, next) => {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE] || req.cookies?.refresh_token;
    if (!rawRefresh) {
      return next(createError(401, "No refresh token"));
    }

    let rotated;
    try {
      rotated = await rotateRefreshToken(rawRefresh, req);
    } catch (error) {
      if (error.reuse && error.familyId) {
        // Theft signal: kill the entire token family.
        await revokeFamily(error.familyId);
        clearAuthCookies(res);
      }
      return next(createError(401, "Invalid refresh token"));
    }

    const user = await User.findById(rotated.session.user).select("-password");
    if (!user) {
      clearAuthCookies(res);
      return next(createError(401, "Invalid refresh token"));
    }

    // rotated.rawRefresh is the new raw token; set cookies to match it.
    const secure = env.crossSiteCookies || env.isProduction;
    const sameSite = env.crossSiteCookies ? "none" : "lax";
    res.cookie(ACCESS_COOKIE, signAccessToken(user._id), {
      httpOnly: true,
      path: "/",
      secure,
      sameSite,
      maxAge: env.ACCESS_TOKEN_TTL_MIN * 60 * 1000,
    });
    res.cookie(REFRESH_COOKIE, rotated.rawRefresh, {
      httpOnly: true,
      path: "/",
      secure,
      sameSite,
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
    // Re-issue the CSRF cookie only if the client lost it.
    if (!req.cookies?.[CSRF_COOKIE]) {
      res.cookie(CSRF_COOKIE, randomToken(24), {
        httpOnly: false,
        path: "/",
        secure,
        sameSite,
        maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      });
    }

    const me = await buildMePayload(user);
    return res.status(200).json({ success: true, data: me });
  } catch (error) {
    return next(error);
  }
};

const logout = async (req, res, next) => {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE] || req.cookies?.refresh_token;
    await revokeSessionByRawToken(rawRefresh);
    clearAuthCookies(res);
    return res.status(200).json({ success: true, message: "Logged out" });
  } catch (error) {
    return next(error);
  }
};

const me = async (req, res, next) => {
  try {
    const data = await buildMePayload(req.user);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

// ---- Phases 4-7: password reset / change / email verification -----------

const mintAccountToken = async (userId, purpose, ttlMs) => {
  const rawToken = randomToken(32);
  await AccountToken.updateMany(
    { user: userId, purpose, usedAt: null },
    { usedAt: new Date() }
  );
  const doc = await AccountToken.create({
    user: userId,
    purpose,
    tokenHash: sha256(rawToken),
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return { rawToken, doc };
};

// Atomically consume a token: exactly one concurrent caller wins.
const consumeAccountToken = async (rawToken, purpose) => {
  if (!rawToken) return null;
  return AccountToken.findOneAndUpdate(
    {
      tokenHash: sha256(rawToken),
      purpose,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { usedAt: new Date() },
    { new: true }
  );
};

const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (user) {
      try {
        const { rawToken } = await mintAccountToken(
          user._id,
          "password-reset",
          env.PASSWORD_RESET_TTL_MIN * 60 * 1000
        );
        const base = String(env.clientBaseUrl || "http://localhost:5173").replace(/\/$/, "");
        const url = `${base}/reset-password?token=${encodeURIComponent(rawToken)}`;
        await mailer.sendPasswordResetEmail(user.email, url);
        await auditService.recordAudit({
          organizationId: user.activeOrganizationId || null,
          actor: user,
          action: "auth.password_reset_requested",
          entityType: "auth",
          entityId: user._id,
          summary: `Password reset requested for ${user.email}`,
          req,
        });
      } catch (mailError) {
        // Never leak failures (or tokens) to the caller.
        console.error("[auth] forgot-password mail failed");
      }
    }
    // Identical generic response whether or not the email exists.
    return res.status(200).json({
      success: true,
      message: "If an account exists for that email, a password reset link has been sent.",
    });
  } catch (error) {
    return next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;
    const consumed = await consumeAccountToken(token, "password-reset");
    if (!consumed) {
      return next(createError(400, "This reset link is invalid or has expired"));
    }
    const user = await User.findById(consumed.user).select("+password");
    if (!user) return next(createError(400, "This reset link is invalid or has expired"));

    await pwnedPassword.assertPasswordNotCompromised(password);

    user.password = password; // pre-save hook hashes & marks hasLocalPassword=true
    await user.save();
    await revokeAllUserSessions(user._id);
    await auditService.recordAudit({
      organizationId: user.activeOrganizationId || null,
      actor: user,
      action: "auth.password_reset",
      entityType: "auth",
      entityId: user._id,
      summary: `Password reset completed for ${user.email}`,
      req,
    });
    return res.status(200).json({ success: true, message: "Password updated. Please sign in again." });
  } catch (error) {
    return next(error);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id).select("+password");
    if (!user || !user.password) {
      return next(createError(400, "No local password is set on this account. Use Set Password first."));
    }
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return next(createError(400, "Current password is incorrect"));
    }

    await pwnedPassword.assertPasswordNotCompromised(newPassword);

    user.password = newPassword;
    await user.save();

    // Revoke every other session; rotate the current refresh chain so
    // this device keeps working with fresh credentials.
    const rawRefresh = req.cookies?.[REFRESH_COOKIE] || req.cookies?.refresh_token;
    const current = rawRefresh
      ? await RefreshSession.findOne({ tokenHash: sha256(rawRefresh), user: user._id })
      : null;
    await RefreshSession.updateMany(
      { user: user._id, revokedAt: null, ...(current ? { _id: { $ne: current._id } } : {}) },
      { revokedAt: new Date() }
    );
    if (current) {
      // Fresh family for the current device; old refresh dies here.
      current.revokedAt = new Date();
      await current.save();
      await issueSession(res, user, { req });
    }
    await auditService.recordAudit({
      organizationId: user.activeOrganizationId || null,
      actor: user,
      action: "auth.password_changed",
      entityType: "auth",
      entityId: user._id,
      summary: `Password changed for ${user.email}`,
      req,
    });
    return res.status(200).json({ success: true, message: "Password changed" });
  } catch (error) {
    return next(error);
  }
};

const requestEmailVerification = async (req, res, next) => {
  try {
    const user = req.user;
    if (user.emailVerifiedAt) {
      return res.status(200).json({ success: true, message: "Email already verified" });
    }
    const { rawToken } = await mintAccountToken(
      user._id,
      "email-verification",
      env.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000
    );
    const base = String(env.clientBaseUrl || "http://localhost:5173").replace(/\/$/, "");
    const url = `${base}/verify-email?token=${encodeURIComponent(rawToken)}`;
    try {
      await mailer.sendEmailVerification(user.email, url);
    } catch {
      console.error("[auth] verification mail failed");
    }
    return res.status(200).json({ success: true, message: "Verification email sent" });
  } catch (error) {
    return next(error);
  }
};

const confirmEmailVerification = async (req, res, next) => {
  try {
    const consumed = await consumeAccountToken(req.body.token, "email-verification");
    if (!consumed) {
      return next(createError(400, "This verification link is invalid or has expired"));
    }
    const updatedUser = await User.findByIdAndUpdate(
      consumed.user,
      { emailVerifiedAt: new Date() },
      { new: true }
    );
    if (updatedUser) {
      await auditService.recordAudit({
        organizationId: updatedUser.activeOrganizationId || null,
        actor: updatedUser,
        action: "auth.email_verified",
        entityType: "auth",
        entityId: updatedUser._id,
        summary: `Email verified for ${updatedUser.email}`,
        req,
      });
    }
    return res.status(200).json({ success: true, message: "Email verified" });
  } catch (error) {
    return next(error);
  }
};

// ---- Pre-auth security helpers (rate-limited, anti-enumeration) ---------

const validateEmailCheck = async (req, res, next) => {
  try {
    const result = await emailValidator.validateEmailDeliverability(req.body.email);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
};

const checkPasswordBreachEndpoint = async (req, res, next) => {
  try {
    const result = await pwnedPassword.checkPasswordBreach(req.body.password);
    return res.status(200).json({
      success: true,
      data: {
        checked: result.checked,
        status: result.status,
        compromised: result.compromised,
        safe: result.safe,
        message: result.message,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getAuthProviders = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      googleEnabled: env.googleOAuthConfigured,
    },
  });
};

// ---- Local password creation for Google-only accounts -------------------

const setPassword = async (req, res, next) => {
  try {
    const { password } = req.body;
    const user = await User.findById(req.user._id).select("+password");
    if (!user) return next(createError(404, "Account not found"));
    if (user.password) {
      return next(createError(400, "A local password is already set. Use Change Password instead."));
    }

    await pwnedPassword.assertPasswordNotCompromised(password);

    user.password = password;
    user.hasLocalPassword = true;
    await user.save();

    await auditService.recordAudit({
      organizationId: user.activeOrganizationId || null,
      actor: user,
      action: "auth.password_created",
      entityType: "auth",
      entityId: user._id,
      summary: `Created local password for ${user.email}`,
      req,
    });

    const me = await buildMePayload(user);
    return res.status(200).json({
      success: true,
      message: "Local password created. You can now sign in with email and password as well.",
      data: me,
    });
  } catch (error) {
    return next(error);
  }
};

// ---- Google OAuth 2.0 / OIDC (Authorization Code + PKCE + state + nonce)

const sanitizeNextPath = (rawNext) => {
  if (!rawNext || typeof rawNext !== "string") return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  return trimmed.slice(0, 500);
};

const oauthTxCookieOptions = () => {
  const secure = env.crossSiteCookies || env.isProduction;
  return {
    httpOnly: true,
    path: "/",
    secure,
    sameSite: env.crossSiteCookies ? "none" : "lax",
    maxAge: 10 * 60 * 1000,
  };
};

const createOAuthStartState = async ({ res, intent, userId = null, nextPath = null }) => {
  const { codeVerifier, codeChallenge } = googleOAuth.generatePkcePair();
  const rawState = randomToken(32);
  const rawNonce = randomToken(32);
  const rawTxSecret = randomToken(32);

  await OAuthTransaction.create({
    stateHash: sha256(rawState),
    txSecretHash: sha256(rawTxSecret),
    nonce: rawNonce,
    codeVerifier,
    intent,
    user: userId,
    nextPath,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  res.cookie(OAUTH_TX_COOKIE, rawTxSecret, oauthTxCookieOptions());

  return googleOAuth.buildGoogleAuthorizeUrl({
    clientId: env.GOOGLE_CLIENT_ID,
    redirectUri: env.GOOGLE_CALLBACK_URL,
    state: rawState,
    nonce: rawNonce,
    codeChallenge,
  });
};

const googleStart = async (req, res, next) => {
  try {
    const clientBase = String(env.clientBaseUrl || "http://localhost:5173").replace(/\/$/, "");
    if (!env.googleOAuthConfigured) {
      return res.redirect(302, `${clientBase}/login?oauthError=google_not_configured`);
    }
    const nextPath = sanitizeNextPath(req.query.next);
    const authorizeUrl = await createOAuthStartState({ res, intent: "login", nextPath });
    return res.redirect(302, authorizeUrl);
  } catch (error) {
    return next(error);
  }
};

const googleLinkStart = async (req, res, next) => {
  try {
    if (!env.googleOAuthConfigured) {
      return next(createError(400, "Google OAuth is not configured on this server"));
    }
    if (req.user.googleId) {
      return next(createError(409, "A Google account is already linked to this user"));
    }
    const authorizeUrl = await createOAuthStartState({
      res,
      intent: "link",
      userId: req.user._id,
      nextPath: "/security",
    });
    return res.status(200).json({ success: true, data: { authorizeUrl } });
  } catch (error) {
    return next(error);
  }
};

const googleCallback = async (req, res) => {
  const clientBase = String(env.clientBaseUrl || "http://localhost:5173").replace(/\/$/, "");
  const txSecret = req.cookies?.[OAUTH_TX_COOKIE];
  res.clearCookie(OAUTH_TX_COOKIE, {
    httpOnly: true,
    path: "/",
    secure: env.crossSiteCookies || env.isProduction,
    sameSite: env.crossSiteCookies ? "none" : "lax",
  });

  const redirectError = (targetPath, code) =>
    res.redirect(302, `${clientBase}${targetPath}?oauthError=${encodeURIComponent(code)}`);

  try {
    if (!env.googleOAuthConfigured) {
      return redirectError("/login", "google_not_configured");
    }
    if (req.query.error) {
      return redirectError("/login", "access_denied");
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !state || !txSecret) {
      return redirectError("/login", "invalid_state");
    }

    const tx = await OAuthTransaction.findOneAndUpdate(
      {
        stateHash: sha256(state),
        txSecretHash: sha256(txSecret),
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { usedAt: new Date() },
      { new: true }
    );
    if (!tx) {
      return redirectError("/login", "invalid_state");
    }

    let profile;
    try {
      const tokenPayload = await googleOAuth.exchangeCodeForTokens({
        code,
        codeVerifier: tx.codeVerifier,
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        redirectUri: env.GOOGLE_CALLBACK_URL,
      });
      profile = await googleOAuth.verifyGoogleIdToken({
        idToken: tokenPayload.id_token,
        expectedAudience: env.GOOGLE_CLIENT_ID,
        expectedNonce: tx.nonce,
      });
    } catch {
      return redirectError(tx.intent === "link" ? "/security" : "/login", "oauth_verification_failed");
    }

    if (tx.intent === "link") {
      const targetUser = await User.findById(tx.user).select("+password");
      if (!targetUser) return redirectError("/login", "account_not_found");

      const duplicateGoogle = await User.findOne({
        googleId: profile.sub,
        _id: { $ne: targetUser._id },
      });
      if (duplicateGoogle) {
        return redirectError("/security", "google_already_linked_other");
      }
      if (targetUser.googleId && targetUser.googleId !== profile.sub) {
        return redirectError("/security", "google_already_linked");
      }

      targetUser.googleId = profile.sub;
      targetUser.googleEmail = profile.email;
      if (!targetUser.emailVerifiedAt && targetUser.email === profile.email) {
        targetUser.emailVerifiedAt = new Date();
      }
      await targetUser.save();

      await auditService.recordAudit({
        organizationId: targetUser.activeOrganizationId || null,
        actor: targetUser,
        action: "auth.google_linked",
        entityType: "auth",
        entityId: targetUser._id,
        summary: `Linked Google account to ${targetUser.email}`,
        req,
      });

      return res.redirect(302, `${clientBase}/security?google=linked`);
    }

    // Login / Registration flow: match ONLY by Google's immutable subject ID (`sub`).
    let user = await User.findOne({ googleId: profile.sub }).select("+password");
    if (!user) {
      // Never auto-link existing password accounts solely by matching email address.
      const existingByEmail = await User.findOne({ email: profile.email });
      if (existingByEmail) {
        await auditService.recordAudit({
          organizationId: existingByEmail.activeOrganizationId || null,
          actor: existingByEmail,
          action: "auth.google_link_required",
          entityType: "auth",
          entityId: existingByEmail._id,
          summary: `Blocked automatic Google login onto existing password account ${existingByEmail.email}`,
          req,
        });
        const nextQuery = tx.nextPath ? `&next=${encodeURIComponent(tx.nextPath)}` : "";
        return res.redirect(302, `${clientBase}/login?oauthError=link_required${nextQuery}`);
      }

      user = await User.create({
        name: profile.name,
        email: profile.email,
        password: null,
        hasLocalPassword: false,
        googleId: profile.sub,
        googleEmail: profile.email,
        emailVerifiedAt: new Date(),
      });

      await auditService.recordAudit({
        organizationId: null,
        actor: user,
        action: "auth.google_registered",
        entityType: "auth",
        entityId: user._id,
        summary: `Registered Google-authenticated user ${user.email}`,
        req,
      });
    } else {
      if (user.googleEmail !== profile.email) {
        user.googleEmail = profile.email;
        await user.save();
      }
      await auditService.recordAudit({
        organizationId: user.activeOrganizationId || null,
        actor: user,
        action: "auth.google_login",
        entityType: "auth",
        entityId: user._id,
        summary: `Google sign-in for ${user.email}`,
        req,
      });
    }

    await issueSession(res, user, { req });
    const me = await buildMePayload(user);
    const destination = tx.nextPath || (me.hasOrganization ? "/dashboard" : "/onboarding");
    return res.redirect(302, `${clientBase}${destination}`);
  } catch {
    return redirectError("/login", "oauth_failed");
  }
};

const unlinkGoogle = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+password");
    if (!user) return next(createError(404, "Account not found"));
    if (!user.googleId) {
      return next(createError(400, "No Google account is linked"));
    }
    if (!user.password) {
      const err = createError(
        400,
        "Create a local password before unlinking Google so you do not lose access to your account."
      );
      err.code = "AUTH_METHOD_REQUIRED";
      return next(err);
    }

    const validPassword = await bcrypt.compare(req.body.currentPassword, user.password);
    if (!validPassword) {
      return next(createError(400, "Current password is incorrect"));
    }

    user.googleId = null;
    user.googleEmail = null;
    await user.save();

    await auditService.recordAudit({
      organizationId: user.activeOrganizationId || null,
      actor: user,
      action: "auth.google_unlinked",
      entityType: "auth",
      entityId: user._id,
      summary: `Unlinked Google account from ${user.email}`,
      req,
    });

    const me = await buildMePayload(user);
    return res.status(200).json({
      success: true,
      message: "Google account unlinked",
      data: me,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  register,
  login,
  refresh,
  logout,
  me,
  forgotPassword,
  resetPassword,
  changePassword,
  setPassword,
  requestEmailVerification,
  confirmEmailVerification,
  validateEmailCheck,
  checkPasswordBreachEndpoint,
  getAuthProviders,
  googleStart,
  googleLinkStart,
  googleCallback,
  unlinkGoogle,
  buildMePayload,
};
