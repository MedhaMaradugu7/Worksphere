const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const env = require("../config/env");
const RefreshSession = require("../models/RefreshSession");

const ACCESS_COOKIE = env.crossSiteCookies ? "__Host-access_token" : "access_token";
const REFRESH_COOKIE = env.crossSiteCookies ? "__Host-refresh_token" : "refresh_token";
const CSRF_COOKIE = "csrf_token";

const sha256 = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
const newFamilyId = () => crypto.randomBytes(16).toString("hex");

const accessTtlSec = () => env.ACCESS_TOKEN_TTL_MIN * 60;
const refreshTtlMs = () => env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

// In production-cross-site mode cookies must be Secure + SameSite=None to
// travel between the Vercel frontend and the Render backend. __Host-
// prefixed cookies must additionally be Secure, Path=/ and have no Domain.
const baseCookieOptions = {
  httpOnly: true,
  path: "/",
  secure: env.crossSiteCookies || env.isProduction,
  sameSite: env.crossSiteCookies ? "none" : "lax",
};

function signAccessToken(userId) {
  return jwt.sign({ id: String(userId) }, env.JWT_ACCESS_SECRET, {
    expiresIn: accessTtlSec(),
  });
}

/**
 * Create a refresh session (raw token returned once, hash stored) and
 * set all auth cookies. Returns the raw refresh token string.
 */
async function issueSession(res, user, { familyId, req } = {}) {
  const rawRefresh = randomToken();
  const session = await RefreshSession.create({
    user: user._id,
    tokenHash: sha256(rawRefresh),
    familyId: familyId || newFamilyId(),
    expiresAt: new Date(Date.now() + refreshTtlMs()),
    userAgent: req?.headers?.["user-agent"]?.slice(0, 256) || "",
    ip: req?.ip || "",
  });

  res.cookie(ACCESS_COOKIE, signAccessToken(user._id), {
    ...baseCookieOptions,
    maxAge: accessTtlSec() * 1000,
  });
  res.cookie(REFRESH_COOKIE, rawRefresh, {
    ...baseCookieOptions,
    maxAge: refreshTtlMs(),
  });
  // Double-submit CSRF cookie: readable by JS, echoed in X-CSRF-Token.
  res.cookie(CSRF_COOKIE, randomToken(24), {
    httpOnly: false,
    path: "/",
    secure: env.crossSiteCookies || env.isProduction,
    sameSite: env.crossSiteCookies ? "none" : "lax",
    maxAge: refreshTtlMs(),
  });

  return { rawRefresh, session };
}

function clearAuthCookies(res) {
  const opts = { ...baseCookieOptions, expires: new Date(0) };
  res.cookie(ACCESS_COOKIE, "", opts);
  res.cookie(REFRESH_COOKIE, "", opts);
  res.cookie(CSRF_COOKIE, "", {
    httpOnly: false,
    path: "/",
    secure: env.crossSiteCookies || env.isProduction,
    sameSite: env.crossSiteCookies ? "none" : "lax",
    expires: new Date(0),
  });
}

/**
 * Rotate a refresh token.
 *
 * The presented session is claimed with a conditional update
 * (revokedAt: null). Atomically changing it from active to revoked is
 * the lock that ensures exactly one concurrent request can create a
 * successor. If claim loses the race, the successor created by the
 * winning request now owns the family, so the family is revoked and
 * the caller receives the theft/reuse signal rather than leaving two
 * divergent valid chains.
 *
 * Returns { rawRefresh, session, familyId }, or throws an error with
 * .reuse === true when an already-rotated or concurrently consumed
 * token is replayed.
 */
async function rotateRefreshToken(rawRefresh, req) {
  const hash = sha256(rawRefresh);
  const session = await RefreshSession.findOne({ tokenHash: hash });
  if (!session) {
    const err = new Error("Invalid refresh token");
    err.statusCode = 401;
    throw err;
  }

  if (session.revokedAt) {
    const err = new Error("Refresh token reuse detected");
    err.statusCode = 401;
    err.reuse = true;
    err.familyId = session.familyId;
    throw err;
  }
  if (session.expiresAt < new Date()) {
    const err = new Error("Refresh token expired");
    err.statusCode = 401;
    throw err;
  }

  const newRaw = randomToken();
  const successor = await RefreshSession.create({
    user: session.user,
    tokenHash: sha256(newRaw),
    familyId: session.familyId,
    expiresAt: new Date(Date.now() + refreshTtlMs()),
    userAgent: req?.headers?.["user-agent"]?.slice(0, 256) || "",
    ip: req?.ip || "",
  });

  const claimed = await RefreshSession.findOneAndUpdate(
    {
      _id: session._id,
      tokenHash: hash,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        revokedAt: new Date(),
        replacedBy: successor._id,
      },
    },
    { new: true }
  );

  if (!claimed) {
    // Another request consumed this exact token first. Revoke both
    // the attempted successor (created above) and the winning chain;
    // returning either token after a lost race would be unsafe.
    await RefreshSession.updateMany(
      { familyId: session.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    const err = new Error("Refresh token reuse detected");
    err.statusCode = 401;
    err.reuse = true;
    err.familyId = session.familyId;
    throw err;
  }

  return { rawRefresh: newRaw, session: successor, familyId: session.familyId };
}

async function revokeFamily(familyId) {
  await RefreshSession.updateMany(
    { familyId, revokedAt: null },
    { revokedAt: new Date() }
  );
}

// Revoke every refresh session for a user (password reset). Access
// tokens are short-lived JWTs and expire on their own; the refresh
// chain is what gets cut immediately.
async function revokeAllUserSessions(userId) {
  await RefreshSession.updateMany(
    { user: userId, revokedAt: null },
    { revokedAt: new Date() }
  );
}

async function revokeSessionByRawToken(rawRefresh) {
  if (!rawRefresh) return null;
  const session = await RefreshSession.findOne({ tokenHash: sha256(rawRefresh) });
  if (!session) return null;
  if (!session.revokedAt) {
    session.revokedAt = new Date();
    await session.save();
  }
  return session;
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  CSRF_COOKIE,
  sha256,
  randomToken,
  newFamilyId,
  signAccessToken,
  issueSession,
  clearAuthCookies,
  rotateRefreshToken,
  revokeFamily,
  revokeSessionByRawToken,
  revokeAllUserSessions,
};
