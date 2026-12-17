import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { projectsApi, projectQueryKeys } from "../features/projects/api/projectsApi";
import { PROJECT_STATUSES, PROJECT_PRIORITIES } from "../features/tasks/api/tasksApi";
import ProgressBar from "../features/projects/components/ProgressBar";
import { useAuth } from "../features/auth/store/AuthContext";
import { StatusBadge, EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

export default function ProjectListPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { orgRole, activeOrganization } = useAuth();
  const orgId = activeOrganization?._id;
  const canCreateProject = orgRole === "admin" || orgRole === "manager";
  const [name, setName] = useState("");
  const [priority, setPriority] = useState("medium");
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ search: "", status: "", priority: "" });

  const { data, isLoading, error: loadError, refetch } = useQuery({
    queryKey: projectQueryKeys.projects(orgId, filters),
    queryFn: () => projectsApi.list(filters),
    enabled: Boolean(orgId),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["projects", orgId] });
    queryClient.invalidateQueries({ queryKey: ["analytics", orgId] });
  };

  const createMutation = useMutation({
    mutationFn: (payload) => projectsApi.create(payload),
    onSuccess: () => {
      setName("");
      setPriority("medium");
      toast.success("Project created.");
      invalidate();
    },
    onError: (err) => setError(err.message || "Failed to create project"),
  });

  const projects = data?.data ?? [];

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    createMutation.mutate({ name, priority });
  };

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <h1>Projects</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Organization-scoped projects, progress tracking, and team workspaces.
          </p>
        </div>
      </div>

      <div className="ws-card" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            aria-label="Search projects"
            className="ws-input"
            style={{ maxWidth: 260 }}
            placeholder="Search projects…"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          />
          <select
            aria-label="Filter by status"
            className="ws-select"
            style={{ maxWidth: 180 }}
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="">All statuses</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Filter by priority"
            className="ws-select"
            style={{ maxWidth: 180 }}
            value={filters.priority}
            onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value }))}
          >
            <option value="">All priorities</option>
            {PROJECT_PRIORITIES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {canCreateProject ? (
        <form onSubmit={onSubmit} className="ws-card" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18, alignItems: "center" }}>
          <input
            className="ws-input"
            placeholder="New project name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{ flex: "1 1 240px" }}
          />
          <select
            aria-label="New project priority"
            className="ws-select"
            style={{ width: "auto" }}
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            {PROJECT_PRIORITIES.map((p) => (
              <option key={p} value={p}>{p} priority</option>
            ))}
          </select>
          <button type="submit" className="ws-btn ws-btn-primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Creating…" : "Create project"}
          </button>
        </form>
      ) : (
        <p className="ws-muted">Employees can view authorized projects but cannot create them.</p>
      )}

      {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : loadError ? (
        <ErrorState message={loadError.message} onRetry={refetch} />
      ) : projects.length === 0 ? (
        <EmptyState title="No projects match" description="Create a project or adjust your search filters." />
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Owner</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p._id}>
                  <td>
                    <Link to={`/projects/${p._id}`} style={{ fontWeight: 600 }}>{p.name}</Link>
                  </td>
                  <td><StatusBadge status={p.status} /></td>
                  <td><StatusBadge status={p.priority || "medium"} /></td>
                  <td>{p.owner?.name || "—"}</td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <ProgressBar value={p.progress ?? 0} label={`${p.name} progress`} />
                      <span className="ws-muted" style={{ fontSize: "0.8rem" }}>
                        {p.completedTasks ?? 0}/{p.totalTasks ?? 0}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
