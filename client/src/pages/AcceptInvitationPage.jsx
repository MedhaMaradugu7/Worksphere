import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { organizationsApi } from "../features/organizations/api/organizationsApi";
import { useAuth, roleLabel } from "../features/auth/store/AuthContext";
import { LoadingSkeleton, StatusBadge } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

export default function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const { user, loading, refresh } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [error, setError] = useState("");

  const { data, isLoading, error: previewError } = useQuery({
    queryKey: ["invitation-preview", token],
    queryFn: () => organizationsApi.previewInvitation(token),
    enabled: Boolean(token),
    retry: false,
  });

  const acceptMutation = useMutation({
    mutationFn: () => organizationsApi.acceptInvitation(token),
    onSuccess: async () => {
      toast.success("Invitation accepted. Welcome!");
      await refresh();
      navigate("/dashboard", { replace: true });
    },
    onError: (err) => {
      const msg = err.message || "Failed to accept invitation";
      setError(msg);
      toast.error(msg);
    },
  });

  const preview = data?.data;

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card" style={{ maxWidth: 500 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <span className="ws-brand-mark">W</span>
          <strong style={{ fontSize: "1.1rem", color: "var(--ws-navy)" }}>WorkSphere</strong>
        </div>
        <h1 style={{ fontSize: "1.45rem" }}>Accept invitation</h1>

        {!token && (
          <div className="ws-alert ws-alert-error" role="alert">
            No invitation token found in this link.
          </div>
        )}

        {token && isLoading && <LoadingSkeleton rows={3} />}
        {token && previewError && (
          <div className="ws-alert ws-alert-error" role="alert">
            {previewError.message || "Invitation is invalid or expired."}
          </div>
        )}

        {preview && (
          <div style={{ display: "grid", gap: 14 }}>
            <div style={{ padding: 14, border: "1px solid var(--ws-border)", borderRadius: 8, background: "#F8FAFC" }}>
              <p style={{ margin: "0 0 8px" }}>
                You have been invited to join <strong>{preview.organizationName}</strong> as{" "}
                <StatusBadge status={roleLabel(preview.role)} />
              </p>
              <div className="ws-muted" style={{ fontSize: "0.85rem" }}>
                Invited email: <strong>{preview.email}</strong>
              </div>
              <div className="ws-muted" style={{ fontSize: "0.82rem", marginTop: 4 }}>
                Expires: {new Date(preview.expiresAt).toLocaleString()}
              </div>
            </div>

            {loading ? (
              <p className="ws-muted">Checking your session…</p>
            ) : !user ? (
              <div style={{ display: "grid", gap: 10 }}>
                <p className="ws-muted" style={{ margin: 0 }}>
                  Please sign in with <strong>{preview.email}</strong> to accept this invitation.
                </p>
                <Link
                  to={`/login?next=${encodeURIComponent(`/invitations/accept?token=${token}`)}`}
                  className="ws-btn ws-btn-primary"
                >
                  Sign in to accept
                </Link>
              </div>
            ) : String(user.email).toLowerCase() !== String(preview.email).toLowerCase() ? (
              <div className="ws-alert ws-alert-error" role="alert" style={{ marginBottom: 0 }}>
                This invitation was sent to <strong>{preview.email}</strong>, but you are signed in as{" "}
                <strong>{user.email}</strong>. Sign in with the invited account to accept.
              </div>
            ) : (
              <>
                {error && <div className="ws-alert ws-alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
                <button
                  type="button"
                  className="ws-btn ws-btn-primary"
                  onClick={() => acceptMutation.mutate()}
                  disabled={acceptMutation.isPending}
                >
                  {acceptMutation.isPending ? "Joining…" : "Accept and join organization"}
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
