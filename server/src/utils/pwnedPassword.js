const crypto = require("crypto");

const DEFAULT_HIBP_BASE = "https://api.pwnedpasswords.com";
const DEFAULT_TIMEOUT_MS = 4000;

let testFetchOverride = null;

function configureForTests(fetchImpl = null) {
  testFetchOverride = fetchImpl;
}

function sha1HexUpper(password) {
  return crypto.createHash("sha1").update(String(password), "utf8").digest("hex").toUpperCase();
}

/**
 * Queries Have I Been Pwned Pwned Passwords range API via k-anonymity:
 * - Only the first 5 SHA-1 hex characters are sent.
 * - `Add-Padding: true` prevents range size correlation.
 * - Plaintext passwords and full SHA-1 hashes are never transmitted or logged.
 * - API outages explicitly return `{ checked: false, status: "unavailable", safe: null }`.
 */
async function checkPasswordBreach(password, options = {}) {
  const value = typeof password === "string" ? password : "";
  if (!value) {
    return { checked: false, status: "invalid", compromised: null, count: 0, safe: null };
  }

  const fetchImpl = options.fetchImpl || testFetchOverride || globalThis.fetch;
  if (
    process.env.NODE_ENV === "test" &&
    !options.fetchImpl &&
    !testFetchOverride
  ) {
    return {
      checked: false,
      status: "unavailable",
      compromised: null,
      count: 0,
      safe: null,
      message: "Breach check skipped in offline test environment.",
    };
  }

  if (typeof fetchImpl !== "function") {
    return {
      checked: false,
      status: "unavailable",
      compromised: null,
      count: 0,
      safe: null,
      message: "Password breach service is unavailable.",
    };
  }

  const fullHash = sha1HexUpper(value);
  const prefix = fullHash.slice(0, 5);
  const suffix = fullHash.slice(5);
  const baseUrl = String(options.apiBase || process.env.HIBP_API_BASE || DEFAULT_HIBP_BASE).replace(/\/$/, "");
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(`${baseUrl}/range/${prefix}`, {
      method: "GET",
      headers: {
        "Add-Padding": "true",
        "User-Agent": "WorkSphere-Auth-Security",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`[security] HIBP range lookup failed with HTTP ${response.status}`);
      return {
        checked: false,
        status: "unavailable",
        compromised: null,
        count: 0,
        safe: null,
        message: "Unable to verify password against breach database right now.",
      };
    }

    const body = await response.text();
    const lines = String(body || "").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const [lineSuffix, rawCount] = trimmed.split(":");
      if (!lineSuffix) continue;
      const count = Number.parseInt(rawCount, 10) || 0;
      if (lineSuffix.toUpperCase() === suffix && count > 0) {
        return {
          checked: true,
          status: "compromised",
          compromised: true,
          count,
          safe: false,
          message: "This password appeared in known data breaches. Please choose a unique password.",
        };
      }
    }

    return {
      checked: true,
      status: "clean",
      compromised: false,
      count: 0,
      safe: true,
      message: "Password was not found in known breach datasets.",
    };
  } catch (error) {
    const reason = error?.name === "AbortError" ? "timeout" : "network-error";
    console.error(`[security] HIBP range lookup unavailable (${reason})`);
    return {
      checked: false,
      status: "unavailable",
      compromised: null,
      count: 0,
      safe: null,
      message: "Unable to verify password against breach database right now.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function assertPasswordNotCompromised(password, options = {}) {
  const result = await checkPasswordBreach(password, options);
  if (result.compromised === true) {
    const err = new Error(
      "This password has appeared in known data breaches and cannot be used. Please choose a unique password."
    );
    err.statusCode = 400;
    err.code = "COMPROMISED_PASSWORD";
    throw err;
  }
  return result;
}

module.exports = {
  sha1HexUpper,
  checkPasswordBreach,
  assertPasswordNotCompromised,
  configureForTests,
};
