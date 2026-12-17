import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { authApi } from "../features/auth/api/authApi";
import { useAuth } from "../features/auth/store/AuthContext";

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const { user, refresh } = useAuth();
  const [status, setStatus] = useState(token ? "verifying" : "idle");
  const [message, setMessage] = useState("");
  const [resendMsg, setResendMsg] = useState("");
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        const res = await authApi.confirmEmailVerification(token);
        if (!active) return;
        setStatus("verified");
        setMessage(res.message || "Email verified successfully.");
        if (user) await refresh();
      } catch (err) {
        if (!active) return;
        setStatus("error");
        setMessage(err.message || "This verification link is invalid or has expired.");
      }
    })();
    return () => {
      active = false;
    };
  }, [token, user, refresh]);

  const onResend = async () => {
    setResending(true);
    setResendMsg("");
    try {
      const res = await authApi.requestEmailVerification();
      setResendMsg(res.message || "Verification email sent.");
    } catch (err) {
      setResendMsg(err.message || "Could not send verification email.");
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card">
        <h1 style={{ fontSize: "1.4rem", marginBottom: 8 }}>Email verification</h1>

        {status === "verifying" && <p className="ws-muted">Verifying your email address…</p>}
        {status === "verified" && (
          <div className="ws-alert ws-alert-success" role="status">{message}</div>
        )}
        {status === "error" && (
          <div className="ws-alert ws-alert-error" role="alert">{message}</div>
        )}
        {status === "idle" && (
          <p className="ws-muted">
            No verification token was provided in this URL. Open the link from your verification email or request a new one below.
          </p>
        )}

        {user && !user.emailVerifiedAt && (
          <div style={{ marginTop: 12 }}>
            <button type="button" className="ws-btn ws-btn-primary" disabled={resending} onClick={onResend}>
              {resending ? "Sending…" : "Resend verification email"}
            </button>
            {resendMsg && <p className="ws-muted" style={{ marginTop: 8 }}>{resendMsg}</p>}
          </div>
        )}

        <div style={{ marginTop: 18 }}>
          <Link to={user ? "/security" : "/login"} className="ws-btn">
            {user ? "Go to Account Security" : "Go to Sign in"}
          </Link>
        </div>
      </section>
    </main>
  );
}
