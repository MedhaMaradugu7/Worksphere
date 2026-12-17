import { useState } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Layers, CalendarClock, BarChart3, ArrowRight, LogOut } from "lucide-react";
import { useAuth } from "../features/auth/store/AuthContext";
import { useToast } from "../shared/ui/ToastContext";

const features = [
  {
    icon: Layers,
    title: "Multi-Tenant Project Execution",
    description: "Organization-isolated workspaces, Kanban task boards, dependencies, completion gates, and real-time progress tracking.",
  },
  {
    icon: CalendarClock,
    title: "Workforce & Leave Coordination",
    description: "Employee directory, reporting hierarchies, leave approvals, workload visibility, and deterministic assignment recommendations.",
  },
  {
    icon: BarChart3,
    title: "Role-Scoped Analytics & Alerts",
    description: "Live database-driven dashboards for Admins, Managers, and Employees with persistent deadline and activity notifications.",
  },
  {
    icon: ShieldCheck,
    title: "Enterprise Security & Auditability",
    description: "Rotating refresh tokens, CSRF protection, strict RBAC, password policy enforcement, and append-only audit trails.",
  },
];

export default function LandingPage() {
  const { user, hasOrganization, logout } = useAuth();
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const handleSignOut = async () => {
    setLogoutError("");
    setSigningOut(true);
    try {
      await logout();
      toast.success("Signed out successfully.");
    } catch (err) {
      const msg = err?.message || "Unable to complete sign out. Please try again.";
      setLogoutError(msg);
      toast.error(msg);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--ws-bg)", display: "flex", flexDirection: "column" }}>
      <header
        style={{
          background: "var(--ws-navy)",
          color: "#fff",
          padding: "14px 20px",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700, fontSize: "1.15rem" }}>
            <span className="ws-brand-mark">W</span>
            <span>WorkSphere</span>
          </div>
          <nav aria-label="Primary actions" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            {user ? (
              <>
                <Link to={hasOrganization ? "/dashboard" : "/onboarding"} className="ws-btn ws-btn-primary">
                  Open Workspace <ArrowRight size={16} />
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={signingOut}
                  className="ws-btn ws-btn-ghost"
                  style={{
                    color: "#E2E8F0",
                    borderColor: "rgba(226, 232, 240, 0.3)",
                  }}
                >
                  <LogOut size={16} />
                  <span>{signingOut ? "Signing out…" : "Sign Out"}</span>
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="ws-btn ws-btn-ghost" style={{ color: "#E2E8F0" }}>
                  Sign In
                </Link>
                <Link to="/register" className="ws-btn ws-btn-primary">
                  Register
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {logoutError && (
          <div style={{ maxWidth: 1100, margin: "16px auto 0", padding: "0 24px" }}>
            <div className="ws-alert ws-alert-error" role="alert" style={{ marginBottom: 0 }}>
              {logoutError}
            </div>
          </div>
        )}

        <section
          style={{
            background: "linear-gradient(135deg, #172B4D 0%, #0F1E38 65%, #0F766E 100%)",
            color: "#FFFFFF",
            padding: "64px 24px",
          }}
        >
          <div style={{ maxWidth: 1100, margin: "0 auto" }}>
            <span
              style={{
                display: "inline-block",
                padding: "4px 12px",
                borderRadius: 999,
                background: "rgba(15, 118, 110, 0.3)",
                border: "1px solid rgba(204, 251, 241, 0.35)",
                color: "#CCFBF1",
                fontSize: "0.8rem",
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              Enterprise Workforce & Project Operations Platform
            </span>
            <h1 style={{ color: "#FFFFFF", fontSize: "clamp(2rem, 4vw, 3rem)", maxWidth: 740, lineHeight: 1.15, marginBottom: 16 }}>
              Unify projects, teams, leave coordination, and security in one isolated workspace.
            </h1>
            <p style={{ color: "#CBD5E1", fontSize: "1.08rem", maxWidth: 640, marginBottom: 28 }}>
              Built for multi-organization teams with role-based access control, workload conflict detection, and real-time operational visibility.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              {user ? (
                <Link to={hasOrganization ? "/dashboard" : "/onboarding"} className="ws-btn ws-btn-primary" style={{ padding: "11px 20px" }}>
                  Go to Dashboard <ArrowRight size={16} />
                </Link>
              ) : (
                <>
                  <Link to="/register" className="ws-btn ws-btn-primary" style={{ padding: "11px 20px" }}>
                    Create Organization Account <ArrowRight size={16} />
                  </Link>
                  <Link to="/login" className="ws-btn" style={{ padding: "11px 20px" }}>
                    Sign in to Workspace
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        <section style={{ maxWidth: 1100, margin: "0 auto", padding: "48px 24px" }}>
          <h2 style={{ marginBottom: 8 }}>Platform Capabilities</h2>
          <p className="ws-muted" style={{ marginBottom: 24 }}>
            Designed from the ground up with strict tenant isolation and end-to-end operational workflows.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 18 }}>
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <article key={f.title} className="ws-card">
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 8,
                      background: "var(--ws-teal-soft)",
                      color: "var(--ws-teal)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: 12,
                    }}
                  >
                    <Icon size={20} />
                  </div>
                  <h3>{f.title}</h3>
                  <p className="ws-muted" style={{ marginBottom: 0 }}>{f.description}</p>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer style={{ borderTop: "1px solid var(--ws-border)", background: "var(--ws-card)", padding: "18px 24px", textAlign: "center" }}>
        <span className="ws-muted">WorkSphere Enterprise Operations Platform</span>
      </footer>
    </div>
  );
}
