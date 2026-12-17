const nodemailer = require("nodemailer");
const env = require("../config/env");
const {
  buildPasswordResetTemplate,
  buildEmailVerificationTemplate,
  buildInvitationTemplate,
} = require("./emailTemplates");

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const DEFAULT_BREVO_TIMEOUT_MS = 10000;

// Transactional mail abstraction:
// - `MAIL_PROVIDER=brevo` (or `auto` with `BREVO_API_KEY` set outside `test`):
//   delivers via Brevo's HTTPS v3 API (compatible with Render free tier).
// - `MAIL_PROVIDER=smtp` (or `auto` with `SMTP_HOST`/`SMTP_URL` set):
//   delivers via Nodemailer SMTP.
// - Non-production capture (`NODE_ENV=test` or unconfigured dev):
//   captures via Nodemailer `streamTransport` unless a test override is set.
// - Production without valid mail config: fails soft without logging secrets or tokens.

let transporterPromise = null;
let captureTransport = null;
let testOverrides = null;

const maskRecipient = (email) => {
  const str = String(email || "").trim();
  const at = str.indexOf("@");
  if (at <= 1) return "***";
  return `${str[0]}***${str.slice(at)}`;
};

const parseLegacyFrom = (raw) => {
  if (!raw) return null;
  const match = String(raw).trim().match(/^(?:"?([^"<]+)"?\s*)?<([^>]+)>$/);
  if (match) {
    return {
      name: (match[1] || "").trim() || undefined,
      email: match[2].trim(),
    };
  }
  if (String(raw).includes("@")) {
    return { email: String(raw).trim() };
  }
  return null;
};

function resolveSender(config = env) {
  const legacyParsed = parseLegacyFrom(config.MAIL_FROM || config.SMTP_FROM);
  const name = config.MAIL_FROM_NAME || legacyParsed?.name || "WorkSphere";
  const email = config.MAIL_FROM_EMAIL || legacyParsed?.email || "";
  return {
    name,
    email,
    formatted: email ? `${name} <${email}>` : `${name} <no-reply@worksphere.local>`,
  };
}

const smtpConfigured = (config = env) => Boolean(config.SMTP_HOST || config.SMTP_URL);
const brevoConfigured = (config = env) => Boolean(config.BREVO_API_KEY);

function resolveMailConfig(overrides = {}) {
  const activeEnv = testOverrides?.config ? { ...env, ...testOverrides.config } : env;
  const merged = { ...activeEnv, ...overrides };
  const isTestWithoutOverride =
    merged.NODE_ENV === "test" && !testOverrides && !overrides.provider && !overrides.brevoFetch;

  let provider = merged.MAIL_PROVIDER || "auto";
  if (overrides.provider) provider = overrides.provider;

  if (isTestWithoutOverride) {
    provider = "capture";
  } else if (provider === "auto") {
    if (brevoConfigured(merged)) provider = "brevo";
    else if (smtpConfigured(merged)) provider = "smtp";
    else provider = merged.NODE_ENV === "production" ? "none" : "capture";
  }

  return {
    provider,
    brevoApiKey: merged.BREVO_API_KEY || "",
    sender: resolveSender(merged),
    timeoutMs: merged.timeoutMs || DEFAULT_BREVO_TIMEOUT_MS,
    fetchImpl: overrides.brevoFetch || testOverrides?.fetchImpl || globalThis.fetch,
    isProduction: Boolean(merged.isProduction ?? merged.NODE_ENV === "production"),
  };
}

function buildSmtpTransporter() {
  if (smtpConfigured()) {
    if (env.SMTP_URL) return nodemailer.createTransport(env.SMTP_URL);
    const port = env.SMTP_PORT || 587;
    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return null;
}

function getCaptureTransporter() {
  if (!captureTransport) {
    captureTransport = nodemailer.createTransport({
      streamTransport: true,
      newline: "unix",
      buffer: true,
    });
  }
  return captureTransport;
}

function getSmtpTransporter() {
  if (!transporterPromise) transporterPromise = Promise.resolve(buildSmtpTransporter());
  return transporterPromise;
}

async function sendViaBrevo({ to, subject, text, html }, options = {}) {
  const resolved = resolveMailConfig({ ...options, provider: "brevo" });
  if (!resolved.brevoApiKey || !resolved.sender.email) {
    console.error(
      `[mailer] Brevo configuration incomplete (missing BREVO_API_KEY or MAIL_FROM_EMAIL); cannot deliver "${subject}" to ${maskRecipient(to)}`
    );
    return { delivered: false, provider: "brevo", reason: "brevo-not-configured" };
  }

  if (typeof resolved.fetchImpl !== "function") {
    console.error(`[mailer] Fetch API unavailable; cannot deliver "${subject}" to ${maskRecipient(to)}`);
    return { delivered: false, provider: "brevo", reason: "fetch-unavailable" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), resolved.timeoutMs);

  try {
    const response = await resolved.fetchImpl(BREVO_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": resolved.brevoApiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: {
          name: resolved.sender.name,
          email: resolved.sender.email,
        },
        to: [{ email: to }],
        subject,
        htmlContent: html || undefined,
        textContent: text,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let safeCode = "";
      try {
        const errBody = await response.json();
        safeCode = errBody?.code || errBody?.message || "";
      } catch {
        safeCode = "";
      }
      const detail = safeCode ? ` (${String(safeCode).slice(0, 80)})` : "";
      console.error(
        `[mailer] Brevo delivery failed for "${subject}" to ${maskRecipient(to)}: HTTP ${response.status}${detail}`
      );
      return {
        delivered: false,
        provider: "brevo",
        reason: "brevo-api-error",
        status: response.status,
      };
    }

    let messageId;
    try {
      const data = await response.json();
      messageId = data?.messageId;
    } catch {
      messageId = undefined;
    }

    return { delivered: true, provider: "brevo", messageId };
  } catch (error) {
    const isTimeout = error?.name === "AbortError";
    const reason = isTimeout ? "brevo-timeout" : "brevo-network-error";
    console.error(
      `[mailer] Brevo request failed for "${subject}" to ${maskRecipient(to)}: ${reason}`
    );
    return { delivered: false, provider: "brevo", reason };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendMail({ to, subject, text, html }, options = {}) {
  const resolved = resolveMailConfig(options);

  if (resolved.provider === "brevo") {
    return sendViaBrevo({ to, subject, text, html }, options);
  }

  if (resolved.provider === "smtp") {
    const transporter = await getSmtpTransporter();
    if (!transporter) {
      console.error(`[mailer] SMTP not configured; cannot deliver "${subject}" to ${maskRecipient(to)}`);
      return { delivered: false, provider: "smtp", reason: "smtp-not-configured" };
    }
    try {
      const info = await transporter.sendMail({
        from: resolved.sender.formatted,
        to,
        subject,
        text,
        html,
      });
      return { delivered: true, provider: "smtp", messageId: info.messageId };
    } catch (error) {
      console.error(
        `[mailer] SMTP delivery failed for "${subject}" to ${maskRecipient(to)}: ${error?.code || "smtp-error"}`
      );
      return { delivered: false, provider: "smtp", reason: "smtp-error" };
    }
  }

  if (resolved.provider === "capture" && !resolved.isProduction) {
    const transporter = getCaptureTransporter();
    const info = await transporter.sendMail({
      from: resolved.sender.formatted,
      to,
      subject,
      text,
      html,
    });
    return {
      delivered: true,
      provider: "capture",
      messageId: info.messageId,
      captured: info.message ? String(info.message) : undefined,
    };
  }

  console.error(`[mailer] Mail provider not configured; cannot deliver "${subject}" to ${maskRecipient(to)}`);
  return { delivered: false, provider: resolved.provider, reason: "mail-not-configured" };
}

async function sendPasswordResetEmail(email, resetUrl) {
  const { subject, text, html } = buildPasswordResetTemplate({
    resetUrl,
    ttlMinutes: env.PASSWORD_RESET_TTL_MIN,
  });
  return sendMail({ to: email, subject, text, html });
}

async function sendEmailVerification(email, verifyUrl) {
  const { subject, text, html } = buildEmailVerificationTemplate({
    verifyUrl,
    ttlHours: env.EMAIL_VERIFICATION_TTL_HOURS,
  });
  return sendMail({ to: email, subject, text, html });
}

async function sendInvitationEmail({ email, organizationName, inviterName, role, inviteUrl, expiresAt }) {
  const { subject, text, html } = buildInvitationTemplate({
    organizationName,
    inviterName,
    role,
    inviteUrl,
    expiresAt,
  });
  return sendMail({ to: email, subject, text, html });
}

// Test helpers: allow Jest suites to inspect capture transport or inject mocked Brevo fetch without network calls.
function getCapturedMail() {
  return captureTransport || null;
}

function configureForTests(overrides = null) {
  testOverrides = overrides;
}

module.exports = {
  BREVO_ENDPOINT,
  sendMail,
  sendViaBrevo,
  sendPasswordResetEmail,
  sendEmailVerification,
  sendInvitationEmail,
  getCapturedMail,
  configureForTests,
  resolveMailConfig,
  smtpConfigured,
  brevoConfigured,
};
