import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  FolderKanban,
  CheckSquare,
  Users,
  Building2,
  CalendarClock,
  Activity,
  Bell,
  UserCircle,
  ShieldCheck,
  Settings,
  MailPlus,
  ScrollText,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  ChevronDown,
} from "lucide-react";
import { useAuth, roleLabel } from "../features/auth/store/AuthContext";
import { notificationsApi, notificationQueryKeys } from "../features/notifications/api/notificationsApi";

export default function AppShell() {
  const { user, logout, organizations, activeOrganization, orgRole, switchOrganization } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const orgId = activeOrganization?._id;

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const bellQuery = useQuery({
    queryKey: notificationQueryKeys.bell(orgId),
    queryFn: () => notificationsApi.list({ limit: 8 }),
    enabled: Boolean(orgId),
    refetchInterval: 30_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id) => notificationsApi.markRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", orgId] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", orgId] }),
  });

  const onLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const onSwitch = async (nextOrgId) => {
    if (!nextOrgId || String(nextOrgId) === String(activeOrganization?._id)) return;
    try {
      await switchOrganization(nextOrgId);
      navigate("/dashboard", { replace: true });
    } catch {
      // server rejects non-members; stay put
    }
  };

  const isAdmin = orgRole === "admin";
  const notifications = bellQuery.data?.data ?? [];
  const unreadCount = bellQuery.data?.unreadCount ?? 0;

  const navItems = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/projects", label: "Projects", icon: FolderKanban },
    { to: "/my-tasks", label: "My Tasks", icon: CheckSquare },
    { to: "/leaves", label: "Leave Management", icon: CalendarClock },
    { to: "/coordination", label: "Coordination", icon: Activity },
    { to: "/employees", label: "Employees", icon: Users },
    { to: "/departments", label: "Departments", icon: Building2 },
    { to: "/notifications", label: "Notifications", icon: Bell },
    { to: "/my-profile", label: "My Profile", icon: UserCircle },
    { to: "/security", label: "Account Security", icon: ShieldCheck },
    { to: "/organization/members", label: "Members", icon: Users },
  ];

  const adminItems = [
    { to: "/organization/settings", label: "Org Settings", icon: Settings },
    { to: "/organization/invitations", label: "Invitations", icon: MailPlus },
    { to: "/audit-logs", label: "Audit Logs", icon: ScrollText },
  ];

  return (
    <div className="ws-shell">
      <div
        className={`ws-mobile-backdrop ${mobileOpen ? "is-open" : ""}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <aside
        aria-label="Primary navigation"
        className={`ws-sidebar ${collapsed ? "is-collapsed" : ""} ${mobileOpen ? "is-mobile-open" : ""}`}
      >
        <div className="ws-sidebar-header">
          <Link to="/dashboard" className="ws-brand" onClick={() => setMobileOpen(false)}>
            <span className="ws-brand-mark">W</span>
            {!collapsed && <span>WorkSphere</span>}
          </Link>
          <button
            type="button"
            className="ws-btn ws-btn-ghost ws-btn-sm ws-desktop-only"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((c) => !c)}
            style={{ color: "#CBD5E1" }}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button
            type="button"
            className="ws-btn ws-btn-ghost ws-btn-sm ws-mobile-only"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            style={{ color: "#CBD5E1" }}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="ws-nav">
          {!collapsed && <div className="ws-nav-section">Workspace</div>}
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `ws-nav-link ${isActive ? "is-active" : ""}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={18} style={{ flexShrink: 0 }} />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}

          {isAdmin && (
            <>
              {!collapsed && <div className="ws-nav-section">Administration</div>}
              {adminItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => `ws-nav-link ${isActive ? "is-active" : ""}`}
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon size={18} style={{ flexShrink: 0 }} />
                    {!collapsed && <span>{item.label}</span>}
                  </NavLink>
                );
              })}
            </>
          )}
        </nav>

        <div className="ws-sidebar-footer">
          <Link
            to="/onboarding"
            onClick={() => setMobileOpen(false)}
            className="ws-nav-link"
            title={collapsed ? "Switch / add organization" : undefined}
          >
            <Building2 size={18} style={{ flexShrink: 0 }} />
            {!collapsed && <span>Organizations</span>}
          </Link>
        </div>
      </aside>

      <div className="ws-main-wrap">
        <header className="ws-topbar">
          <div className="ws-topbar-left">
            <button
              type="button"
              className="ws-btn ws-btn-ghost ws-btn-sm ws-mobile-only"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </button>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.85rem" }}>
              <span className="ws-desktop-only ws-muted">Org:</span>
              <select
                aria-label="Active organization"
                className="ws-select"
                style={{ width: "auto", maxWidth: 220, padding: "6px 10px" }}
                value={activeOrganization?._id ? String(activeOrganization._id) : ""}
                onChange={(e) => onSwitch(e.target.value)}
              >
                {!activeOrganization && <option value="">None yet</option>}
                {organizations.map((o) => (
                  <option key={o._id} value={String(o._id)}>
                    {o.name} ({roleLabel(o.role)})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ws-topbar-right">
            <div className="ws-popover-wrap">
              <button
                type="button"
                className="ws-btn ws-btn-ghost ws-btn-sm"
                aria-label="Notifications"
                aria-expanded={bellOpen}
                onClick={() => {
                  setBellOpen((o) => !o);
                  setProfileOpen(false);
                }}
                style={{ position: "relative" }}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span
                    className="ws-badge ws-badge-danger"
                    style={{ position: "absolute", top: -4, right: -4, padding: "1px 5px", fontSize: "0.68rem" }}
                  >
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="ws-popover" style={{ padding: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <strong>Notifications</strong>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="ws-btn ws-btn-ghost ws-btn-sm"
                        onClick={() => markAllMutation.mutate()}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="ws-muted" style={{ margin: "8px 0" }}>No notifications yet.</p>
                  ) : (
                    <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8, maxHeight: 280, overflowY: "auto" }}>
                      {notifications.map((n) => (
                        <li
                          key={n._id}
                          style={{
                            padding: 8,
                            borderRadius: 6,
                            background: n.readAt ? "transparent" : "#F0FDFA",
                            border: "1px solid var(--ws-border)",
                            fontSize: "0.82rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                            <strong>{n.title}</strong>
                            {!n.readAt && (
                              <button
                                type="button"
                                className="ws-btn ws-btn-ghost ws-btn-sm"
                                style={{ padding: "1px 6px", fontSize: "0.72rem" }}
                                onClick={() => markReadMutation.mutate(n._id)}
                              >
                                Read
                              </button>
                            )}
                          </div>
                          <div className="ws-muted" style={{ fontSize: "0.78rem" }}>{n.message}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div style={{ marginTop: 10, textAlign: "center", borderTop: "1px solid var(--ws-border)", paddingTop: 8 }}>
                    <Link to="/notifications" onClick={() => setBellOpen(false)} style={{ fontSize: "0.84rem" }}>
                      View all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div className="ws-popover-wrap">
              <button
                type="button"
                className="ws-btn ws-btn-sm"
                aria-expanded={profileOpen}
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setBellOpen(false);
                }}
              >
                <span>{user?.name || "Account"}</span>
                {orgRole && <span className="ws-desktop-only ws-muted">· {roleLabel(orgRole)}</span>}
                <ChevronDown size={14} />
              </button>

              {profileOpen && (
                <div className="ws-popover" style={{ padding: 8, minWidth: 210 }}>
                  <div style={{ padding: "6px 10px", borderBottom: "1px solid var(--ws-border)", marginBottom: 6 }}>
                    <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{user?.name}</div>
                    <div className="ws-muted" style={{ fontSize: "0.78rem" }}>{user?.email}</div>
                  </div>
                  <Link
                    to="/my-profile"
                    onClick={() => setProfileOpen(false)}
                    className="ws-btn ws-btn-ghost ws-btn-sm"
                    style={{ width: "100%", justifyContent: "flex-start" }}
                  >
                    My Profile
                  </Link>
                  <Link
                    to="/security"
                    onClick={() => setProfileOpen(false)}
                    className="ws-btn ws-btn-ghost ws-btn-sm"
                    style={{ width: "100%", justifyContent: "flex-start" }}
                  >
                    Account Security
                  </Link>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="ws-btn ws-btn-ghost ws-btn-sm"
                    style={{ width: "100%", justifyContent: "flex-start", color: "var(--ws-danger)" }}
                  >
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="ws-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
