import { Link, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/store/AuthContext";

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const onLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div style={{ fontFamily: "Arial", minHeight: "100vh", display: "flex" }}>
      <aside
        style={{
          width: 220,
          borderRight: "1px solid #ddd",
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <strong>WorkSphere</strong>
        <nav style={{ display: "grid", gap: 8 }}>
          <Link to="/dashboard">Dashboard</Link>
          <Link to="/projects">Projects</Link>
        </nav>
        <div style={{ marginTop: "auto" }}>
          <p style={{ margin: "0 0 8px" }}>{user?.name} ({user?.role})</p>
          <button onClick={onLogout}>Sign out</button>
        </div>
      </aside>
      <main style={{ flex: 1, padding: 24 }}>
        <Outlet />
      </main>
    </div>
  );
}
