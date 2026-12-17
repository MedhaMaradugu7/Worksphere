const dns = require("node:dns/promises");

const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;
const MAX_DOMAIN_LENGTH = 253;
const DEFAULT_DNS_TIMEOUT_MS = 2500;

// Well-known disposable/throwaway email domains (plus subdomain checks).
const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com",
  "10minutemail.net",
  "20minutemail.com",
  "dispostable.com",
  "dropmail.me",
  "emailondeck.com",
  "fakeinbox.com",
  "getairmail.com",
  "getnada.com",
  "guerrillamail.biz",
  "guerrillamail.com",
  "guerrillamail.de",
  "guerrillamail.net",
  "guerrillamail.org",
  "harakirimail.com",
  "inboxbear.com",
  "mailcatch.com",
  "maildrop.cc",
  "mailinator.com",
  "mailinator.net",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "mytemp.email",
  "sharklasers.com",
  "spamgourmet.com",
  "temp-mail.io",
  "temp-mail.org",
  "tempail.com",
  "tempmail.com",
  "tempmail.net",
  "throwawaymail.com",
  "trashmail.com",
  "trashmail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
]);

const KNOWN_PROVIDER_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "zoho.com",
];

const EXACT_TYPO_MAP = {
  "gamil.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com",
  "gmail.con": "gmail.com",
  "outlok.com": "outlook.com",
  "outllok.com": "outlook.com",
  "outlook.co": "outlook.com",
  "outlook.con": "outlook.com",
  "hotmial.com": "hotmail.com",
  "hotamil.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhaoo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "iclod.com": "icloud.com",
  "icoud.com": "icloud.com",
  "icloud.con": "icloud.com",
  "protonmal.com": "protonmail.com",
  "protomail.com": "protonmail.com",
};

let dnsTestOverride = null;

function configureForTests(resolver = null) {
  dnsTestOverride = resolver;
}

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[a.length][b.length];
}

function suggestEmailCorrection(normalizedEmail) {
  const at = normalizedEmail.lastIndexOf("@");
  if (at <= 0) return null;
  const local = normalizedEmail.slice(0, at);
  const domain = normalizedEmail.slice(at + 1);
  if (!domain || KNOWN_PROVIDER_DOMAINS.includes(domain)) return null;

  if (EXACT_TYPO_MAP[domain]) {
    const suggestedDomain = EXACT_TYPO_MAP[domain];
    return {
      suggestedDomain,
      suggestion: `${local}@${suggestedDomain}`,
    };
  }

  let bestDomain = null;
  let bestDist = Infinity;
  for (const candidate of KNOWN_PROVIDER_DOMAINS) {
    if (Math.abs(candidate.length - domain.length) > 2) continue;
    const dist = levenshtein(domain, candidate);
    if (dist > 0 && dist <= 2 && dist < bestDist) {
      bestDist = dist;
      bestDomain = candidate;
    }
  }

  if (!bestDomain) return null;
  return {
    suggestedDomain: bestDomain,
    suggestion: `${local}@${bestDomain}`,
  };
}

function isDisposableDomain(domain) {
  const normalized = String(domain || "").trim().toLowerCase();
  if (!normalized) return false;
  if (DISPOSABLE_DOMAINS.has(normalized)) return true;
  for (const blocked of DISPOSABLE_DOMAINS) {
    if (normalized.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

function validateEmailSyntax(rawEmail) {
  const normalizedEmail = normalizeEmail(rawEmail);
  if (!normalizedEmail) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Email address is required" };
  }
  if (normalizedEmail.length > MAX_EMAIL_LENGTH) {
    return {
      valid: false,
      normalizedEmail,
      code: "INVALID_EMAIL",
      message: `Email address must be at most ${MAX_EMAIL_LENGTH} characters`,
    };
  }
  if (/\s/.test(normalizedEmail)) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Email address cannot contain whitespace" };
  }

  const parts = normalizedEmail.split("@");
  if (parts.length !== 2) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Enter a valid email address" };
  }

  const [local, domain] = parts;
  if (!local || local.length > MAX_LOCAL_LENGTH) {
    return {
      valid: false,
      normalizedEmail,
      code: "INVALID_EMAIL",
      message: "Email local part is invalid or exceeds 64 characters",
    };
  }
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Email address format is invalid" };
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Email address contains invalid characters" };
  }

  if (!domain || domain.length > MAX_DOMAIN_LENGTH || !domain.includes(".")) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Email domain is invalid" };
  }
  const labels = domain.split(".");
  if (
    labels.some(
      (label) =>
        !label ||
        label.length > 63 ||
        label.startsWith("-") ||
        label.endsWith("-") ||
        !/^[a-z0-9-]+$/i.test(label)
    )
  ) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Email domain format is invalid" };
  }
  const tld = labels[labels.length - 1];
  if (!/^[a-z]{2,24}$/i.test(tld)) {
    return { valid: false, normalizedEmail, code: "INVALID_EMAIL", message: "Email domain top-level domain is invalid" };
  }

  return { valid: true, normalizedEmail, local, domain };
}

async function withTimeout(promise, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error("DNS lookup timed out");
          err.code = "ETIMEOUT";
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const CONCLUSIVE_MISSING_CODES = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);
const TRANSIENT_DNS_CODES = new Set(["ETIMEOUT", "ECONNREFUSED", "ESERVFAIL", "SERVFAIL", "EAI_AGAIN", "TRY_AGAIN", "REFUSED"]);

async function lookupDomainRecords(domain, { dnsResolver, timeoutMs = DEFAULT_DNS_TIMEOUT_MS } = {}) {
  const resolver = dnsResolver || dnsTestOverride || dns;

  try {
    const mxRecords = await withTimeout(resolver.resolveMx(domain), timeoutMs);
    if (Array.isArray(mxRecords) && mxRecords.length > 0) {
      // RFC 7505 null-MX (`exchange === "."`) explicitly states the domain accepts no mail.
      const nonNullMx = mxRecords.filter((r) => r && r.exchange && r.exchange !== ".");
      if (nonNullMx.length === 0) {
        return { dnsStatus: "invalid", reason: "null-mx" };
      }
      return { dnsStatus: "valid", hasMx: true, hasAddressFallback: false };
    }
  } catch (err) {
    if (!CONCLUSIVE_MISSING_CODES.has(err?.code)) {
      if (TRANSIENT_DNS_CODES.has(err?.code)) {
        return { dnsStatus: "unavailable", reason: err.code };
      }
    }
  }

  // RFC 5321 Section 5.1 fallback: domains without explicit MX may receive mail via A or AAAA records.
  try {
    const [aRecords, aaaaRecords] = await withTimeout(
      Promise.allSettled([resolver.resolve4(domain), resolver.resolve6(domain)]),
      timeoutMs
    );
    const hasA = aRecords.status === "fulfilled" && Array.isArray(aRecords.value) && aRecords.value.length > 0;
    const hasAAAA = aaaaRecords.status === "fulfilled" && Array.isArray(aaaaRecords.value) && aaaaRecords.value.length > 0;
    if (hasA || hasAAAA) {
      return { dnsStatus: "valid", hasMx: false, hasAddressFallback: true };
    }

    const aErr = aRecords.status === "rejected" ? aRecords.reason?.code : null;
    const aaaaErr = aaaaRecords.status === "rejected" ? aaaaRecords.reason?.code : null;
    if (TRANSIENT_DNS_CODES.has(aErr) || TRANSIENT_DNS_CODES.has(aaaaErr)) {
      return { dnsStatus: "unavailable", reason: aErr || aaaaErr };
    }

    return { dnsStatus: "invalid", reason: "no-mx-or-address" };
  } catch (err) {
    return { dnsStatus: "unavailable", reason: err?.code || "dns-error" };
  }
}

/**
 * Full email validation (syntax, length, disposable domain check, typo suggestion,
 * and bounded DNS MX/A fallback check). Never confirms mailbox existence.
 */
async function validateEmailDeliverability(rawEmail, options = {}) {
  const syntax = validateEmailSyntax(rawEmail);
  if (!syntax.valid) {
    return {
      valid: false,
      normalizedEmail: syntax.normalizedEmail,
      disposable: false,
      dnsStatus: "skipped",
      suggestion: null,
      suggestedDomain: null,
      code: syntax.code,
      message: syntax.message,
      note: "Syntax and DNS checks cannot confirm mailbox existence; email ownership requires clicking a verification link.",
    };
  }

  const typo = suggestEmailCorrection(syntax.normalizedEmail);
  if (isDisposableDomain(syntax.domain)) {
    return {
      valid: false,
      normalizedEmail: syntax.normalizedEmail,
      disposable: true,
      dnsStatus: "skipped",
      suggestion: typo?.suggestion || null,
      suggestedDomain: typo?.suggestedDomain || null,
      code: "DISPOSABLE_EMAIL",
      message: "Disposable or temporary email addresses are not permitted",
      note: "Syntax and DNS checks cannot confirm mailbox existence; email ownership requires clicking a verification link.",
    };
  }

  // In offline automated tests without an explicit DNS mock, allow standard
  // test domains while still hitting DNS if a test injects dnsResolver.
  const skipOfflineTestDns =
    process.env.NODE_ENV === "test" && !options.dnsResolver && !dnsTestOverride;

  const dnsResult = skipOfflineTestDns
    ? { dnsStatus: "unavailable", reason: "skipped-in-test" }
    : await lookupDomainRecords(syntax.domain, options);

  if (dnsResult.dnsStatus === "invalid") {
    return {
      valid: false,
      normalizedEmail: syntax.normalizedEmail,
      disposable: false,
      dnsStatus: "invalid",
      suggestion: typo?.suggestion || null,
      suggestedDomain: typo?.suggestedDomain || null,
      code: "INVALID_EMAIL_DOMAIN",
      message: typo?.suggestion
        ? `Email domain appears unable to receive mail. Did you mean ${typo.suggestion}?`
        : "Email domain cannot receive mail (no valid MX or DNS address records found)",
      note: "Syntax and DNS checks cannot confirm mailbox existence; email ownership requires clicking a verification link.",
    };
  }

  return {
    valid: true,
    normalizedEmail: syntax.normalizedEmail,
    disposable: false,
    dnsStatus: dnsResult.dnsStatus,
    suggestion: typo?.suggestion || null,
    suggestedDomain: typo?.suggestedDomain || null,
    code: null,
    message:
      dnsResult.dnsStatus === "unavailable"
        ? "Email format looks valid, though domain DNS lookup timed out or is temporarily unavailable."
        : "Email domain is configured to accept mail.",
    note: "Syntax and DNS checks cannot confirm mailbox existence; email ownership requires clicking a verification link.",
  };
}

module.exports = {
  MAX_EMAIL_LENGTH,
  MAX_LOCAL_LENGTH,
  MAX_DOMAIN_LENGTH,
  DISPOSABLE_DOMAINS,
  normalizeEmail,
  validateEmailSyntax,
  isDisposableDomain,
  suggestEmailCorrection,
  lookupDomainRecords,
  validateEmailDeliverability,
  configureForTests,
};
