import { useState } from "react";
import { Link } from "react-router-dom";
import { authApi } from "../features/auth/api/authApi";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submittedMsg, setSubmittedMsg] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setPending(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setSubmittedMsg(
        res.message ||
          "If an account exists for that email, a password reset link has been sent."
      );
    } catch (err) {
      setError(err.message || "Unable to process request.");
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card">
        <h1 style={{ fontSize: "1.4rem", marginBottom: 6 }}>Forgot password</h1>
        <p className="ws-muted" style={{ marginTop: 0, marginBottom: 18 }}>
          Enter your email address and we will send a single-use password reset link if an account exists.
        </p>

        {submittedMsg ? (
          <div className="ws-alert ws-alert-success" role="status">
            {submittedMsg}
          </div>
        ) : (
          <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
            <div className="ws-field">
              <label htmlFor="forgot-email">Email address</label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="ws-input"
                placeholder="name@company.com"
              />
            </div>

            {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}

            <button type="submit" className="ws-btn ws-btn-primary" disabled={pending}>
              {pending ? "Sending link…" : "Send reset link"}
            </button>
          </form>
        )}

        <p className="ws-muted" style={{ marginTop: 18, marginBottom: 0, textAlign: "center" }}>
          <Link to="/login">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
