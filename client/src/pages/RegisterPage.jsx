import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../features/auth/store/AuthContext";
import { authApi } from "../features/auth/api/authApi";
import PasswordInput from "../features/auth/components/PasswordInput";
import GoogleAuthButton from "../features/auth/components/GoogleAuthButton";
import { getOAuthErrorMessage } from "../features/auth/utils/oauthErrors";
import { evaluatePassword } from "../features/auth/utils/passwordPolicy";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [emailCheck, setEmailCheck] = useState(null);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [breachState, setBreachState] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const nextPath = searchParams.get("next") || "";
  const oauthError = getOAuthErrorMessage(searchParams.get("oauthError"));
  const policy = evaluatePassword(password);

  const runEmailValidation = async (candidateEmail) => {
    const trimmed = String(candidateEmail || "").trim();
    if (!trimmed || typeof authApi?.validateEmail !== "function") {
      setEmailCheck(null);
      return;
    }
    setCheckingEmail(true);
    try {
      const res = await authApi.validateEmail(trimmed);
      setEmailCheck(res?.data || null);
    } catch {
      setEmailCheck(null);
    } finally {
      setCheckingEmail(false);
    }
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (emailCheck && emailCheck.valid === false) {
      setError(emailCheck.message || "Please enter a valid work email address.");
      return;
    }
    if (!policy.valid) {
      setError("Please satisfy all password requirements.");
      return;
    }
    if (breachState?.compromised === true) {
      setError("This password appeared in known data breaches. Please choose a different password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await register({ name, email: email.trim(), password });
      navigate(nextPath || "/onboarding", { replace: true });
    } catch (err) {
      setError(err.message || "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card">
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <span className="ws-brand-mark">W</span>
          <div>
            <strong style={{ fontSize: "1.1rem", color: "var(--ws-navy)" }}>WorkSphere</strong>
            <div className="ws-muted" style={{ fontSize: "0.78rem" }}>Enterprise Workforce & Project Ops</div>
          </div>
        </div>

        <h1 style={{ fontSize: "1.4rem", marginBottom: 4 }}>Create account</h1>
        <p className="ws-muted" style={{ marginTop: 0, marginBottom: 18 }}>
          Set up your account to create or join an organization.
        </p>

        {oauthError && (
          <div className="ws-alert ws-alert-warning" role="alert" style={{ marginBottom: 14 }}>
            {oauthError}
          </div>
        )}

        <GoogleAuthButton label="Continue with Google" nextPath={nextPath} />

        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "14px 0" }}>
          <div style={{ flex: 1, height: 1, background: "var(--ws-border)" }} />
          <span className="ws-muted" style={{ fontSize: "0.78rem", textTransform: "uppercase" }}>or</span>
          <div style={{ flex: 1, height: 1, background: "var(--ws-border)" }} />
        </div>

        <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
          <div className="ws-field">
            <label htmlFor="register-name">Full name</label>
            <input
              id="register-name"
              required
              minLength={2}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="ws-input"
              placeholder="Alex Rivera"
            />
          </div>

          <div className="ws-field">
            <label htmlFor="register-email">Work email</label>
            <input
              id="register-email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailCheck) setEmailCheck(null);
              }}
              onBlur={(e) => runEmailValidation(e.target.value)}
              className="ws-input"
              placeholder="alex@company.com"
            />
            {checkingEmail && (
              <span className="ws-muted" style={{ fontSize: "0.78rem" }}>Checking email domain…</span>
            )}
            {emailCheck && !emailCheck.valid && (
              <div className="ws-alert ws-alert-error" role="alert" style={{ marginTop: 4, marginBottom: 0, padding: "8px 10px", fontSize: "0.8rem" }}>
                {emailCheck.message}
              </div>
            )}
            {emailCheck?.suggestion && emailCheck.suggestion !== email.trim().toLowerCase() && (
              <div className="ws-alert ws-alert-warning" style={{ marginTop: 4, marginBottom: 0, padding: "8px 10px", fontSize: "0.8rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span>Did you mean <strong>{emailCheck.suggestion}</strong>?</span>
                <button
                  type="button"
                  className="ws-btn ws-btn-sm"
                  onClick={() => {
                    setEmail(emailCheck.suggestion);
                    runEmailValidation(emailCheck.suggestion);
                  }}
                >
                  Use suggestion
                </button>
              </div>
            )}
            {emailCheck?.valid && emailCheck.dnsStatus === "unavailable" && (
              <span className="ws-muted" style={{ fontSize: "0.76rem" }}>
                {emailCheck.message}
              </span>
            )}
          </div>

          <PasswordInput
            id="register-password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            showPolicy
            onBreachStateChange={setBreachState}
          />

          <PasswordInput
            id="register-confirm"
            label="Confirm password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
          />

          {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}

          <button type="submit" className="ws-btn ws-btn-primary" disabled={submitting} style={{ padding: "10px 14px" }}>
            {submitting ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="ws-muted" style={{ marginTop: 18, marginBottom: 0, textAlign: "center" }}>
          Already have an account? <Link to={nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login"}>Sign in</Link>
        </p>
      </section>
    </main>
  );
}
