import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { projectsApi, projectQueryKeys } from "../features/projects/api/projectsApi";
import {
  tasksApi,
  TASK_STATUSES,
  TASK_PRIORITIES,
  PROJECT_STATUSES,
  PROJECT_PRIORITIES,
} from "../features/tasks/api/tasksApi";
import { organizationsApi } from "../features/organizations/api/organizationsApi";
import { coordinationApi } from "../features/workforce/api/coordinationApi";
import ProgressBar from "../features/projects/components/ProgressBar";
import { useAuth } from "../features/auth/store/AuthContext";
import { StatusBadge, EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";
import ConfirmDialog from "../shared/ui/ConfirmDialog";
import { useToast } from "../shared/ui/ToastContext";

const BOARD_COLUMNS = [
  { status: "todo", label: "To Do" },
  { status: "in-progress", label: "In Progress" },
  { status: "in-review", label: "In Review" },
  { status: "done", label: "Completed" },
  { status: "blocked", label: "Blocked" },
];

export default function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user, orgRole, activeOrganization } = useAuth();
  const orgId = activeOrganization?._id;
  const canManage = orgRole === "admin" || orgRole === "manager";

  const [error, setError] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [newTask, setNewTask] = useState({
    title: "",
    description: "",
    priority: "medium",
    assignee: "",
    startDate: "",
    dueDate: "",
    estimatedHours: "",
  });
  const [editForm, setEditForm] = useState(null);
  const [memberToAdd, setMemberToAdd] = useState("");
  const [confirmProjectDelete, setConfirmProjectDelete] = useState(false);
  const [confirmProjectArchive, setConfirmProjectArchive] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [conflictPrompt, setConflictPrompt] = useState(null); // { kind: 'create'|'update', taskId?, payload, reasons }
  const [showRecommender, setShowRecommender] = useState(false);
  const [recSkill, setRecSkill] = useState("");

  const { data: projectRes, isLoading, error: loadError, refetch } = useQuery({
    queryKey: projectQueryKeys.project(orgId, id),
    queryFn: () => projectsApi.get(id),
    enabled: Boolean(orgId && id),
  });

  const {
    data: tasksRes,
    isLoading: tasksLoading,
    error: tasksError,
    refetch: refetchTasks,
  } = useQuery({
    queryKey: projectQueryKeys.projectTasks(orgId, id),
    queryFn: () => tasksApi.listByProject(id),
    enabled: Boolean(orgId && id),
  });

  const { data: membersRes } = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => organizationsApi.listMembers(orgId),
    enabled: Boolean(orgId) && canManage,
  });

  const recommendationsQuery = useQuery({
    queryKey: ["project-recommendations", orgId, id, recSkill],
    queryFn: () => coordinationApi.getRecommendations({ projectId: id, skill: recSkill }),
    enabled: Boolean(orgId && id && canManage && showRecommender),
  });

  const project = projectRes?.data;
  const tasks = tasksRes?.data ?? [];
  const orgMembers = (membersRes?.data ?? []).filter((m) => m.status === "active");
  const isOwner = Boolean(project && String(project.owner?._id || project.owner) === String(user?._id));
  const canDeleteProject = orgRole === "admin" || (orgRole === "manager" && isOwner);

  useEffect(() => {
    if (!project) return;
    setEditForm({
      name: project.name || "",
      description: project.description || "",
      status: project.status || "planning",
      priority: project.priority || "medium",
      startDate: project.startDate ? String(project.startDate).slice(0, 10) : "",
      endDate: project.endDate ? String(project.endDate).slice(0, 10) : "",
    });
  }, [project]);

  const invalidateProject = () => {
    queryClient.invalidateQueries({ queryKey: ["project", orgId, id] });
    queryClient.invalidateQueries({ queryKey: ["projects", orgId] });
    queryClient.invalidateQueries({ queryKey: ["analytics", orgId] });
  };
  const invalidateTasks = () => {
    queryClient.invalidateQueries({ queryKey: ["tasks", orgId, id] });
    queryClient.invalidateQueries({ queryKey: ["project", orgId, id] });
    queryClient.invalidateQueries({ queryKey: ["projects", orgId] });
    queryClient.invalidateQueries({ queryKey: ["my-tasks", orgId] });
    queryClient.invalidateQueries({ queryKey: ["analytics", orgId] });
  };

  const formatTaskError = (err, fallback) => {
    const deps = err?.data?.incompleteDependencies;
    if (Array.isArray(deps) && deps.length > 0) {
      return `${err.message}: ${deps.map((d) => `${d.title} (${d.status})`).join(", ")}`;
    }
    return err?.message || fallback;
  };

  const createTask = useMutation({
    mutationFn: (payload) => tasksApi.create(id, payload),
    onSuccess: () => {
      setNewTask({
        title: "",
        description: "",
        priority: "medium",
        assignee: "",
        startDate: "",
        dueDate: "",
        estimatedHours: "",
      });
      setConflictPrompt(null);
      setError("");
      toast.success("Task created.");
      invalidateTasks();
    },
    onError: (err, variables) => {
      if (err?.status === 409 && err?.code === "ASSIGNMENT_CONFLICT" && err?.data?.conflicts?.soft?.length) {
        setConflictPrompt({
          kind: "create",
          payload: variables,
          reasons: err.data.conflicts.soft,
        });
        return;
      }
      setError(formatTaskError(err, "Failed to create task"));
    },
  });

  const updateTask = useMutation({
    mutationFn: ({ taskId, payload }) => tasksApi.update(taskId, payload),
    onSuccess: () => {
      setConflictPrompt(null);
      setError("");
      toast.success("Task updated.");
      invalidateTasks();
    },
    onError: (err, variables) => {
      if (err?.status === 409 && err?.code === "ASSIGNMENT_CONFLICT" && err?.data?.conflicts?.soft?.length) {
        setConflictPrompt({
          kind: "update",
          taskId: variables.taskId,
          payload: variables.payload,
          reasons: err.data.conflicts.soft,
        });
        return;
      }
      setError(formatTaskError(err, "Failed to update task"));
    },
  });

  const deleteTask = useMutation({
    mutationFn: (taskId) => tasksApi.remove(taskId),
    onSuccess: (_, taskId) => {
      if (String(selectedTaskId) === String(taskId)) setSelectedTaskId(null);
      setTaskToDelete(null);
      toast.success("Task deleted.");
      invalidateTasks();
    },
    onError: (err) => setError(err.message || "Failed to delete task"),
  });

  const addComment = useMutation({
    mutationFn: ({ taskId, body }) => tasksApi.addComment(taskId, body),
    onSuccess: () => {
      toast.success("Comment added.");
      invalidateTasks();
    },
    onError: (err) => setError(err.message || "Failed to add comment"),
  });

  const updateProject = useMutation({
    mutationFn: (payload) => projectsApi.update(id, payload),
    onSuccess: () => {
      setConfirmProjectArchive(false);
      toast.success("Project updated.");
      invalidateProject();
    },
    onError: (err) => setError(err.message || "Failed to update project"),
  });

  const deleteProject = useMutation({
    mutationFn: () => projectsApi.remove(id),
    onSuccess: () => {
      toast.success("Project deleted.");
      queryClient.invalidateQueries({ queryKey: ["projects", orgId] });
      navigate("/projects", { replace: true });
    },
    onError: (err) => setError(err.message || "Failed to delete project"),
  });

  const memberOptions = useMemo(() => {
    const inProject = new Set((project?.members || []).map((m) => String(m._id || m)));
    return orgMembers.filter((m) => !inProject.has(String(m.user?._id || m.user)));
  }, [orgMembers, project]);

  const selectedTask = tasks.find((t) => String(t._id) === String(selectedTaskId)) || null;

  const onCreateTask = (e) => {
    e.preventDefault();
    setError("");
    const payload = { title: newTask.title, priority: newTask.priority };
    if (newTask.description.trim()) payload.description = newTask.description.trim();
    if (newTask.assignee) payload.assignee = newTask.assignee;
    if (newTask.startDate) payload.startDate = newTask.startDate;
    if (newTask.dueDate) payload.dueDate = newTask.dueDate;
    if (newTask.estimatedHours !== "") payload.estimatedHours = Number(newTask.estimatedHours);
    createTask.mutate(payload);
  };

  const onSaveProject = (e) => {
    e.preventDefault();
    setError("");
    if (!editForm) return;
    const payload = {};
    ["name", "description", "status", "priority", "startDate", "endDate"].forEach((key) => {
      if (editForm[key] !== undefined && editForm[key] !== "") payload[key] = editForm[key];
    });
    updateProject.mutate(payload);
  };

  const onAddMember = (e) => {
    e.preventDefault();
    if (!memberToAdd || !project) return;
    setError("");
    const current = (project.members || []).map((m) => String(m._id || m));
    updateProject.mutate({ members: [...current, memberToAdd] });
    setMemberToAdd("");
  };

  const onRemoveMember = (memberId) => {
    if (!project) return;
    setError("");
    const remaining = (project.members || [])
      .map((m) => String(m._id || m))
      .filter((mid) => mid !== String(memberId));
    updateProject.mutate({ members: remaining });
  };

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (loadError) return <ErrorState message={loadError.message} onRetry={refetch} />;
  if (!project) return <EmptyState title="Project not found" description="It may have been deleted or belongs to another organization." />;

  const canUpdateStatus = (t) => {
    const isAssignee = String(t.assignee?._id || t.assignee) === String(user?._id);
    return canManage || isAssignee;
  };

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0 }}>{project.name}</h1>
            <StatusBadge status={project.status} />
            <StatusBadge status={project.priority || "medium"} />
          </div>
          <p className="ws-muted" style={{ margin: "6px 0 0" }}>
            {project.description || "No description provided."}
            {project.owner?.name ? ` · Owner: ${project.owner.name}` : ""}
            {project.endDate ? ` · Deadline: ${String(project.endDate).slice(0, 10)}` : ""}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {canManage && project.status !== "archived" && (
            <button type="button" className="ws-btn" onClick={() => setConfirmProjectArchive(true)}>
              Archive project
            </button>
          )}
          {canDeleteProject && (
            <button type="button" className="ws-btn ws-btn-danger" onClick={() => setConfirmProjectDelete(true)}>
              Delete project
            </button>
          )}
        </div>
      </div>

      <div className="ws-card" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: canManage ? 14 : 0 }}>
          <strong>Progress:</strong>
          <ProgressBar value={project.progress ?? 0} label={`${project.name} progress`} />
          <span className="ws-muted">
            ({project.completedTasks ?? 0}/{project.totalTasks ?? 0} tasks completed)
          </span>
        </div>

        {canManage && editForm && (
          <form onSubmit={onSaveProject} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, alignItems: "end" }}>
            <label className="ws-field">
              Name
              <input aria-label="Project name" className="ws-input" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required />
            </label>
            <label className="ws-field">
              Description
              <input aria-label="Project description" className="ws-input" value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} placeholder="Description" />
            </label>
            <label className="ws-field">
              Status
              <select aria-label="Project status" className="ws-select" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="ws-field">
              Priority
              <select aria-label="Project priority" className="ws-select" value={editForm.priority} onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}>
                {PROJECT_PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="ws-field">
              Start date
              <input aria-label="Start date" type="date" className="ws-input" value={editForm.startDate} onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })} />
            </label>
            <label className="ws-field">
              Deadline
              <input aria-label="Deadline" type="date" className="ws-input" value={editForm.endDate} onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })} />
            </label>
            <button type="submit" className="ws-btn ws-btn-primary" disabled={updateProject.isPending}>
              {updateProject.isPending ? "Saving…" : "Save project"}
            </button>
          </form>
        )}
      </div>

      <section className="ws-card" style={{ marginBottom: 18 }}>
        <h2>Project team ({(project.members || []).length})</h2>
        {(project.members || []).length === 0 ? (
          <p className="ws-muted">No team members assigned yet.</p>
        ) : (
          <ul style={{ paddingLeft: 18, margin: "0 0 12px", display: "grid", gap: 6 }}>
            {(project.members || []).map((m) => (
              <li key={m._id || m} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span>
                  <strong>{m.name || m._id}</strong>
                  {m.designation ? ` · ${m.designation}` : ""}
                  {m.department?.name ? ` · ${m.department.name}` : ""}
                </span>
                {canManage && (
                  <button type="button" className="ws-btn ws-btn-sm" onClick={() => onRemoveMember(m._id || m)}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <form onSubmit={onAddMember} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select aria-label="Organization member" className="ws-select" style={{ maxWidth: 320 }} value={memberToAdd} onChange={(e) => setMemberToAdd(e.target.value)} required>
              <option value="">Select a member…</option>
              {memberOptions.map((m) => (
                <option key={m.user?._id || m.user} value={String(m.user?._id || m.user)}>
                  {m.user?.name || m.user} ({m.role})
                </option>
              ))}
            </select>
            <button type="submit" className="ws-btn ws-btn-primary" disabled={updateProject.isPending || !memberToAdd}>
              Add member
            </button>
          </form>
        )}
      </section>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>
          Kanban board ({tasksLoading ? "…" : tasksError ? "unavailable" : `${tasks.length} tasks`})
        </h2>
        {canManage && (
          <button type="button" className="ws-btn ws-btn-sm" onClick={() => setShowRecommender((v) => !v)}>
            {showRecommender ? "Hide assignee recommender" : "Recommend assignee"}
          </button>
        )}
      </div>

      {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}

      {canManage && showRecommender && (
        <div className="ws-card" style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <strong>Recommended Assignees for {project.name}</strong>
            <input
              aria-label="Filter recommendations by skill"
              className="ws-input"
              style={{ maxWidth: 240 }}
              placeholder="Optional skill filter…"
              value={recSkill}
              onChange={(e) => setRecSkill(e.target.value)}
            />
          </div>
          {recommendationsQuery.isLoading ? (
            <p className="ws-muted">Scoring candidates…</p>
          ) : (
            <div style={{ display: "flex", gap: 10, overflowX: "auto" }}>
              {(recommendationsQuery.data?.data?.recommendations || []).slice(0, 5).map((rec) => (
                <div key={rec.employeeId} style={{ minWidth: 220, border: "1px solid var(--ws-border)", borderRadius: 8, padding: 10 }}>
                  <div style={{ fontWeight: 600 }}>{rec.fullName}</div>
                  <div className="ws-muted" style={{ fontSize: "0.78rem" }}>
                    Score: {rec.score} · {rec.available ? "Available" : "Unavailable"} · {rec.workload.estimatedHours}h
                  </div>
                  <div className="ws-muted" style={{ fontSize: "0.75rem", margin: "4px 0 8px" }}>
                    {rec.reasons.slice(0, 2).join(" · ")}
                  </div>
                  {rec.eligible && (
                    <button
                      type="button"
                      className="ws-btn ws-btn-sm ws-btn-primary"
                      onClick={() => setNewTask((nt) => ({ ...nt, assignee: String(rec.userId) }))}
                    >
                      Use for new task
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {canManage && (
        <form onSubmit={onCreateTask} className="ws-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 18, alignItems: "end" }}>
          <label className="ws-field">
            Task title
            <input aria-label="Task title" className="ws-input" placeholder="New task title" value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} required />
          </label>
          <label className="ws-field">
            Description
            <input aria-label="Task description" className="ws-input" placeholder="Optional details" value={newTask.description} onChange={(e) => setNewTask({ ...newTask, description: e.target.value })} />
          </label>
          <label className="ws-field">
            Priority
            <select aria-label="Task priority" className="ws-select" value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })}>
              {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="ws-field">
            Assignee
            <select aria-label="Assignee" className="ws-select" value={newTask.assignee} onChange={(e) => setNewTask({ ...newTask, assignee: e.target.value })}>
              <option value="">Unassigned</option>
              {orgMembers.map((m) => (
                <option key={m.user?._id || m.user} value={String(m.user?._id || m.user)}>{m.user?.name || m.user}</option>
              ))}
            </select>
          </label>
          <label className="ws-field">
            Due date
            <input aria-label="Due date" type="date" className="ws-input" value={newTask.dueDate} onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })} />
          </label>
          <label className="ws-field">
            Est. hours
            <input aria-label="Estimated hours" type="number" min="0" step="0.5" placeholder="Hours" className="ws-input" value={newTask.estimatedHours} onChange={(e) => setNewTask({ ...newTask, estimatedHours: e.target.value })} />
          </label>
          <button type="submit" className="ws-btn ws-btn-primary" disabled={createTask.isPending}>
            {createTask.isPending ? "Creating…" : "Add task"}
          </button>
        </form>
      )}

      {tasksLoading ? (
        <LoadingSkeleton rows={4} />
      ) : tasksError ? (
        <ErrorState message={tasksError.message || "Failed to load project tasks"} onRetry={refetchTasks} />
      ) : tasks.length === 0 ? (
        <EmptyState title="No tasks yet" description="Create tasks above to organize work across the Kanban board." />
      ) : (
        <div className="ws-kanban">
          {BOARD_COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.status);
            return (
              <section key={col.status} aria-label={col.label} className="ws-kanban-col">
                <h3 style={{ marginBottom: 10 }}>{col.label} ({colTasks.length})</h3>
                {colTasks.map((t) => (
                  <article key={t._id} className="ws-kanban-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6, marginBottom: 6 }}>
                      <strong>{t.title}</strong>
                      <StatusBadge status={t.priority} />
                    </div>
                    <div className="ws-muted" style={{ fontSize: "0.8rem" }}>
                      {t.assignee?.name ? t.assignee.name : "Unassigned"}
                      {t.dueDate ? ` · due ${String(t.dueDate).slice(0, 10)}` : ""}
                      {t.estimatedHours != null ? ` · ${t.estimatedHours}h` : ""}
                    </div>
                    {t.overdue && (
                      <div style={{ color: "var(--ws-danger)", fontSize: "0.78rem", fontWeight: 600, marginTop: 4 }}>
                        Overdue
                      </div>
                    )}
                    {t.blockedBy?.length > 0 && (
                      <div style={{ color: "var(--ws-warning)", fontSize: "0.78rem", marginTop: 4 }}>
                        Waiting on: {t.blockedBy.map((d) => `${d.title} (${d.status})`).join(", ")}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                      <button type="button" className="ws-btn ws-btn-sm" onClick={() => setSelectedTaskId(String(t._id))}>
                        Details
                      </button>
                      {canUpdateStatus(t) && (
                        <select
                          aria-label={`Status for ${t.title}`}
                          className="ws-select"
                          style={{ width: "auto", padding: "4px 8px", fontSize: "0.8rem" }}
                          value={t.status}
                          disabled={updateTask.isPending}
                          onChange={(e) => {
                            setError("");
                            updateTask.mutate({ taskId: t._id, payload: { status: e.target.value } });
                          }}
                        >
                          {TASK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {selectedTask && (
        <TaskDetail
          key={selectedTask._id}
          task={selectedTask}
          allTasks={tasks}
          orgMembers={orgMembers}
          canManage={canManage}
          canUpdateStatus={canUpdateStatus(selectedTask)}
          onClose={() => setSelectedTaskId(null)}
          onUpdate={(payload) => updateTask.mutate({ taskId: selectedTask._id, payload })}
          onDelete={() => setTaskToDelete(selectedTask)}
          onComment={(body) => addComment.mutate({ taskId: selectedTask._id, body })}
          updating={updateTask.isPending}
        />
      )}

      <ConfirmDialog
        open={confirmProjectArchive}
        title="Archive project"
        message={`Archive "${project.name}"? You can reactivate it later from project settings.`}
        confirmLabel="Archive project"
        pending={updateProject.isPending}
        onCancel={() => setConfirmProjectArchive(false)}
        onConfirm={() => updateProject.mutate({ status: "archived" })}
      />

      <ConfirmDialog
        open={confirmProjectDelete}
        title="Delete project"
        message={`Permanently delete "${project.name}" and all ${tasks.length} task(s)? This cannot be undone.`}
        confirmLabel="Delete project"
        danger
        pending={deleteProject.isPending}
        onCancel={() => setConfirmProjectDelete(false)}
        onConfirm={() => deleteProject.mutate()}
      />

      <ConfirmDialog
        open={Boolean(taskToDelete)}
        title="Delete task"
        message={`Delete "${taskToDelete?.title}"? Any dependent tasks will have this dependency cleared automatically.`}
        confirmLabel="Delete task"
        danger
        pending={deleteTask.isPending}
        onCancel={() => setTaskToDelete(null)}
        onConfirm={() => deleteTask.mutate(taskToDelete._id)}
      />

      <ConfirmDialog
        open={Boolean(conflictPrompt)}
        title="Assignment workload / leave conflict"
        message="The selected assignee has scheduling or workload warnings. Do you want to assign this task anyway?"
        details={conflictPrompt?.reasons || []}
        confirmLabel="Confirm assignment"
        pending={createTask.isPending || updateTask.isPending}
        onCancel={() => setConflictPrompt(null)}
        onConfirm={() => {
          if (!conflictPrompt) return;
          if (conflictPrompt.kind === "create") {
            createTask.mutate({ ...conflictPrompt.payload, confirmConflicts: true });
          } else {
            updateTask.mutate({
              taskId: conflictPrompt.taskId,
              payload: { ...conflictPrompt.payload, confirmConflicts: true },
            });
          }
        }}
      />
    </div>
  );
}

function TaskDetail({
  task,
  allTasks,
  orgMembers,
  canManage,
  canUpdateStatus,
  onClose,
  onUpdate,
  onDelete,
  onComment,
  updating,
}) {
  const [commentBody, setCommentBody] = useState("");
  const [taskForm, setTaskForm] = useState({
    title: task.title || "",
    description: task.description || "",
    priority: task.priority || "medium",
    assignee: task.assignee?._id ? String(task.assignee._id) : task.assignee ? String(task.assignee) : "",
    startDate: task.startDate ? String(task.startDate).slice(0, 10) : "",
    dueDate: task.dueDate ? String(task.dueDate).slice(0, 10) : "",
    estimatedHours: task.estimatedHours != null ? String(task.estimatedHours) : "",
  });
  const [dependencyIds, setDependencyIds] = useState(
    (task.dependencies || []).map((d) => String(d._id || d))
  );

  useEffect(() => {
    setTaskForm({
      title: task.title || "",
      description: task.description || "",
      priority: task.priority || "medium",
      assignee: task.assignee?._id ? String(task.assignee._id) : task.assignee ? String(task.assignee) : "",
      startDate: task.startDate ? String(task.startDate).slice(0, 10) : "",
      dueDate: task.dueDate ? String(task.dueDate).slice(0, 10) : "",
      estimatedHours: task.estimatedHours != null ? String(task.estimatedHours) : "",
    });
    setDependencyIds((task.dependencies || []).map((d) => String(d._id || d)));
  }, [task]);

  const incompleteDeps = (task.dependencies || []).filter((d) => d && d.status !== "done");
  // Keep already-selected dependencies in the candidate list so adding a new one preserves existing ones.
  const depCandidates = allTasks.filter((t) => String(t._id) !== String(task._id));

  const submitTaskEdits = (e) => {
    e.preventDefault();
    onUpdate({
      title: taskForm.title,
      description: taskForm.description,
      priority: taskForm.priority,
      assignee: taskForm.assignee || null,
      startDate: taskForm.startDate || null,
      dueDate: taskForm.dueDate || null,
      estimatedHours: taskForm.estimatedHours === "" ? null : Number(taskForm.estimatedHours),
    });
  };

  const submitComment = (e) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    onComment(commentBody.trim());
    setCommentBody("");
  };

  return (
    <section aria-label="Task details" className="ws-card" style={{ marginTop: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>{task.title}</h3>
        <div style={{ display: "flex", gap: 8 }}>
          {canManage && (
            <button type="button" className="ws-btn ws-btn-danger ws-btn-sm" onClick={onDelete}>
              Delete task
            </button>
          )}
          <button type="button" className="ws-btn ws-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      <p style={{ marginTop: 0 }}>{task.description || "No description."}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <StatusBadge status={task.status} />
        <StatusBadge status={task.priority} />
        <span className="ws-muted">
          {task.assignee?.name ? `Assignee: ${task.assignee.name}` : "Unassigned"}
          {task.startDate ? ` · Start: ${String(task.startDate).slice(0, 10)}` : ""}
          {task.dueDate ? ` · Due: ${String(task.dueDate).slice(0, 10)}` : ""}
          {task.estimatedHours != null ? ` · Est: ${task.estimatedHours}h` : ""}
        </span>
      </div>

      {task.overdue && (
        <div className="ws-alert ws-alert-error">This task is overdue.</div>
      )}
      {incompleteDeps.length > 0 && (
        <div className="ws-alert ws-alert-warning">
          Blocked by incomplete dependencies:{" "}
          {incompleteDeps.map((d) => `${d.title} (${d.status})`).join(", ")}.
        </div>
      )}

      {canManage && (
        <div style={{ display: "grid", gap: 16, marginBottom: 18 }}>
          <form onSubmit={submitTaskEdits} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, alignItems: "end" }}>
            <label className="ws-field">
              Title
              <input aria-label="Edit task title" className="ws-input" required value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
            </label>
            <label className="ws-field">
              Description
              <input aria-label="Edit task description" className="ws-input" value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} />
            </label>
            <label className="ws-field">
              Priority
              <select aria-label="Edit task priority" className="ws-select" value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}>
                {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="ws-field">
              Assignee
              <select aria-label="Edit task assignee" className="ws-select" value={taskForm.assignee} onChange={(e) => setTaskForm({ ...taskForm, assignee: e.target.value })}>
                <option value="">Unassigned</option>
                {orgMembers.map((m) => (
                  <option key={m.user?._id || m.user} value={String(m.user?._id || m.user)}>
                    {m.user?.name || m.user}
                  </option>
                ))}
              </select>
            </label>
            <label className="ws-field">
              Start date
              <input aria-label="Edit task start date" type="date" className="ws-input" value={taskForm.startDate} onChange={(e) => setTaskForm({ ...taskForm, startDate: e.target.value })} />
            </label>
            <label className="ws-field">
              Due date
              <input aria-label="Edit task due date" type="date" className="ws-input" value={taskForm.dueDate} onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })} />
            </label>
            <label className="ws-field">
              Est. hours
              <input aria-label="Edit task estimated hours" type="number" min="0" step="0.5" className="ws-input" value={taskForm.estimatedHours} onChange={(e) => setTaskForm({ ...taskForm, estimatedHours: e.target.value })} />
            </label>
            <button type="submit" className="ws-btn ws-btn-primary" disabled={updating}>
              {updating ? "Saving…" : "Save task details"}
            </button>
          </form>

          <div>
            <label className="ws-field" style={{ maxWidth: 420 }}>
              Dependencies (same project only)
              <select
                multiple
                aria-label="Task dependencies"
                className="ws-select"
                value={dependencyIds}
                onChange={(e) =>
                  setDependencyIds(Array.from(e.target.selectedOptions).map((o) => o.value))
                }
                style={{ minHeight: 84 }}
              >
                {depCandidates.map((t) => (
                  <option key={t._id} value={String(t._id)}>
                    {t.title} ({t.status})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="ws-btn ws-btn-sm"
              disabled={updating}
              onClick={() => onUpdate({ dependencies: dependencyIds })}
              style={{ marginTop: 8 }}
            >
              Save dependencies
            </button>
          </div>
        </div>
      )}

      <div className="ws-grid-2">
        <div>
          <h4>Status history</h4>
          {(task.statusHistory || []).length === 0 ? (
            <p className="ws-muted">No recorded transitions.</p>
          ) : (
            <ul style={{ paddingLeft: 18, fontSize: "0.86rem" }}>
              {(task.statusHistory || []).map((h, i) => (
                <li key={i}>
                  {h.from || "created"} → <strong>{h.to}</strong> · {h.at ? String(h.at).slice(0, 10) : ""}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h4>Comments ({(task.comments || []).length})</h4>
          {(task.comments || []).length === 0 ? (
            <p className="ws-muted">No comments yet.</p>
          ) : (
            <ul style={{ paddingLeft: 18, fontSize: "0.86rem" }}>
              {(task.comments || []).map((c) => (
                <li key={c._id}>
                  <strong>{c.author?.name || "User"}:</strong> {c.body}
                </li>
              ))}
            </ul>
          )}
          {(canManage || canUpdateStatus) && (
            <form onSubmit={submitComment} style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <input
                aria-label="Comment"
                className="ws-input"
                placeholder="Add a comment…"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
              />
              <button type="submit" className="ws-btn ws-btn-primary" disabled={!commentBody.trim()}>
                Comment
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
