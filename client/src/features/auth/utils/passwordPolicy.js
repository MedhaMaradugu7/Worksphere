// Mirrors server/src/utils/passwordPolicy.js for consistent UX.
// Backend remains the authoritative enforcement boundary.

export const MIN_LENGTH = 8;
export const MAX_LENGTH = 128;

const COMMON_PASSWORDS = new Set([
  "password", "password1", "password123", "123456", "12345678", "123456789",
  "1234567890", "12345", "123123", "111111", "qwerty", "qwerty123",
  "abc123", "letmein", "admin", "admin123", "welcome", "welcome1",
  "iloveyou", "monkey", "dragon", "football", "baseball", "sunshine",
  "master", "shadow", "superman", "trustno1", "changeme",
]);

export const PASSWORD_RULES = [
  { id: "length", label: `At least ${MIN_LENGTH} characters`, test: (p) => p.length >= MIN_LENGTH },
  { id: "uppercase", label: "One uppercase letter", test: (p) => /[A-Z]/.test(p) },
  { id: "lowercase", label: "One lowercase letter", test: (p) => /[a-z]/.test(p) },
  { id: "digit", label: "One number", test: (p) => /\d/.test(p) },
  { id: "special", label: "One special character", test: (p) => /[^A-Za-z0-9]/.test(p) },
  {
    id: "notCommon",
    label: "Not a commonly used password",
    test: (p) => p.length > 0 && !COMMON_PASSWORDS.has(p.toLowerCase()),
  },
];

export function evaluatePassword(password) {
  const value = typeof password === "string" ? password : "";
  const rules = PASSWORD_RULES.map((rule) => ({
    id: rule.id,
    label: rule.label,
    passed: rule.test(value),
  }));
  const passedCount = rules.filter((r) => r.passed).length;
  const tooLong = value.length > MAX_LENGTH;
  const valid = rules.every((r) => r.passed) && !tooLong;

  let strength = "Weak";
  let strengthColor = "#DC2626";
  if (valid && value.length >= 12) {
    strength = "Strong";
    strengthColor = "#047857";
  } else if (valid) {
    strength = "Good";
    strengthColor = "#0F766E";
  } else if (passedCount >= 4) {
    strength = "Fair";
    strengthColor = "#B45309";
  }

  return {
    valid,
    tooLong,
    rules,
    passedCount,
    strength,
    strengthColor,
    percent: value ? Math.round((passedCount / PASSWORD_RULES.length) * 100) : 0,
  };
}
