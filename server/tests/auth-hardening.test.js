const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");

const emailValidator = require("../src/utils/emailValidator");
const pwnedPassword = require("../src/utils/pwnedPassword");
const googleOAuth = require("../src/utils/googleOAuth");

jest.setTimeout(120000);

let mongoServer;
let app;

const { publicKey: rsaPub, privateKey: rsaPriv } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const publicJwk = {
  ...rsaPub.export({ format: "jwk" }),
  kid: "google-test-key-1",
  use: "sig",
  alg: "RS256",
};

const signGoogleToken = (claims = {}, { expiresIn = "10m", kid = "google-test-key-1" } = {}) =>
  jwt.sign(
    {
      iss: "https://accounts.google.com",
      aud: process.env.GOOGLE_CLIENT_ID,
      sub: "google-sub-1001",
      email: "oauth-user@gmail.com",
      email_verified: true,
      name: "OAuth User",
      ...claims,
    },
    rsaPriv,
    { algorithm: "RS256", expiresIn, keyid: kid }
  );

beforeAll(async () => {
  process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
  process.env.GOOGLE_CALLBACK_URL = "http://localhost:5000/api/auth/google/callback";

  mongoServer = await startTestDb();
  app = require("../src/app");
});

afterEach(() => {
  emailValidator.configureForTests(null);
  pwnedPassword.configureForTests(null);
  googleOAuth.configureForTests(null);
  jest.restoreAllMocks();
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Task 1: Advanced Email Validation", () => {
  it("normalizes emails, suggests provider typos without auto-changing, and rejects disposable or invalid domains", async () => {
    emailValidator.configureForTests({
      resolveMx: async (domain) => {
        if (domain === "invalid-mx.invalid" || domain === "gmial.com") {
          const err = new Error("Not found");
          err.code = "ENOTFOUND";
          throw err;
        }
        return [{ exchange: `mx.${domain}`, priority: 10 }];
      },
      resolve4: async () => {
        const err = new Error("Not found");
        err.code = "ENOTFOUND";
        throw err;
      },
      resolve6: async () => {
        const err = new Error("Not found");
        err.code = "ENOTFOUND";
        throw err;
      },
    });

    // Typo suggestion without modifying input
    const typoRes = await request(app)
      .post("/api/auth/validate-email")
      .send({ email: "  Alex.Test@GMIAL.COM " });
    expect(typoRes.status).toBe(200);
    expect(typoRes.body.data.normalizedEmail).toBe("alex.test@gmial.com");
    expect(typoRes.body.data.suggestion).toBe("alex.test@gmail.com");
    expect(typoRes.body.data.valid).toBe(false);
    expect(typoRes.body.data.note).toMatch(/cannot confirm mailbox existence/i);

    // Disposable domain rejected on validate-email and register
    const dispCheck = await request(app)
      .post("/api/auth/validate-email")
      .send({ email: "temp@sub.mailinator.com" });
    expect(dispCheck.status).toBe(200);
    expect(dispCheck.body.data.valid).toBe(false);
    expect(dispCheck.body.data.disposable).toBe(true);
    expect(dispCheck.body.data.code).toBe("DISPOSABLE_EMAIL");

    const dispReg = await request(app)
      .post("/api/auth/register")
      .send({ name: "Disp User", email: "temp@yopmail.com", password: "Uniqu3!Passphrase99" });
    expect(dispReg.status).toBe(400);
    expect(dispReg.body.code).toBe("DISPOSABLE_EMAIL");

    // Nonexistent domain rejected on register
    const badDomReg = await request(app)
      .post("/api/auth/register")
      .send({ name: "Bad Domain", email: "user@invalid-mx.invalid", password: "Uniqu3!Passphrase99" });
    expect(badDomReg.status).toBe(400);
    expect(badDomReg.body.code).toBe("INVALID_EMAIL_DOMAIN");
  });

  it("supports SMTP A-record fallback and handles transient DNS timeouts gracefully without account enumeration", async () => {
    emailValidator.configureForTests({
      resolveMx: async (domain) => {
        if (domain === "timeout-domain.org") {
          const err = new Error("Timed out");
          err.code = "ETIMEOUT";
          throw err;
        }
        const err = new Error("No MX");
        err.code = "ENODATA";
        throw err;
      },
      resolve4: async (domain) => {
        if (domain === "a-fallback.org") return ["93.184.216.34"];
        const err = new Error("No A");
        err.code = "ENODATA";
        throw err;
      },
      resolve6: async () => {
        const err = new Error("No AAAA");
        err.code = "ENODATA";
        throw err;
      },
    });

    const fallbackCheck = await request(app)
      .post("/api/auth/validate-email")
      .send({ email: "ops@a-fallback.org" });
    expect(fallbackCheck.status).toBe(200);
    expect(fallbackCheck.body.data.valid).toBe(true);
    expect(fallbackCheck.body.data.dnsStatus).toBe("valid");

    const timeoutReg = await request(app)
      .post("/api/auth/register")
      .send({ name: "DNS Timeout User", email: "dns-user@timeout-domain.org", password: "Uniqu3!Passphrase99" });
    expect(timeoutReg.status).toBe(201);
    expect(timeoutReg.body.data.securityChecks.emailDnsStatus).toBe("unavailable");

    // Same validate-email output regardless of whether email is registered
    const existingCheck = await request(app)
      .post("/api/auth/validate-email")
      .send({ email: "dns-user@timeout-domain.org" });
    const unseenCheck = await request(app)
      .post("/api/auth/validate-email")
      .send({ email: "unseen-user@timeout-domain.org" });
    expect(existingCheck.body.data.valid).toBe(unseenCheck.body.data.valid);
    expect(existingCheck.body.data.dnsStatus).toBe(unseenCheck.body.data.dnsStatus);
  });
});

describe("Task 2: Compromised Password Detection (HIBP k-anonymity)", () => {
  it("sends only 5-char SHA-1 prefix with Add-Padding, rejects compromised passwords, and reports API unavailability explicitly", async () => {
    const compromisedPw = "C0mpromised!Pass2026";
    const fullHash = pwnedPassword.sha1HexUpper(compromisedPw);
    const prefix = fullHash.slice(0, 5);
    const suffix = fullHash.slice(5);

    const hibpFetch = jest.fn(async (url, init) => {
      expect(url).toMatch(new RegExp(`/range/${prefix}$`));
      expect(url).not.toContain(suffix);
      expect(init.headers["Add-Padding"]).toBe("true");
      return {
        ok: true,
        status: 200,
        text: async () => `${suffix}:42\nFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0\n`,
      };
    });
    pwnedPassword.configureForTests(hibpFetch);

    const checkComp = await request(app)
      .post("/api/auth/check-password")
      .send({ password: compromisedPw });
    expect(checkComp.status).toBe(200);
    expect(checkComp.body.data.compromised).toBe(true);
    expect(checkComp.body.data.safe).toBe(false);

    const regComp = await request(app)
      .post("/api/auth/register")
      .send({ name: "Breach Test", email: "breach@example.com", password: compromisedPw });
    expect(regComp.status).toBe(400);
    expect(regComp.body.code).toBe("COMPROMISED_PASSWORD");

    // Clean password check
    pwnedPassword.configureForTests(async () => ({
      ok: true,
      status: 200,
      text: async () => "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:10\n",
    }));
    const cleanCheck = await request(app)
      .post("/api/auth/check-password")
      .send({ password: "Truly!Unique99Passphrase" });
    expect(cleanCheck.status).toBe(200);
    expect(cleanCheck.body.data.compromised).toBe(false);
    expect(cleanCheck.body.data.safe).toBe(true);

    // Outage explicitly returns checked: false, safe: null (never falsely reports safe: true)
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    pwnedPassword.configureForTests(async () => ({ ok: false, status: 503 }));
    const outCheck = await request(app)
      .post("/api/auth/check-password")
      .send({ password: "Truly!Unique99Passphrase" });
    expect(outCheck.status).toBe(200);
    expect(outCheck.body.data.checked).toBe(false);
    expect(outCheck.body.data.status).toBe("unavailable");
    expect(outCheck.body.data.safe).toBeNull();
    expect(errSpy.mock.calls.flat().join(" ")).not.toContain("Truly!Unique99Passphrase");
  });
});

describe("Tasks 3 & 4: Google OAuth PKCE/OIDC, Account Linking, Password Creation & Invitation Preservation", () => {
  it("completes PKCE + state + nonce Google registration, preserves invitations, blocks unauthenticated takeover, and enforces linking/unlinking rules", async () => {
    // Seed a traditional password user + organization + invitation for oauth-invitee@gmail.com
    const adminReg = await request(app)
      .post("/api/auth/register")
      .send({ name: "Org Admin", email: "org-admin@example.com", password: "Str0ng!AdminPass" });
    expect(adminReg.status).toBe(201);
    const adminJar = cookieJar(adminReg);

    const orgRes = await request(app)
      .post("/api/organizations")
      .set(authHeaders(adminJar))
      .send({ name: "OAuth Enterprise" });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.data._id;

    const invRes = await request(app)
      .post(`/api/organizations/${orgId}/invitations`)
      .set(authHeaders(adminJar))
      .send({ email: "oauth-invitee@gmail.com", role: "member" });
    expect(invRes.status).toBe(201);
    const inviteToken = invRes.body.data.token;
    const nextInvitePath = `/invitations/accept?token=${inviteToken}`;

    // 1. Start Google OAuth preserving ?next=invitation path
    const startRes = await request(app)
      .get(`/api/auth/google/start?next=${encodeURIComponent(nextInvitePath)}`);
    expect(startRes.status).toBe(302);
    const authUrl = new URL(startRes.headers.location);
    const state = authUrl.searchParams.get("state");
    const nonce = authUrl.searchParams.get("nonce");
    const codeChallenge = authUrl.searchParams.get("code_challenge");
    expect(state).toBeTruthy();
    expect(nonce).toBeTruthy();
    expect(codeChallenge).toBeTruthy();
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");

    const oauthJar = cookieJar(startRes);

    // 2. Reject invalid state or missing browser-binding cookie
    const badStateRes = await request(app)
      .get(`/api/auth/google/callback?code=fake&state=wrong-state`)
      .set("Cookie", oauthJar);
    expect(badStateRes.status).toBe(302);
    expect(badStateRes.headers.location).toContain("oauthError=invalid_state");

    const missingCookieRes = await request(app)
      .get(`/api/auth/google/callback?code=fake&state=${encodeURIComponent(state)}`);
    expect(missingCookieRes.status).toBe(302);
    expect(missingCookieRes.headers.location).toContain("oauthError=invalid_state");

    // 3. Reject bad nonce on Google ID token cleanly
    googleOAuth.configureForTests({
      jwks: [publicJwk],
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id_token: signGoogleToken({ nonce: "wrong-nonce", email: "oauth-invitee@gmail.com" }),
        }),
      }),
    });

    // Fresh start for bad nonce test
    const startBadNonce = await request(app).get("/api/auth/google/start");
    const urlBadNonce = new URL(startBadNonce.headers.location);
    const badNonceCb = await request(app)
      .get(`/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(urlBadNonce.searchParams.get("state"))}`)
      .set("Cookie", cookieJar(startBadNonce));
    expect(badNonceCb.status).toBe(302);
    expect(badNonceCb.headers.location).toContain("oauthError=oauth_verification_failed");

    // 4. Valid Google OAuth callback creates Google-only user, issues WorkSphere cookies, preserves invite ?next path
    googleOAuth.configureForTests({
      jwks: [publicJwk],
      fetchImpl: async (url, init) => {
        expect(url).toBe(googleOAuth.GOOGLE_TOKEN_ENDPOINT);
        const bodyParams = new URLSearchParams(init.body);
        const verifier = bodyParams.get("code_verifier");
        const recomputedChallenge = crypto
          .createHash("sha256")
          .update(verifier)
          .digest("base64")
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/g, "");
        expect(recomputedChallenge).toBe(codeChallenge);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id_token: signGoogleToken({
              sub: "google-sub-invitee-99",
              email: "oauth-invitee@gmail.com",
              name: "Google Invitee",
              nonce,
            }),
          }),
        };
      },
    });

    const cbOk = await request(app)
      .get(`/api/auth/google/callback?code=valid-code&state=${encodeURIComponent(state)}`)
      .set("Cookie", oauthJar);
    expect(cbOk.status).toBe(302);
    expect(cbOk.headers.location).toContain(nextInvitePath);

    const googleUserJar = cookieJar(cbOk);
    const meGoogle = await request(app).get("/api/auth/me").set(authHeaders(googleUserJar));
    expect(meGoogle.status).toBe(200);
    expect(meGoogle.body.data.user.googleLinked).toBe(true);
    expect(meGoogle.body.data.user.hasPassword).toBe(false);
    expect(meGoogle.body.data.hasOrganization).toBe(false);

    // State cannot be replayed
    const replay = await request(app)
      .get(`/api/auth/google/callback?code=valid-code&state=${encodeURIComponent(state)}`)
      .set("Cookie", oauthJar);
    expect(replay.headers.location).toContain("oauthError=invalid_state");

    // 5. Google user accepts organization invitation & remains member (never admin)
    const acceptRes = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(googleUserJar))
      .send({ token: inviteToken });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.organization.role).toBe("member");

    // 6. Returning Google user (now in org) routes to /dashboard
    const startReturn = await request(app).get("/api/auth/google/start");
    const urlReturn = new URL(startReturn.headers.location);
    googleOAuth.configureForTests({
      jwks: [publicJwk],
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id_token: signGoogleToken({
            sub: "google-sub-invitee-99",
            email: "oauth-invitee@gmail.com",
            nonce: urlReturn.searchParams.get("nonce"),
          }),
        }),
      }),
    });
    const cbReturn = await request(app)
      .get(`/api/auth/google/callback?code=code-return&state=${encodeURIComponent(urlReturn.searchParams.get("state"))}`)
      .set("Cookie", cookieJar(startReturn));
    expect(cbReturn.status).toBe(302);
    expect(cbReturn.headers.location).toMatch(/\/dashboard$/);

    // 7. Google-only user cannot unlink Google without a local password; after set-password they can login & unlink
    const unlinkDenied = await request(app)
      .post("/api/auth/google/unlink")
      .set(authHeaders(googleUserJar))
      .send({ currentPassword: "Anything1!" });
    expect(unlinkDenied.status).toBe(400);
    expect(unlinkDenied.body.code).toBe("AUTH_METHOD_REQUIRED");

    const setPw = await request(app)
      .post("/api/auth/set-password")
      .set(authHeaders(googleUserJar))
      .send({ password: "G00gle!UserPass99", confirmPassword: "G00gle!UserPass99" });
    expect(setPw.status).toBe(200);
    expect(setPw.body.data.user.hasPassword).toBe(true);

    const pwLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "oauth-invitee@gmail.com", password: "G00gle!UserPass99" });
    expect(pwLogin.status).toBe(200);

    const unlinkOk = await request(app)
      .post("/api/auth/google/unlink")
      .set(authHeaders(googleUserJar))
      .send({ currentPassword: "G00gle!UserPass99" });
    expect(unlinkOk.status).toBe(200);
    expect(unlinkOk.body.data.user.googleLinked).toBe(false);

    // 8. Do NOT auto-link existing password account solely by matching email
    const startTakeover = await request(app).get("/api/auth/google/start");
    const urlTakeover = new URL(startTakeover.headers.location);
    googleOAuth.configureForTests({
      jwks: [publicJwk],
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id_token: signGoogleToken({
            sub: "google-sub-attacker-777",
            email: "org-admin@example.com",
            nonce: urlTakeover.searchParams.get("nonce"),
          }),
        }),
      }),
    });
    const cbTakeover = await request(app)
      .get(`/api/auth/google/callback?code=code-takeover&state=${encodeURIComponent(urlTakeover.searchParams.get("state"))}`)
      .set("Cookie", cookieJar(startTakeover));
    expect(cbTakeover.status).toBe(302);
    expect(cbTakeover.headers.location).toContain("oauthError=link_required");
    expect(cbTakeover.headers["set-cookie"]?.some((c) => c.startsWith("access_token=ey"))).toBeFalsy();

    // 9. Explicit authenticated account linking works for org-admin@example.com
    const linkStart = await request(app)
      .post("/api/auth/google/link/start")
      .set(authHeaders(adminJar))
      .send({});
    expect(linkStart.status).toBe(200);
    const linkUrl = new URL(linkStart.body.data.authorizeUrl);
    const linkJar = [adminJar, cookieJar(linkStart)].join("; ");

    googleOAuth.configureForTests({
      jwks: [publicJwk],
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id_token: signGoogleToken({
            sub: "google-sub-admin-777",
            email: "admin-personal@gmail.com",
            nonce: linkUrl.searchParams.get("nonce"),
          }),
        }),
      }),
    });

    const linkCb = await request(app)
      .get(`/api/auth/google/callback?code=link-code&state=${encodeURIComponent(linkUrl.searchParams.get("state"))}`)
      .set("Cookie", linkJar);
    expect(linkCb.status).toBe(302);
    expect(linkCb.headers.location).toContain("/security?google=linked");

    const adminAfterLink = await request(app).get("/api/auth/me").set(authHeaders(adminJar));
    expect(adminAfterLink.body.data.user.googleLinked).toBe(true);
    expect(adminAfterLink.body.data.user.googleEmail).toBe("admin-personal@gmail.com");
  });
});
