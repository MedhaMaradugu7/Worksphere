import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { organizationsApi } from "../features/organizations/api/organizationsApi";
import { useAuth, roleLabel } from "../features/auth/store/AuthContext";
import { ErrorState, LoadingSkeleton, StatusBadge } from "../shared/ui/UiPrimitives";

export default function SelectOrganizationPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { organizations, activeOrganization, switchOrganization } = useAuth();
  const [error, setError] = useState("");

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ["organizations"],
    queryFn: organizationsApi.list,
  });

  const switchMutation = useMutation({
    mutationFn: (orgId) => switchOrganization(orgId),
    onSuccess: () => {
      queryClient.invalidateQueries();
      navigate("/dashboard", { replace: true });
    },
    onError: (err) => setError(err.message || "Failed to switch organization"),
  });

  const orgs = data?.data ?? organizations;

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card" style={{ maxWidth: 540 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <span className="ws-brand-mark">W</span>
          <strong style={{ fontSize: "1.1rem", color: "var(--ws-navy)" }}>WorkSphere</strong>
        </div>
        <h1 style={{ fontSize: "1.45rem" }}>Select organization</h1>
        <p className="ws-muted" style={{ marginTop: 0 }}>
          Switch workspaces or create a new organization.
        </p>
        {isLoading && <LoadingSkeleton rows={3} />}
        {loadError && <ErrorState message={loadError.message} />}
        {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}
        {!isLoading && orgs.length === 0 && <p className="ws-muted">No organizations yet.</p>}
        <div style={{ display: "grid", gap: 8 }}>
          {orgs.map((o) => {
            const isActive = String(o._id) === String(activeOrganization?._id);
            return (
              <div
                key={o._id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 12px",
                  border: "1px solid var(--ws-border)",
                  borderRadius: 8,
                }}
              >
                <div>
                  <strong>{o.name}</strong>{" "}
                  <StatusBadge status={roleLabel(o.role)} />
                  {isActive && <span className="ws-badge ws-badge-teal" style={{ marginLeft: 6 }}>Active</span>}
                </div>
                <button
                  type="button"
                  className="ws-btn ws-btn-primary ws-btn-sm"
                  disabled={switchMutation.isPending}
                  onClick={() => switchMutation.mutate(o._id)}
                >
                  Open
                </button>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--ws-border)", display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <Link to="/organizations/new" className="ws-btn ws-btn-sm">New organization</Link>
          {activeOrganization && (
            <Link to="/dashboard" className="ws-btn ws-btn-sm ws-btn-ghost">Back to dashboard</Link>
          )}
        </div>
      </section>
    </main>
  );
}
