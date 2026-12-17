const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_ENDPOINT = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const DEFAULT_TIMEOUT_MS = 8000;

let jwksCache = { keys: [], expiresAt: 0 };
let testOverrides = null;

function configureForTests(overrides = null) {
  testOverrides = overrides;
  if (!overrides) {
    jwksCache = { keys: [], expiresAt: 0 };
  }
}

function base64UrlEncode(buffer) {
  return Buffer.from(buffer)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function generatePkcePair() {
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const challengeDigest = crypto.createHash("sha256").update(codeVerifier).digest();
  const codeChallenge = base64UrlEncode(challengeDigest);
  return { codeVerifier, codeChallenge };
}

function buildGoogleAuthorizeUrl({ clientId, redirectUri, state, nonce, codeChallenge }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

async function fetchWithTimeout(fetchImpl, url, init = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function exchangeCodeForTokens({
  code,
  codeVerifier,
  clientId,
  clientSecret,
  redirectUri,
  fetchImpl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  const activeFetch = fetchImpl || testOverrides?.fetchImpl || globalThis.fetch;
  if (typeof activeFetch !== "function") {
    throw new Error("Fetch API unavailable for Google OAuth token exchange");
  }

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: codeVerifier,
  });

  const response = await fetchWithTimeout(
    activeFetch,
    GOOGLE_TOKEN_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
    },
    timeoutMs
  );

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || !data?.id_token) {
    const err = new Error("Google authorization code exchange failed");
    err.statusCode = 401;
    err.code = "OAUTH_ERROR";
    throw err;
  }

  return data;
}

async function getGoogleJwks({ fetchImpl, forceRefresh = false } = {}) {
  if (testOverrides?.jwks) {
    return testOverrides.jwks;
  }
  const now = Date.now();
  if (!forceRefresh && jwksCache.keys.length > 0 && jwksCache.expiresAt > now) {
    return jwksCache.keys;
  }

  const activeFetch = fetchImpl || testOverrides?.fetchImpl || globalThis.fetch;
  if (typeof activeFetch !== "function") {
    throw new Error("Fetch API unavailable for Google JWKS");
  }

  const response = await fetchWithTimeout(activeFetch, GOOGLE_JWKS_ENDPOINT, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error("Unable to fetch Google OIDC public keys");
  }

  const payload = await response.json();
  const keys = Array.isArray(payload?.keys) ? payload.keys : [];
  const cacheControl = response.headers?.get?.("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Number.parseInt(maxAgeMatch[1], 10) : 300;
  jwksCache = {
    keys,
    expiresAt: now + Math.max(60, ttlSec) * 1000,
  };
  return keys;
}

async function verifyGoogleIdToken({
  idToken,
  expectedAudience,
  expectedNonce,
  fetchImpl,
  jwksOverride,
}) {
  const decoded = jwt.decode(idToken, { complete: true });
  if (!decoded || !decoded.header || decoded.header.alg !== "RS256" || !decoded.header.kid) {
    const err = new Error("Invalid Google ID token header");
    err.statusCode = 401;
    err.code = "OAUTH_ERROR";
    throw err;
  }

  let keys = jwksOverride || (await getGoogleJwks({ fetchImpl }));
  let jwk = keys.find((k) => k.kid === decoded.header.kid && k.kty === "RSA");
  if (!jwk && !jwksOverride) {
    keys = await getGoogleJwks({ fetchImpl, forceRefresh: true });
    jwk = keys.find((k) => k.kid === decoded.header.kid && k.kty === "RSA");
  }
  if (!jwk) {
    const err = new Error("Signing key for Google ID token not found");
    err.statusCode = 401;
    err.code = "OAUTH_ERROR";
    throw err;
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });

  let payload;
  try {
    payload = jwt.verify(idToken, publicKey, {
      algorithms: ["RS256"],
      audience: expectedAudience,
      issuer: GOOGLE_ISSUERS,
      clockTolerance: 30,
    });
  } catch {
    const err = new Error("Google ID token verification failed");
    err.statusCode = 401;
    err.code = "OAUTH_ERROR";
    throw err;
  }

  if (!payload || typeof payload.sub !== "string" || !payload.sub.trim()) {
    const err = new Error("Google ID token is missing subject identifier");
    err.statusCode = 401;
    err.code = "OAUTH_ERROR";
    throw err;
  }
  if (!expectedNonce || payload.nonce !== expectedNonce) {
    const err = new Error("Google ID token nonce mismatch");
    err.statusCode = 401;
    err.code = "OAUTH_ERROR";
    throw err;
  }
  if (!payload.email || payload.email_verified !== true) {
    const err = new Error("Google account email must be verified");
    err.statusCode = 401;
    err.code = "OAUTH_ERROR";
    throw err;
  }

  return {
    sub: payload.sub,
    email: String(payload.email).trim().toLowerCase(),
    emailVerified: true,
    name: String(payload.name || payload.given_name || payload.email.split("@")[0] || "WorkSphere User").trim(),
  };
}

module.exports = {
  GOOGLE_AUTH_ENDPOINT,
  GOOGLE_TOKEN_ENDPOINT,
  GOOGLE_JWKS_ENDPOINT,
  generatePkcePair,
  buildGoogleAuthorizeUrl,
  exchangeCodeForTokens,
  verifyGoogleIdToken,
  configureForTests,
};
