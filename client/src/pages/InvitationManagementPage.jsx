import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { organizationsApi } from "../features/organizations/api/organizationsApi";
import { useAuth, roleLabel } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from "../shared/ui/UiPrimitives";
import ConfirmDialog from "../shared/ui/ConfirmDialog";
import { useToast } from "../shared/ui/ToastContext";

export default function InvitationManagementPage() {
  const { activeOrganization, orgRole } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const [invToRevoke, setInvToRevoke] = useState(null);
  const orgId = activeOrganization?._id;

  const { data, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ["org-invitations", orgId],
    queryFn: () => organizationsApi.listInvitations(orgId),
    enabled: Boolean(orgId) && orgRole === "admin",
  });

  const createMutation = useMutation({
    mutationFn: (payload) => organizationsApi.createInvitation(orgId, payload),
    onSuccess: (res) => {
      setCreated(res.data);
      setCopied(false);
      setEmail("");
      toast.success(`Invitation created for ${res.data.email}.`);
      queryClient.invalidateQueries({ queryKey: ["org-invitations", orgId] });
    },
    onError: (err) => {
      const msg = err.message || "Failed to create invitation";
      setError(msg);
      toast.error(msg);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id) => organizationsApi.revokeInvitation(orgId, id),
    onSuccess: () => {
      setInvToRevoke(null);
      toast.success("Invitation revoked.");
      queryClient.invalidateQueries({ queryKey: ["org-invitations", orgId] });
    },
    onError: (err) => {
      setInvToRevoke(null);
      const msg = err.message || "Failed to revoke invitation";
      setError(msg);
      toast.error(msg);
    },
  });

  if (orgRole !== "admin") {
    return (
      <div style={{ display: "grid", gap: 20 }}>
        <div className="ws-page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1>Invitations</h1>
            <p className="ws-muted" style={{ margin: 0 }}>Organization onboarding and invite links</p>
          </div>
        </div>
        <EmptyState
          title="Administrator access required"
          description="Only organization administrators can create or revoke invitations."
          action={<Link to="/dashboard" className="ws-btn ws-btn-primary">Back to dashboard</Link>}
        />
      </div>
    );
  }

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    setCreated(null);
    createMutation.mutate({ email: email.trim().toLowerCase(), role });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(created.inviteUrl);
      setCopied(true);
      toast.success("Invitation link copied to clipboard.");
    } catch {
      setCopied(false);
      toast.error("Could not copy automatically. Please copy the link manually.");
    }
  };

  const invitations = data?.data ?? [];

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div className="ws-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Invitations</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Invite teammates to {activeOrganization?.name}. Single-use links expire automatically after 7 days.
          </p>
        </div>
        <Link to="/organization/members" className="ws-btn">View members</Link>
      </div>

      <section className="ws-card" aria-labelledby="invite-create-heading">
        <h2 id="invite-create-heading">Send an invitation</h2>
        <form onSubmit={onSubmit} style={{ display: "grid", gridTemplateColumns: "minmax(220px, 2fr) minmax(140px, 1fr) auto", gap: 12, alignItems: "end" }}>
          <label className="ws-field">
            Email address
            <input
              aria-label="Invitee email"
              className="ws-input"
              type="email"
              required
              placeholder="employee@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="ws-field">
            Role
            <select aria-label="Invitee role" className="ws-select" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="member">Employee</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button type="submit" className="ws-btn ws-btn-primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Creating…" : "Create invitation"}
          </button>
        </form>
        {error && <div className="ws-alert ws-alert-error" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>{error}</div>}
      </section>

      {created && (
        <div className="ws-card" style={{ borderColor: "var(--ws-teal)", background: "#F0FDFA" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <strong>Invitation ready</strong> for {created.email} as <StatusBadge status={roleLabel(created.role)} />
            </div>
            <button type="button" className="ws-btn ws-btn-primary ws-btn-sm" onClick={copyLink}>
              {copied ? "Copied!" : "Copy invite link"}
            </button>
          </div>
          <p style={{ wordBreak: "break-all", margin: "10px 0 6px", padding: "8px 10px", background: "#FFFFFF", border: "1px solid var(--ws-border)", borderRadius: 6 }}>
            <code>{created.inviteUrl}</code>
          </p>
          <p className="ws-muted" style={{ margin: 0, fontSize: "0.82rem" }}>
            Share this link with the invitee (shown once here; also delivered via configured SMTP transport). Expires {new Date(created.expiresAt).toLocaleString()}.
          </p>
        </div>
      )}

      <section className="ws-card" aria-labelledby="invitations-list-heading">
        <h2 id="invitations-list-heading">Existing invitations ({invitations.length})</h2>
        {isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : loadError ? (
          <ErrorState message={loadError.message} onRetry={refetch} />
        ) : invitations.length === 0 ? (
          <EmptyState title="No invitations sent yet" description="Use the form above to invite new members." />
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Expires</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((inv) => (
                  <tr key={inv._id}>
                    <td style={{ fontWeight: 500 }}>{inv.email}</td>
                    <td><StatusBadge status={roleLabel(inv.role)} /></td>
                    <td><StatusBadge status={inv.status} /></td>
                    <td className="ws-muted">{new Date(inv.expiresAt).toLocaleString()}</td>
                    <td>
                      {inv.status === "pending" ? (
                        <button
                          type="button"
                          className="ws-btn ws-btn-sm ws-btn-danger"
                          disabled={revokeMutation.isPending}
                          onClick={() => setInvToRevoke(inv)}
                        >
                          Revoke
                        </button>
                      ) : (
                        <span className="ws-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(invToRevoke)}
        title="Revoke invitation?"
        message={invToRevoke ? `Revoke the pending invitation for ${invToRevoke.email}? The link will stop working immediately.` : ""}
        confirmLabel="Revoke invitation"
        danger
        pending={revokeMutation.isPending}
        onCancel={() => setInvToRevoke(null)}
        onConfirm={() => invToRevoke && revokeMutation.mutate(invToRevoke._id)}
      />
    </div>
  );
}
