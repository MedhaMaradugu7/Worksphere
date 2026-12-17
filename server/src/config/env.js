const path = require("path");
const dotenv = require("dotenv");
const { z } = require("zod");

// Load server/.env regardless of the directory the process was started from.
dotenv.config({ path: path.join(__dirname, "../../.env") });

const optionalTrimmedString = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}, z.string().optional());

const optionalPositiveInt = z.preprocess((value) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}, z.coerce.number().int().positive().optional());

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  // Legacy single origin (back-compat). CLIENT_URLS takes precedence when set.
  CLIENT_URL: z.string().min(1).default("http://localhost:5173"),
  CLIENT_URLS: optionalTrimmedString,
  // localhost | production-cross-site (Vercel frontend <-> Render backend)
  COOKIE_MODE: z.enum(["localhost", "production-cross-site"]).default("localhost"),
  JWT_ACCESS_SECRET: z.string().min(1, "JWT_ACCESS_SECRET is required"),
  JWT_REFRESH_SECRET: z.string().min(1, "JWT_REFRESH_SECRET is required"),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  INVITATION_TTL_DAYS: z.coerce.number().int().positive().default(7),
  // Account & transactional email: supports Brevo HTTPS API (`MAIL_PROVIDER=brevo`),
  // Nodemailer SMTP (`MAIL_PROVIDER=smtp` or SMTP_HOST/URL), or dev/test capture.
  MAIL_PROVIDER: z.preprocess((value) => {
    if (typeof value !== "string") return undefined;
    const normalized = value.trim().toLowerCase();
    return normalized === "" ? undefined : normalized;
  }, z.enum(["auto", "brevo", "smtp", "capture"]).default("auto")),
  BREVO_API_KEY: optionalTrimmedString,
  MAIL_FROM_NAME: optionalTrimmedString.default("WorkSphere"),
  MAIL_FROM_EMAIL: optionalTrimmedString,
  SMTP_HOST: optionalTrimmedString,
  SMTP_PORT: optionalPositiveInt,
  SMTP_USER: optionalTrimmedString,
  SMTP_PASS: optionalTrimmedString,
  SMTP_URL: optionalTrimmedString,
  SMTP_FROM: optionalTrimmedString,
  MAIL_FROM: optionalTrimmedString,
  PASSWORD_RESET_TTL_MIN: z.coerce.number().int().positive().default(30),
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().default(24),
  // Google OAuth 2.0 / OpenID Connect (PKCE + state + nonce)
  GOOGLE_CLIENT_ID: optionalTrimmedString,
  GOOGLE_CLIENT_SECRET: optionalTrimmedString,
  GOOGLE_CALLBACK_URL: optionalTrimmedString,
  HIBP_API_BASE: optionalTrimmedString,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(
    `Invalid environment configuration:\n${issues}\nSee server/.env.example`
  );
}

const data = parsed.data;

// Derived CORS allow-list: CLIENT_URLS (comma-separated) wins, else CLIENT_URL.
const clientUrls = (data.CLIENT_URLS || data.CLIENT_URL)
  .split(",")
  .map((u) => u.trim().replace(/\/$/, ""))
  .filter(Boolean);

const isLocalhostOrigin = (origin) => /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);

const clientBaseUrl = (
  (data.NODE_ENV === "production"
    ? clientUrls.find((origin) => !isLocalhostOrigin(origin))
    : null) ||
  clientUrls[0] ||
  data.CLIENT_URL
).replace(/\/$/, "");

module.exports = {
  ...data,
  clientUrls,
  isProduction: data.NODE_ENV === "production",
  crossSiteCookies: data.COOKIE_MODE === "production-cross-site",
  // Base URL for emailed links (Vercel origin in production, first configured origin in dev).
  clientBaseUrl,
  googleOAuthConfigured: Boolean(
    data.GOOGLE_CLIENT_ID && data.GOOGLE_CLIENT_SECRET && data.GOOGLE_CALLBACK_URL
  ),
};
