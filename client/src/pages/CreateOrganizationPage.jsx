import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { organizationsApi } from "../features/organizations/api/organizationsApi";
import { useAuth } from "../features/auth/store/AuthContext";

export default function CreateOrganizationPage() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const createMutation = useMutation({
    mutationFn: (payload) => organizationsApi.create(payload),
    onSuccess: async () => {
      await refresh();
      navigate("/dashboard", { replace: true });
    },
    onError: (err) => setError(err.message || "Failed to create organization"),
  });

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    createMutation.mutate({ name: name.trim() });
  };

  return (
    <main className="ws-auth-page">
      <section className="ws-auth-card">
        <h1 style={{ fontSize: "1.45rem" }}>Create organization</h1>
        <p className="ws-muted">You will become the administrator of this organization.</p>
        <form onSubmit={onSubmit} style={{ display: "grid", gap: 14 }}>
          <label className="ws-field">
            Organization name
            <input
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Inc."
              className="ws-input"
            />
          </label>
          {error && <div className="ws-alert ws-alert-error" role="alert">{error}</div>}
          <button type="submit" className="ws-btn ws-btn-primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Creating…" : "Create organization"}
          </button>
        </form>
        <p className="ws-muted" style={{ marginTop: 16, marginBottom: 0 }}>
          <Link to="/onboarding">Back to onboarding</Link>
        </p>
      </section>
    </main>
  );
}
