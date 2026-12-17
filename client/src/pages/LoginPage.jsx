import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../features/auth/store/AuthContext";
import PasswordInput from "../features/auth/components/PasswordInput";
import GoogleAuthButton from "../features/auth/components/GoogleAuthButton";
import { getOAuthErrorMessage } from "../features/auth/utils/oauthErrors";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const nextPath = searchParams.get("next") || "";
  const oauthError = getOAuthErrorMessage(searchParams.get("oauthError"));

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await login({ email, password });
      if (nextPath) {
        navigate(nextPath, { replace: true });
      } else if (data?.hasOrganization) {
        navigate("/dashboard", { replace: true });
      } else {
        navigate("/onboarding", { replace: true });
      }
    } catch (err) {
      setError(err.message || "Login failed");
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

        <h1 style={{ fontSize: "1.4rem", marginBottom: 4 }}>Sign in</h1>
        <p className="ws-muted" style={{ marginTop: 0, marginBottom: 18 }}>
          Enter your credentials to access your organization workspace.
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
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="ws-input"
              placeholder="name@company.com"
            />
          </div>

          <PasswordInput
            id="login-password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Link to="/forgot-password" style={{ fontSize: "0.85rem" }}>
              Forgot password?
            </Link>
          </div>

          {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}

          <button type="submit" className="ws-btn ws-btn-primary" disabled={submitting} style={{ padding: "10px 14px" }}>
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="ws-muted" style={{ marginTop: 18, marginBottom: 0, textAlign: "center" }}>
          No account? <Link to={nextPath ? `/register?next=${encodeURIComponent(nextPath)}` : "/register"}>Create account</Link>
        </p>
      </section>
    </main>
  );
}
