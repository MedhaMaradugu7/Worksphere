import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { tasksApi, taskQueryKeys, TASK_STATUSES } from "../features/tasks/api/tasksApi";
import { useAuth } from "../features/auth/store/AuthContext";
import { StatusBadge, EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

export default function MyTasksPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { activeOrganization } = useAuth();
  const orgId = activeOrganization?._id;
  const [filters, setFilters] = useState({ search: "", status: "" });
  const [error, setError] = useState("");

  const { data, isLoading, error: loadError, refetch } = useQuery({
    queryKey: taskQueryKeys.myTasks(orgId, filters),
    queryFn: () => tasksApi.listMine(filters),
    enabled: Boolean(orgId),
  });

  const updateStatus = useMutation({
    mutationFn: ({ taskId, status }) => tasksApi.update(taskId, { status }),
    onSuccess: () => {
      setError("");
      toast.success("Task status updated.");
      queryClient.invalidateQueries({ queryKey: ["my-tasks", orgId] });
      queryClient.invalidateQueries({ queryKey: ["tasks", orgId] });
      queryClient.invalidateQueries({ queryKey: ["analytics", orgId] });
    },
    onError: (err) => {
      const deps = err?.data?.incompleteDependencies;
      if (Array.isArray(deps) && deps.length > 0) {
        setError(`${err.message}: ${deps.map((d) => `${d.title} (${d.status})`).join(", ")}`);
      } else {
        setError(err.message || "Failed to update task");
      }
    },
  });

  const tasks = data?.data ?? [];
  const overdue = tasks.filter((t) => t.overdue);
  const upcoming = tasks.filter((t) => t.upcoming);
  const completed = tasks.filter((t) => t.status === "done");

  const renderList = (items, emptyText) => {
    if (items.length === 0) return <p className="ws-muted">{emptyText}</p>;
    return (
      <div className="ws-table-wrap">
        <table className="ws-table">
          <thead>
            <tr>
              <th>Task</th>
              <th>Project</th>
              <th>Priority</th>
              <th>Due Date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {items.map((t) => (
              <tr key={t._id}>
                <td>
                  <strong>{t.title}</strong>
                  {t.overdue && (
                    <span className="ws-badge ws-badge-danger" style={{ marginLeft: 8 }}>Overdue</span>
                  )}
                </td>
                <td>
                  {t.project?.name ? (
                    <Link to={`/projects/${t.project._id}`}>{t.project.name}</Link>
                  ) : (
                    "Project"
                  )}
                </td>
                <td><StatusBadge status={t.priority} /></td>
                <td>{t.dueDate ? String(t.dueDate).slice(0, 10) : "—"}</td>
                <td>
                  <select
                    aria-label={`Status for ${t.title}`}
                    className="ws-select"
                    style={{ width: "auto", padding: "5px 8px" }}
                    value={t.status}
                    disabled={updateStatus.isPending}
                    onChange={(e) => {
                      setError("");
                      updateStatus.mutate({ taskId: t._id, status: e.target.value });
                    }}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <h1>My Tasks</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Tasks assigned to you in {activeOrganization?.name || "this organization"}.
          </p>
        </div>
      </div>

      <div className="ws-card" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            aria-label="Search my tasks"
            className="ws-input"
            style={{ maxWidth: 280 }}
            placeholder="Search my tasks…"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          />
          <select
            aria-label="Filter by status"
            className="ws-select"
            style={{ maxWidth: 200 }}
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="">All statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}
      {isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : loadError ? (
        <ErrorState message={loadError.message} onRetry={refetch} />
      ) : tasks.length === 0 ? (
        <EmptyState title="No tasks assigned to you yet" description="Tasks assigned to your account in this organization will appear here." />
      ) : (
        <div style={{ display: "grid", gap: 22 }}>
          <section>
            <h2>Overdue ({overdue.length})</h2>
            {renderList(overdue, "Nothing overdue. Good work.")}
          </section>

          <section>
            <h2>Upcoming Deadlines ({upcoming.length})</h2>
            {renderList(upcoming, "No deadlines in the next 7 days.")}
          </section>

          <section>
            <h2>All Assigned Tasks ({tasks.length})</h2>
            {renderList(tasks, "No tasks assigned to you yet.")}
          </section>

          <section>
            <h2>Completed ({completed.length})</h2>
            {renderList(completed, "No completed tasks yet.")}
          </section>
        </div>
      )}
    </div>
  );
}
