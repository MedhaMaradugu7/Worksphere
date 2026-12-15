import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { projectsApi } from "../features/projects/api/projectsApi";
import { useAuth } from "../features/auth/store/AuthContext";

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, error } = useQuery({
    queryKey: ["projects"],
    queryFn: projectsApi.list,
  });

  const projects = data?.data ?? [];

  return (
    <div>
      <h1>Dashboard</h1>
      <p>Welcome, {user?.name}</p>
      <h2>Your projects ({projects.length})</h2>
      {isLoading && <p>Loading projects…</p>}
      {error && <p style={{ color: "red" }}>{error.message}</p>}
      {!isLoading && projects.length === 0 && <p>No projects yet.</p>}
      <ul>
        {projects.map((p) => (
          <li key={p._id}>
            <Link to={`/projects/${p._id}`}>{p.name}</Link> — {p.status}
          </li>
        ))}
      </ul>
    </div>
  );
}
