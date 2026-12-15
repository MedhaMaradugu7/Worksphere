import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { projectsApi } from "../features/projects/api/projectsApi";
import { tasksApi } from "../features/tasks/api/tasksApi";

export default function ProjectDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");

  const { data: projectRes, isLoading, error: loadError } = useQuery({
    queryKey: ["project", id],
    queryFn: () => projectsApi.get(id),
  });

  const { data: tasksRes } = useQuery({
    queryKey: ["tasks", id],
    queryFn: () => tasksApi.listByProject(id),
  });

  const createTask = useMutation({
    mutationFn: (payload) => tasksApi.create(id, payload),
    onSuccess: () => {
      setTitle("");
      queryClient.invalidateQueries({ queryKey: ["tasks", id] });
    },
    onError: (err) => setError(err.message || "Failed to create task"),
  });

  const project = projectRes?.data;
  const tasks = tasksRes?.data ?? [];

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    createTask.mutate({ title });
  };

  if (isLoading) return <p>Loading project…</p>;
  if (loadError) return <p style={{ color: "red" }}>{loadError.message}</p>;
  if (!project) return <p>Project not found.</p>;

  return (
    <div>
      <h1>{project.name}</h1>
      <p>{project.description || "No description."}</p>
      <p>
        Status: {project.status}
        {project.owner?.name ? ` · Owner: ${project.owner.name}` : ""}
      </p>

      <h2>Tasks ({tasks.length})</h2>
      <form onSubmit={onSubmit} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          placeholder="New task title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          style={{ padding: 8, minWidth: 260 }}
        />
        <button type="submit" disabled={createTask.isPending}>
          {createTask.isPending ? "Creating…" : "Add task"}
        </button>
      </form>
      {error && <p style={{ color: "red" }}>{error}</p>}

      {tasks.length === 0 ? (
        <p>No tasks yet.</p>
      ) : (
        <ul>
          {tasks.map((t) => (
            <li key={t._id}>
              {t.title} — {t.status} · {t.priority}
              {t.assignee?.name ? ` · ${t.assignee.name}` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
