import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { authApi } from "../features/auth/api/authApi";
import PasswordInput from "../features/auth/components/PasswordInput";
import { evaluatePassword } from "../features/auth/utils/passwordPolicy";

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [breachState, setBreachState] = useState(null);
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState("");
  const [pending, setPending] = useState(false);

  const policy = evaluatePassword(password);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!token) {
      setError("Reset token is missing from the link.");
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
    setPending(true);
    try {
      const res = await authApi.resetPassword({ token, password, confirmPassword });
      setDoneMessage(res.message || "Password updated. Please sign in again.");
    } catch (err) {
      setError(err.message || "This reset link is invalid or has expired.");
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card">
        <h1 style={{ fontSize: "1.4rem", marginBottom: 6 }}>Reset password</h1>

        {!token ? (
          <div className="ws-alert ws-alert-error" role="alert">
            No reset token found in this link. Request a new one from{" "}
            <Link to="/forgot-password">Forgot password</Link>.
          </div>
        ) : doneMessage ? (
          <>
            <div className="ws-alert ws-alert-success" role="status">{doneMessage}</div>
            <Link to="/login" className="ws-btn ws-btn-primary" style={{ width: "100%" }}>
              Sign in with new password
            </Link>
          </>
        ) : (
          <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
            <PasswordInput
              id="reset-password"
              label="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              showPolicy
              onBreachStateChange={setBreachState}
            />
            <PasswordInput
              id="reset-confirm"
              label="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
            {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}
            <button type="submit" className="ws-btn ws-btn-primary" disabled={pending}>
              {pending ? "Updating password…" : "Update password"}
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
