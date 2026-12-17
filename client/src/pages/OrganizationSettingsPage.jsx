import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { organizationsApi } from "../features/organizations/api/organizationsApi";
import { roleLabel, useAuth } from "../features/auth/store/AuthContext";
import { EmptyState, StatusBadge } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

export default function OrganizationSettingsPage() {
  const { activeOrganization, orgRole, refresh } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (activeOrganization) setName(activeOrganization.name || "");
  }, [activeOrganization]);

  const updateMutation = useMutation({
    mutationFn: (payload) => organizationsApi.update(activeOrganization._id, payload),
    onSuccess: async () => {
      setError("");
      setSaved(true);
      toast.success("Organization settings saved.");
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      await refresh();
    },
    onError: (err) => {
      const msg = err.message || "Failed to update organization";
      setError(msg);
      toast.error(msg);
    },
  });

  if (orgRole !== "admin") {
    return (
      <div style={{ display: "grid", gap: 20 }}>
        <div className="ws-page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1>Organization Settings</h1>
            <p className="ws-muted" style={{ margin: 0 }}>Workspace identity and administration</p>
          </div>
        </div>
        <EmptyState
          title="Administrator access required"
          description="Only organization administrators can modify organization settings."
          action={<Link to="/dashboard" className="ws-btn ws-btn-primary">Back to dashboard</Link>}
        />
      </div>
    );
  }

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    setSaved(false);
    updateMutation.mutate({ name: name.trim() });
  };

  return (
    <div style={{ display: "grid", gap: 20, maxWidth: 880 }}>
      <div className="ws-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Organization Settings</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Manage workspace identity for {activeOrganization?.name}
          </p>
        </div>
        <Link to="/organization/members" className="ws-btn">Manage members</Link>
      </div>

      <div className="ws-grid-2">
        <section className="ws-card" aria-labelledby="org-details-heading">
          <h2 id="org-details-heading">General details</h2>
          <p className="ws-muted" style={{ marginTop: 0 }}>
            Update how your organization appears across WorkSphere navigation, invitations, and audit logs.
          </p>
          <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
            <label className="ws-field">
              Organization name
              <input
                aria-label="Organization name"
                className="ws-input"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => { setName(e.target.value); setSaved(false); }}
              />
            </label>
            {error && <div className="ws-alert ws-alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
            {saved && <div className="ws-alert ws-alert-success" role="status" style={{ marginBottom: 0 }}>Saved organization settings.</div>}
            <div>
              <button type="submit" className="ws-btn ws-btn-primary" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        </section>

        <section className="ws-card" aria-labelledby="org-meta-heading">
          <h2 id="org-meta-heading">Workspace metadata</h2>
          <dl style={{ display: "grid", gap: 12, margin: 0 }}>
            <div>
              <dt className="ws-muted">Active workspace</dt>
              <dd style={{ margin: 0, fontWeight: 600 }}>{activeOrganization?.name || "—"}</dd>
            </div>
            <div>
              <dt className="ws-muted">Slug</dt>
              <dd style={{ margin: 0 }}><code>{activeOrganization?.slug || "—"}</code></dd>
            </div>
            <div>
              <dt className="ws-muted">Your role</dt>
              <dd style={{ margin: "4px 0 0" }}><StatusBadge status={roleLabel(orgRole)} /></dd>
            </div>
            <div>
              <dt className="ws-muted">Data isolation</dt>
              <dd style={{ margin: 0, fontSize: "0.85rem" }} className="ws-muted">
                All projects, tasks, employee profiles, leaves, notifications, and audit logs remain strictly scoped to this organization.
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
