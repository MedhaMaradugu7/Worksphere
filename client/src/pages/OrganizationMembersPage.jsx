import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { organizationsApi } from "../features/organizations/api/organizationsApi";
import { useAuth, roleLabel } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from "../shared/ui/UiPrimitives";
import ConfirmDialog from "../shared/ui/ConfirmDialog";
import { useToast } from "../shared/ui/ToastContext";

const ROLE_OPTIONS = ["admin", "manager", "member"];

export default function OrganizationMembersPage() {
  const { activeOrganization, orgRole, user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const isAdmin = orgRole === "admin";
  const orgId = activeOrganization?._id;

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [memberToRemove, setMemberToRemove] = useState(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => organizationsApi.listMembers(orgId),
    enabled: Boolean(orgId),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["org-members", orgId] });
    queryClient.invalidateQueries({ queryKey: ["organizations"] });
  };

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }) => organizationsApi.updateMemberRole(orgId, userId, role),
    onSuccess: () => {
      toast.success("Member role updated.");
      invalidate();
    },
    onError: (err) => toast.error(err.message || "Failed to update member role"),
  });

  const removeMutation = useMutation({
    mutationFn: (userId) => organizationsApi.removeMember(orgId, userId),
    onSuccess: () => {
      setMemberToRemove(null);
      toast.success("Member removed from organization.");
      invalidate();
    },
    onError: (err) => {
      setMemberToRemove(null);
      toast.error(err.message || "Failed to remove member");
    },
  });

  const members = useMemo(() => data?.data ?? [], [data?.data]);
  const adminCount = members.filter((m) => m.role === "admin" && m.status === "active").length;

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter && m.role !== roleFilter) return false;
      if (!q) return true;
      const name = String(m.user?.name || "").toLowerCase();
      const email = String(m.user?.email || "").toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }, [members, search, roleFilter]);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div className="ws-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Members</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            {activeOrganization?.name} · {members.length} organization member{members.length === 1 ? "" : "s"}
          </p>
        </div>
        {isAdmin && (
          <Link to="/organization/invitations" className="ws-btn ws-btn-primary">
            Invite members
          </Link>
        )}
      </div>

      <section className="ws-card">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, alignItems: "end" }}>
          <label className="ws-field">
            Search members
            <input
              aria-label="Search members"
              className="ws-input"
              placeholder="Name or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label className="ws-field">
            Filter by role
            <select
              aria-label="Role filter"
              className="ws-select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All roles</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>{roleLabel(r)}</option>
              ))}
            </select>
          </label>
          {(search || roleFilter) && (
            <div>
              <button
                type="button"
                className="ws-btn"
                onClick={() => { setSearch(""); setRoleFilter(""); }}
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      </section>

      {(roleMutation.error || removeMutation.error) && (
        <div className="ws-alert ws-alert-error" role="alert">
          {(roleMutation.error || removeMutation.error)?.message}
        </div>
      )}

      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : filteredMembers.length === 0 ? (
        <EmptyState
          title={members.length === 0 ? "No members yet" : "No members match these filters"}
          description={members.length === 0 ? "Send an invitation to add teammates to this organization." : "Try adjusting your search or role filter."}
        />
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                {isAdmin && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filteredMembers.map((m) => {
                const isSelf = String(m.user?._id) === String(user?._id);
                const isLastAdmin =
                  m.role === "admin" && m.status === "active" && adminCount <= 1;
                return (
                  <tr key={m._id}>
                    <td>
                      <strong style={{ fontWeight: 600 }}>{m.user?.name || "—"}</strong>
                      {isSelf && <span className="ws-badge ws-badge-teal" style={{ marginLeft: 8 }}>You</span>}
                    </td>
                    <td>{m.user?.email || "—"}</td>
                    <td><StatusBadge status={roleLabel(m.role)} /></td>
                    <td><StatusBadge status={m.status} /></td>
                    {isAdmin && (
                      <td style={{ whiteSpace: "nowrap" }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <select
                            aria-label={`Role for ${m.user?.email || m._id}`}
                            className="ws-select"
                            style={{ width: "auto", padding: "5px 10px", fontSize: "0.82rem" }}
                            value={m.role}
                            disabled={isLastAdmin || roleMutation.isPending}
                            onChange={(e) =>
                              roleMutation.mutate({ userId: m.user._id, role: e.target.value })
                            }
                          >
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {roleLabel(r)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="ws-btn ws-btn-sm ws-btn-danger"
                            disabled={isLastAdmin || removeMutation.isPending}
                            onClick={() => setMemberToRemove(m)}
                          >
                            Remove
                          </button>
                          {isLastAdmin && (
                            <span className="ws-muted" style={{ fontSize: "0.78rem" }}>Last administrator</span>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!isAdmin && (
        <p className="ws-muted" style={{ margin: 0 }}>
          Only organization administrators can change member roles or remove members.
        </p>
      )}

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title="Remove member?"
        message={
          memberToRemove
            ? `Remove ${memberToRemove.user?.name || memberToRemove.user?.email} from ${activeOrganization?.name}? They will immediately lose access to this organization's projects and records.`
            : ""
        }
        confirmLabel="Remove member"
        danger
        pending={removeMutation.isPending}
        onCancel={() => setMemberToRemove(null)}
        onConfirm={() => memberToRemove && removeMutation.mutate(memberToRemove.user._id)}
      />
    </div>
  );
}
