const crypto = require("crypto");
const { CSRF_COOKIE } = require("../utils/token");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Token-issuing / session-bootstrap endpoints are exempt: login and
// register have no ambient session to forge from, and refresh is
// authorized by the httpOnly refresh cookie itself (which is exactly
// what CSRF attacks cannot read or set cross-site in modern browsers
// with SameSite + CORS credential allow-listing). Everything else that
// mutates state — including logout — requires the double-submit check.
const EXEMPT_PATHS = [
  /^\/api\/auth\/login\/?$/,
  /^\/api\/auth\/register\/?$/,
  /^\/api\/auth\/refresh\/?$/,
  // Phases 4-7: unauthenticated account flows authorized by a secret,
  // single-use, expiring token itself (no ambient session to forge).
  /^\/api\/auth\/forgot-password\/?$/,
  /^\/api\/auth\/reset-password\/?$/,
  /^\/api\/auth\/verify-email\/confirm\/?$/,
  // Pre-auth security checks (rate-limited, anti-enumeration, no session mutation).
  /^\/api\/auth\/validate-email\/?$/,
  /^\/api\/auth\/check-password\/?$/,
];

const timingSafeEqual = (a, b) => {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Double-submit CSRF protection for cookie-based authentication.
 * The server issues a non-httpOnly `csrf_token` cookie at login; the
 * client must echo it in the `X-CSRF-Token` header on state-changing
 * requests. A cross-site attacker can neither read the cookie nor set
 * the custom header, so forged requests fail closed.
 */
const csrfProtection = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  if (EXEMPT_PATHS.some((re) => re.test(req.path))) return next();

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.headers["x-csrf-token"];

  if (!cookieToken || !headerToken || !timingSafeEqual(cookieToken, headerToken)) {
    const err = createError(403, "CSRF token missing or invalid");
    err.code = "CSRF_FAILED";
    return next(err);
  }
  next();
};

module.exports = { csrfProtection };
