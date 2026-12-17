// Shared password policy (Phases 4-7 auth enhancements).
// Enforced on password SET only (register / reset / change) — never at
// login — so existing accounts with legacy weaker passwords keep working.
// The frontend mirrors these rules for UX; this module is authoritative.
const { z } = require("zod");

const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

// Small denylist of commonly used passwords (case-insensitive exact match).
const COMMON_PASSWORDS = new Set([
  "password", "password1", "password123", "123456", "12345678", "123456789",
  "1234567890", "12345", "123123", "111111", "qwerty", "qwerty123",
  "abc123", "letmein", "admin", "admin123", "welcome", "welcome1",
  "iloveyou", "monkey", "dragon", "football", "baseball", "sunshine",
  "master", "shadow", "superman", "trustno1", "changeme",
]);

const RULES = [
  { id: "length", label: `At least ${MIN_LENGTH} characters`, test: (p) => p.length >= MIN_LENGTH },
  { id: "uppercase", label: "One uppercase letter", test: (p) => /[A-Z]/.test(p) },
  { id: "lowercase", label: "One lowercase letter", test: (p) => /[a-z]/.test(p) },
  { id: "digit", label: "One number", test: (p) => /\d/.test(p) },
  { id: "special", label: "One special character", test: (p) => /[^A-Za-z0-9]/.test(p) },
  {
    id: "notCommon",
    label: "Not a commonly used password",
    test: (p) => !COMMON_PASSWORDS.has(p.toLowerCase()),
  },
];

function evaluatePassword(password) {
  const value = typeof password === "string" ? password : "";
  const rules = RULES.map((rule) => ({ id: rule.id, label: rule.label, passed: rule.test(value) }));
  return {
    valid: rules.every((r) => r.passed) && value.length <= MAX_LENGTH,
    tooLong: value.length > MAX_LENGTH,
    rules,
  };
}

// Zod schema for password-setting endpoints. Over-long input is REJECTED,
// never truncated (bcrypt's 72-byte input limit makes silent truncation
// a real-world footgun; passphrases up to 128 chars are supported).
const passwordSchema = z
  .string()
  .min(MIN_LENGTH, `Password must be at least ${MIN_LENGTH} characters`)
  .max(MAX_LENGTH, `Password must be at most ${MAX_LENGTH} characters`)
  .refine((p) => /[A-Z]/.test(p), "Password must contain an uppercase letter")
  .refine((p) => /[a-z]/.test(p), "Password must contain a lowercase letter")
  .refine((p) => /\d/.test(p), "Password must contain a number")
  .refine((p) => /[^A-Za-z0-9]/.test(p), "Password must contain a special character")
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), "Password is too commonly used");

module.exports = {
  MIN_LENGTH,
  MAX_LENGTH,
  COMMON_PASSWORDS,
  RULES,
  evaluatePassword,
  passwordSchema,
};
