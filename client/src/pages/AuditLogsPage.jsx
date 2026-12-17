import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { auditApi, auditQueryKeys } from "../features/audit/api/auditApi";
import { useAuth } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";

export default function AuditLogsPage() {
  const { activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;
  const isAdmin = orgRole === "admin";

  const [filters, setFilters] = useState({ search: "", entityType: "", action: "", from: "", to: "", page: 1 });

  const query = useQuery({
    queryKey: auditQueryKeys.list(orgId, filters),
    queryFn: () => auditApi.list({ ...filters, limit: 25 }),
    enabled: Boolean(orgId && isAdmin),
  });

  if (!isAdmin) {
    return (
      <div className="ws-card">
        <h1>Audit Logs</h1>
        <p className="ws-muted">Only organization administrators can access audit logs.</p>
      </div>
    );
  }

  const logs = query.data?.data ?? [];
  const pagination = query.data?.pagination ?? { page: 1, pages: 1, total: 0 };

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <h1>Audit Logs</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Append-only organization activity trail for governance and security review.
          </p>
        </div>
      </div>

      <div className="ws-card" style={{ marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
          <input
            aria-label="Search audit logs"
            className="ws-input"
            placeholder="Search actor, summary, action…"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
          />
          <select
            aria-label="Entity type"
            className="ws-select"
            value={filters.entityType}
            onChange={(e) => setFilters((f) => ({ ...f, entityType: e.target.value, page: 1 }))}
          >
            <option value="">All entities</option>
            <option value="organization">Organization</option>
            <option value="membership">Membership</option>
            <option value="invitation">Invitation</option>
            <option value="employee">Employee</option>
            <option value="department">Department</option>
            <option value="project">Project</option>
            <option value="task">Task</option>
            <option value="leave">Leave</option>
            <option value="auth">Account Security</option>
          </select>
          <input
            aria-label="From date"
            type="date"
            className="ws-input"
            value={filters.from}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value, page: 1 }))}
          />
          <input
            aria-label="To date"
            type="date"
            className="ws-input"
            value={filters.to}
            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value, page: 1 }))}
          />
        </div>
      </div>

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.error ? (
        <ErrorState message={query.error.message} onRetry={query.refetch} />
      ) : logs.length === 0 ? (
        <EmptyState title="No audit entries found" description="No recorded events match the current filter criteria." />
      ) : (
        <>
          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry._id}>
                    <td style={{ whiteSpace: "nowrap", fontSize: "0.8rem" }}>
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td>
                      <div>{entry.actor?.name || "System"}</div>
                      <div className="ws-muted" style={{ fontSize: "0.78rem" }}>{entry.actorEmail || entry.actor?.email || ""}</div>
                    </td>
                    <td><span className="ws-badge ws-badge-neutral">{entry.action}</span></td>
                    <td style={{ textTransform: "capitalize" }}>{entry.entityType}</td>
                    <td>{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.pages > 1 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
              <span className="ws-muted">Page {pagination.page} of {pagination.pages} ({pagination.total} events)</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="ws-btn ws-btn-sm" disabled={filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Previous</button>
                <button type="button" className="ws-btn ws-btn-sm" disabled={filters.page >= pagination.pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Next</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
