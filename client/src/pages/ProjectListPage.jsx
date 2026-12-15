import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { projectsApi } from "../features/projects/api/projectsApi";

export default function ProjectListPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ["projects"],
    queryFn: projectsApi.list,
  });

  const createMutation = useMutation({
    mutationFn: (payload) => projectsApi.create(payload),
    onSuccess: () => {
      setName("");
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err) => setError(err.message || "Failed to create project"),
  });

  const projects = data?.data ?? [];

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    createMutation.mutate({ name });
  };

  return (
    <div>
      <h1>Projects</h1>
      <form onSubmit={onSubmit} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <input
          placeholder="New project name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          style={{ padding: 8, minWidth: 260 }}
        />
        <button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? "Creating…" : "Create project"}
        </button>
      </form>
      {error && <p style={{ color: "red" }}>{error}</p>}
      {isLoading && <p>Loading projects…</p>}
      {loadError && <p style={{ color: "red" }}>{loadError.message}</p>}
      {!isLoading && projects.length === 0 && <p>No projects yet.</p>}
      <ul>
        {projects.map((p) => (
          <li key={p._id}>
            <Link to={`/projects/${p._id}`}>{p.name}</Link> — {p.status}
            {p.owner?.name ? ` · owner ${p.owner.name}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
