import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { coordinationApi, coordinationQueryKeys } from "../features/workforce/api/coordinationApi";
import { workforceApi, workforceQueryKeys } from "../features/workforce/api/workforceApi";
import { projectsApi, projectQueryKeys } from "../features/projects/api/projectsApi";
import { useAuth } from "../features/auth/store/AuthContext";
import { StatusBadge, EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function WorkforceCoordinationPage() {
  const { activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;
  const canCoordinate = orgRole === "admin" || orgRole === "manager";

  const [tab, setTab] = useState("availability");
  const [availParams, setAvailParams] = useState({ from: todayIso(), to: todayIso(), departmentId: "" });
  const [workloadParams, setWorkloadParams] = useState({ from: "", to: "", departmentId: "" });
  const [recParams, setRecParams] = useState({ projectId: "", departmentId: "", skill: "", from: todayIso(), to: todayIso() });

  const departmentsQuery = useQuery({
    queryKey: workforceQueryKeys.departments(orgId),
    queryFn: () => workforceApi.listDepartments(),
    enabled: Boolean(orgId),
  });

  const projectsQuery = useQuery({
    queryKey: projectQueryKeys.projects(orgId),
    queryFn: () => projectsApi.list(),
    enabled: Boolean(orgId && canCoordinate),
  });

  const availabilityQuery = useQuery({
    queryKey: coordinationQueryKeys.availability(orgId, availParams),
    queryFn: () => coordinationApi.getAvailability(availParams),
    enabled: Boolean(orgId),
  });

  const workloadQuery = useQuery({
    queryKey: coordinationQueryKeys.workload(orgId, workloadParams),
    queryFn: () => coordinationApi.getWorkload(workloadParams),
    enabled: Boolean(orgId && canCoordinate && tab === "workload"),
  });

  const recommendationsQuery = useQuery({
    queryKey: coordinationQueryKeys.recommendations(orgId, recParams),
    queryFn: () => coordinationApi.getRecommendations(recParams),
    enabled: Boolean(orgId && canCoordinate && tab === "recommendations"),
  });

  const departments = departmentsQuery.data?.data ?? [];
  const projects = projectsQuery.data?.data ?? [];
  const availability = availabilityQuery.data?.data?.employees ?? [];
  const workload = workloadQuery.data?.data?.employees ?? [];
  const recommendations = recommendationsQuery.data?.data?.recommendations ?? [];

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <h1>Workforce Coordination</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Check date-aware team availability, monitor workload balance, and find optimal task assignees.
          </p>
        </div>
      </div>

      <div className="ws-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "availability"} className={`ws-tab ${tab === "availability" ? "is-active" : ""}`} onClick={() => setTab("availability")}>
          Availability
        </button>
        {canCoordinate && (
          <>
            <button type="button" role="tab" aria-selected={tab === "workload"} className={`ws-tab ${tab === "workload" ? "is-active" : ""}`} onClick={() => setTab("workload")}>
              Team Workload
            </button>
            <button type="button" role="tab" aria-selected={tab === "recommendations"} className={`ws-tab ${tab === "recommendations" ? "is-active" : ""}`} onClick={() => setTab("recommendations")}>
              Assignee Recommendations
            </button>
          </>
        )}
      </div>

      {tab === "availability" && (
        <section>
          <div className="ws-card" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <label className="ws-field" style={{ maxWidth: 180 }}>
                From
                <input type="date" className="ws-input" value={availParams.from} onChange={(e) => setAvailParams((p) => ({ ...p, from: e.target.value }))} />
              </label>
              <label className="ws-field" style={{ maxWidth: 180 }}>
                To
                <input type="date" className="ws-input" value={availParams.to} onChange={(e) => setAvailParams((p) => ({ ...p, to: e.target.value }))} />
              </label>
              <label className="ws-field" style={{ minWidth: 200 }}>
                Department
                <select className="ws-select" value={availParams.departmentId} onChange={(e) => setAvailParams((p) => ({ ...p, departmentId: e.target.value }))}>
                  <option value="">All departments</option>
                  {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </label>
            </div>
          </div>

          {availabilityQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : availabilityQuery.error ? (
            <ErrorState message={availabilityQuery.error.message} onRetry={availabilityQuery.refetch} />
          ) : availability.length === 0 ? (
            <EmptyState title="No employee profiles found" description="Create employee profiles in the directory to track availability." />
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Availability</th>
                    <th>Notes</th>
                    <th>Open Tasks (window)</th>
                  </tr>
                </thead>
                <tbody>
                  {availability.map((row) => (
                    <tr key={row.employeeId}>
                      <td>
                        <strong>{row.fullName}</strong>
                        <div className="ws-muted" style={{ fontSize: "0.78rem" }}>{row.employeeId} {row.designation ? `· ${row.designation}` : ""}</div>
                      </td>
                      <td>{row.department?.name || "Unassigned"}</td>
                      <td>
                        <StatusBadge status={row.available ? "available" : "on-leave"} />
                      </td>
                      <td>{row.reasons?.length ? row.reasons.join("; ") : "Available"}</td>
                      <td>{row.workload?.openTaskCount ?? 0} ({row.workload?.estimatedHours ?? 0}h)</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "workload" && canCoordinate && (
        <section>
          <div className="ws-card" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <label className="ws-field" style={{ maxWidth: 180 }}>
                From (optional)
                <input type="date" className="ws-input" value={workloadParams.from} onChange={(e) => setWorkloadParams((p) => ({ ...p, from: e.target.value }))} />
              </label>
              <label className="ws-field" style={{ maxWidth: 180 }}>
                To (optional)
                <input type="date" className="ws-input" value={workloadParams.to} onChange={(e) => setWorkloadParams((p) => ({ ...p, to: e.target.value }))} />
              </label>
              <label className="ws-field" style={{ minWidth: 200 }}>
                Department
                <select className="ws-select" value={workloadParams.departmentId} onChange={(e) => setWorkloadParams((p) => ({ ...p, departmentId: e.target.value }))}>
                  <option value="">All departments</option>
                  {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </label>
            </div>
          </div>

          {workloadQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : workloadQuery.error ? (
            <ErrorState message={workloadQuery.error.message} onRetry={workloadQuery.refetch} />
          ) : workload.length === 0 ? (
            <EmptyState title="No workload records" description="No employee profiles match the selected filters." />
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Open Tasks</th>
                    <th>Estimated Hours</th>
                    <th>Overdue</th>
                    <th>Capacity Status</th>
                  </tr>
                </thead>
                <tbody>
                  {workload.map((row) => (
                    <tr key={row.employeeId}>
                      <td>
                        <strong>{row.fullName}</strong>
                        <div className="ws-muted" style={{ fontSize: "0.78rem" }}>{row.businessId}</div>
                      </td>
                      <td>{row.department?.name || "Unassigned"}</td>
                      <td>{row.openTaskCount}</td>
                      <td>{row.estimatedHours}h</td>
                      <td>{row.overdueCount}</td>
                      <td>
                        {row.potentialConflict ? (
                          <span className="ws-badge ws-badge-warning">{row.conflictReason}</span>
                        ) : (
                          <span className="ws-badge ws-badge-success">Balanced</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "recommendations" && canCoordinate && (
        <section>
          <div className="ws-card" style={{ marginBottom: 16 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
              <label className="ws-field">
                Project (optional)
                <select className="ws-select" value={recParams.projectId} onChange={(e) => setRecParams((p) => ({ ...p, projectId: e.target.value }))}>
                  <option value="">Any project</option>
                  {projects.map((proj) => <option key={proj._id} value={proj._id}>{proj.name}</option>)}
                </select>
              </label>
              <label className="ws-field">
                Department (optional)
                <select className="ws-select" value={recParams.departmentId} onChange={(e) => setRecParams((p) => ({ ...p, departmentId: e.target.value }))}>
                  <option value="">All departments</option>
                  {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </label>
              <label className="ws-field">
                Required skill (optional)
                <input className="ws-input" placeholder="e.g. React, Node" value={recParams.skill} onChange={(e) => setRecParams((p) => ({ ...p, skill: e.target.value }))} />
              </label>
              <label className="ws-field">
                From
                <input type="date" className="ws-input" value={recParams.from} onChange={(e) => setRecParams((p) => ({ ...p, from: e.target.value }))} />
              </label>
              <label className="ws-field">
                To
                <input type="date" className="ws-input" value={recParams.to} onChange={(e) => setRecParams((p) => ({ ...p, to: e.target.value }))} />
              </label>
            </div>
          </div>

          {recommendationsQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : recommendationsQuery.error ? (
            <ErrorState message={recommendationsQuery.error.message} onRetry={recommendationsQuery.refetch} />
          ) : recommendations.length === 0 ? (
            <EmptyState title="No candidates found" description="Create active employee profiles to compute deterministic assignment recommendations." />
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th>Rank & Score</th>
                    <th>Employee</th>
                    <th>Availability</th>
                    <th>Workload</th>
                    <th>Skills</th>
                    <th>Deterministic Reasons</th>
                  </tr>
                </thead>
                <tbody>
                  {recommendations.map((rec, idx) => (
                    <tr key={rec.employeeId}>
                      <td>
                        <strong>#{idx + 1}</strong> ·{" "}
                        <span className={`ws-badge ${rec.eligible ? "ws-badge-teal" : "ws-badge-danger"}`}>
                          {rec.score} pts
                        </span>
                      </td>
                      <td>
                        <strong>{rec.fullName}</strong>
                        <div className="ws-muted" style={{ fontSize: "0.78rem" }}>
                          {rec.department?.name || "Unassigned"} {rec.isProjectMember ? "· Project member" : ""}
                        </div>
                      </td>
                      <td><StatusBadge status={rec.available ? "available" : rec.employmentStatus} /></td>
                      <td>{rec.workload.openTaskCount} tasks · {rec.workload.estimatedHours}h</td>
                      <td>{(rec.skills || []).join(", ") || "—"}</td>
                      <td style={{ fontSize: "0.82rem" }}>{(rec.reasons || []).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
