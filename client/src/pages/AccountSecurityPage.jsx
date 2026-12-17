import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ShieldCheck, MailCheck, Link2, KeyRound } from "lucide-react";
import { authApi } from "../features/auth/api/authApi";
import { useAuth } from "../features/auth/store/AuthContext";
import PasswordInput from "../features/auth/components/PasswordInput";
import { evaluatePassword } from "../features/auth/utils/passwordPolicy";
import { getOAuthErrorMessage } from "../features/auth/utils/oauthErrors";
import { StatusBadge } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

export default function AccountSecurityPage() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [breachState, setBreachState] = useState(null);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [changing, setChanging] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState("");

  const [googleAvailable, setGoogleAvailable] = useState(true);
  const [googleActionPending, setGoogleActionPending] = useState(false);
  const [unlinkPassword, setUnlinkPassword] = useState("");
  const [showUnlinkForm, setShowUnlinkForm] = useState(false);
  const [googleError, setGoogleError] = useState("");
  const [googleNotice, setGoogleNotice] = useState("");

  const policy = evaluatePassword(newPassword);
  const hasPassword = user?.hasPassword !== false;
  const googleLinked = Boolean(user?.googleLinked);
  const verified = Boolean(user?.emailVerifiedAt);

  useEffect(() => {
    let active = true;
    if (typeof authApi?.getProviders === "function") {
      authApi
        .getProviders()
        .then((res) => {
          if (active && res?.data && typeof res.data.googleEnabled === "boolean") {
            setGoogleAvailable(res.data.googleEnabled);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const linkedFlag = searchParams.get("google");
    const oauthErrCode = searchParams.get("oauthError");
    if (linkedFlag === "linked") {
      setGoogleNotice("Google account linked successfully.");
      toast.success("Google account linked.");
      refresh();
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("google");
      setSearchParams(nextParams, { replace: true });
    } else if (oauthErrCode) {
      setGoogleError(getOAuthErrorMessage(oauthErrCode));
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("oauthError");
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams, toast, refresh]);

  const onPasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");
    if (!policy.valid) {
      setPasswordError("Please satisfy all password requirements.");
      return;
    }
    if (breachState?.compromised === true) {
      setPasswordError("This password appeared in known data breaches. Please choose a unique password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setChanging(true);
    try {
      const res = hasPassword
        ? await authApi.changePassword({ currentPassword, newPassword, confirmPassword })
        : await authApi.setPassword({ password: newPassword, confirmPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      const msg =
        res.message ||
        (hasPassword
          ? "Password changed. Other sessions were revoked."
          : "Local password created.");
      setPasswordSuccess(msg);
      toast.success(msg);
      await refresh();
    } catch (err) {
      setPasswordError(err.message || "Unable to update password.");
    } finally {
      setChanging(false);
    }
  };

  const onRequestVerification = async () => {
    setVerifying(true);
    setVerifyMsg("");
    try {
      const res = await authApi.requestEmailVerification();
      const msg = res.message || "Verification email sent.";
      setVerifyMsg(msg);
      toast.success(msg);
    } catch (err) {
      setVerifyMsg(err.message || "Unable to send verification email.");
      toast.error(err.message || "Unable to send verification email.");
    } finally {
      setVerifying(false);
    }
  };

  const onLinkGoogle = async () => {
    setGoogleError("");
    setGoogleNotice("");
    setGoogleActionPending(true);
    try {
      const res = await authApi.startGoogleLink();
      if (res?.data?.authorizeUrl) {
        window.location.assign(res.data.authorizeUrl);
      }
    } catch (err) {
      setGoogleError(err.message || "Unable to start Google account linking.");
      setGoogleActionPending(false);
    }
  };

  const onUnlinkGoogle = async (e) => {
    e.preventDefault();
    setGoogleError("");
    setGoogleNotice("");
    setGoogleActionPending(true);
    try {
      const res = await authApi.unlinkGoogle({ currentPassword: unlinkPassword });
      setUnlinkPassword("");
      setShowUnlinkForm(false);
      setGoogleNotice(res.message || "Google account unlinked.");
      toast.success("Google account unlinked.");
      await refresh();
    } catch (err) {
      setGoogleError(err.message || "Unable to unlink Google account.");
    } finally {
      setGoogleActionPending(false);
    }
  };

  return (
    <div style={{ maxWidth: 860 }}>
      <div className="ws-page-header">
        <div>
          <h1>Account Security</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Manage email verification, connected sign-in methods, Google linking, and password protection.
          </p>
        </div>
      </div>

      <div style={{ display: "grid", gap: 20 }}>
        <section className="ws-card" aria-labelledby="auth-methods-heading">
          <h2 id="auth-methods-heading" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <KeyRound size={18} /> Connected Authentication Methods
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <div style={{ border: "1px solid var(--ws-border)", borderRadius: 8, padding: 12 }}>
              <div className="ws-muted" style={{ fontSize: "0.8rem" }}>Email &amp; Password</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
                <strong>{hasPassword ? "Password set" : "No local password"}</strong>
                <StatusBadge status={hasPassword ? "active" : "pending"} />
              </div>
            </div>
            <div style={{ border: "1px solid var(--ws-border)", borderRadius: 8, padding: 12 }}>
              <div className="ws-muted" style={{ fontSize: "0.8rem" }}>Google Sign-In</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
                <strong>{googleLinked ? "Connected" : "Not linked"}</strong>
                <StatusBadge status={googleLinked ? "active" : "inactive"} />
              </div>
            </div>
            <div style={{ border: "1px solid var(--ws-border)", borderRadius: 8, padding: 12 }}>
              <div className="ws-muted" style={{ fontSize: "0.8rem" }}>Email Verification</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
                <strong>{verified ? "Verified" : "Unverified"}</strong>
                <StatusBadge status={verified ? "active" : "pending"} />
              </div>
            </div>
          </div>
        </section>

        <section className="ws-card" aria-labelledby="email-verify-heading">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
            <div>
              <h2 id="email-verify-heading" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <MailCheck size={18} /> Email Verification
              </h2>
              <p className="ws-muted" style={{ margin: "4px 0 0" }}>
                Account email: <strong>{user?.email}</strong>
              </p>
            </div>
            <StatusBadge status={verified ? "active" : "pending"} />
          </div>

          <p className="ws-muted" style={{ marginTop: 12 }}>
            {verified
              ? `Verified on ${new Date(user.emailVerifiedAt).toLocaleDateString()}.`
              : "Your email is not yet verified. Unverified accounts retain access, and you can request a verification link anytime."}
          </p>

          {!verified && (
            <button
              type="button"
              className="ws-btn ws-btn-primary"
              disabled={verifying}
              onClick={onRequestVerification}
            >
              {verifying ? "Sending…" : "Send verification email"}
            </button>
          )}
          {verifyMsg && (
            <p className="ws-muted" role="status" style={{ marginTop: 10 }}>
              {verifyMsg}
            </p>
          )}
        </section>

        <section className="ws-card" aria-labelledby="google-account-heading">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
            <div>
              <h2 id="google-account-heading" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Link2 size={18} /> Google Account Connection
              </h2>
              <p className="ws-muted" style={{ margin: "4px 0 0" }}>
                {googleLinked
                  ? `Connected to ${user.googleEmail || "your Google account"}`
                  : "Link a verified Google account for single sign-on without auto-merging unverified matches."}
              </p>
            </div>
            <StatusBadge status={googleLinked ? "active" : "pending"} />
          </div>

          {googleNotice && <div className="ws-alert ws-alert-success" role="status" style={{ marginTop: 12 }}>{googleNotice}</div>}
          {googleError && <div className="ws-alert ws-alert-error" role="alert" style={{ marginTop: 12 }}>{googleError}</div>}

          <div style={{ marginTop: 14 }}>
            {googleLinked ? (
              !hasPassword ? (
                <p className="ws-muted" style={{ margin: 0 }}>
                  You currently sign in with Google only. Create a local password below before unlinking Google so you are never locked out.
                </p>
              ) : showUnlinkForm ? (
                <form onSubmit={onUnlinkGoogle} style={{ display: "grid", gap: 12, maxWidth: 420 }}>
                  <PasswordInput
                    id="sec-unlink-pw"
                    label="Confirm your current password to unlink Google"
                    value={unlinkPassword}
                    onChange={(e) => setUnlinkPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="submit" className="ws-btn ws-btn-danger" disabled={googleActionPending}>
                      {googleActionPending ? "Unlinking…" : "Confirm unlink Google"}
                    </button>
                    <button
                      type="button"
                      className="ws-btn"
                      onClick={() => { setShowUnlinkForm(false); setUnlinkPassword(""); }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="ws-btn"
                  onClick={() => setShowUnlinkForm(true)}
                >
                  Unlink Google account
                </button>
              )
            ) : googleAvailable ? (
              <button
                type="button"
                className="ws-btn ws-btn-primary"
                disabled={googleActionPending}
                onClick={onLinkGoogle}
              >
                {googleActionPending ? "Redirecting to Google…" : "Link Google account"}
              </button>
            ) : (
              <p className="ws-muted" style={{ margin: 0 }}>
                Google OAuth credentials are not configured on this server.
              </p>
            )}
          </div>
        </section>

        <section className="ws-card" aria-labelledby="change-password-heading">
          <h2 id="change-password-heading" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={18} /> {hasPassword ? "Change Password" : "Create Local Password"}
          </h2>
          <p className="ws-muted" style={{ marginTop: 0 }}>
            {hasPassword
              ? "Changing your password rotates your current session and revokes all other signed-in devices."
              : "Add a strong local password so you can also sign in with email and password or safely unlink Google later."}
          </p>

          <form onSubmit={onPasswordSubmit} style={{ display: "grid", gap: 14, maxWidth: 460 }}>
            {hasPassword && (
              <PasswordInput
                id="sec-current-pw"
                label="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
              />
            )}
            <PasswordInput
              id="sec-new-pw"
              label="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              showPolicy
              onBreachStateChange={setBreachState}
            />
            <PasswordInput
              id="sec-confirm-pw"
              label="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />

            {passwordError && <div className="ws-alert ws-alert-error" role="alert">{passwordError}</div>}
            {passwordSuccess && <div className="ws-alert ws-alert-success" role="status">{passwordSuccess}</div>}

            <div>
              <button type="submit" className="ws-btn ws-btn-primary" disabled={changing}>
                {changing ? "Saving…" : hasPassword ? "Update password" : "Create password"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
