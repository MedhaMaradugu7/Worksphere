import { Link, useNavigate } from "react-router-dom";
import { useAuth, roleLabel } from "../features/auth/store/AuthContext";
import { StatusBadge } from "../shared/ui/UiPrimitives";

export default function OrganizationOnboardingPage() {
  const { user, organizations, switchOrganization } = useAuth();
  const navigate = useNavigate();

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card" style={{ maxWidth: 560 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <span className="ws-brand-mark">W</span>
          <strong style={{ fontSize: "1.1rem", color: "var(--ws-navy)" }}>WorkSphere</strong>
        </div>
        <h1 style={{ fontSize: "1.45rem" }}>Choose or create an organization</h1>
        <p className="ws-muted">
          Welcome{user?.name ? `, ${user.name}` : ""}. Projects, workforce profiles, and leave records are isolated inside each organization.
        </p>

        {organizations.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <h2>Your organizations</h2>
            <div style={{ display: "grid", gap: 8 }}>
              {organizations.map((o) => (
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
                  </div>
                  <button
                    type="button"
                    className="ws-btn ws-btn-primary ws-btn-sm"
                    onClick={async () => {
                      await switchOrganization(o._id);
                      navigate("/dashboard", { replace: true });
                    }}
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ padding: 14, border: "1px solid var(--ws-border)", borderRadius: 8 }}>
            <h3 style={{ marginBottom: 4 }}>New organization</h3>
            <p className="ws-muted" style={{ marginTop: 0 }}>
              Create a workspace and become its administrator.
            </p>
            <Link to="/organizations/new" className="ws-btn ws-btn-primary">
              Create an organization
            </Link>
          </div>

          <div style={{ padding: 14, border: "1px solid var(--ws-border)", borderRadius: 8 }}>
            <h3 style={{ marginBottom: 4 }}>Have an invitation?</h3>
            <p className="ws-muted" style={{ margin: 0 }}>
              Open the invitation link you were sent (<code>/invitations/accept?token=…</code>) while signed in with the invited email address.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
