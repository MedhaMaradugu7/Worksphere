import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { workforceApi, workforceQueryKeys } from "../features/workforce/api/workforceApi";
import {
  canAdministerWorkforce,
  deriveAvailabilityLabel,
  EMPLOYMENT_STATUSES,
  employmentStatusLabel,
  employmentTypeLabel,
  formatLeaveDates,
} from "../features/workforce/permissions";
import { useAuth } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

function displayPerson(value) {
  if (!value) return "—";
  if (typeof value === "object") return value.fullName || value.name || value.employeeId || "—";
  return String(value);
}

export default function EmployeeDetailsPage() {
  const { id } = useParams();
  const { activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;
  const canAdmin = canAdministerWorkforce(orgRole);
  const queryClient = useQueryClient();
  const toast = useToast();

  const [status, setStatus] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [managerId, setManagerId] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const employeeQuery = useQuery({
    queryKey: workforceQueryKeys.employee(orgId, id),
    queryFn: () => workforceApi.getEmployee(id),
    enabled: Boolean(orgId && id),
  });
  const departmentsQuery = useQuery({
    queryKey: workforceQueryKeys.departments(orgId),
    queryFn: () => workforceApi.listDepartments(),
    enabled: Boolean(orgId && canAdmin),
  });
  const employeesQuery = useQuery({
    queryKey: workforceQueryKeys.employees(orgId, { limit: 100 }),
    queryFn: () => workforceApi.listEmployees({ limit: 100 }),
    enabled: Boolean(orgId && canAdmin),
  });
  const reportsQuery = useQuery({
    queryKey: ["workforce-direct-reports", orgId, id],
    queryFn: () => workforceApi.getDirectReports(id),
    enabled: Boolean(orgId && id),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["workforce-employee", orgId, id] });
    queryClient.invalidateQueries({ queryKey: ["workforce-employees", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-departments", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-department", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-direct-reports", orgId, id] });
    queryClient.invalidateQueries({ queryKey: ["workforce-stats", orgId] });
  };

  const statusMutation = useMutation({
    mutationFn: (employmentStatus) => workforceApi.updateEmploymentStatus(id, employmentStatus),
    onSuccess: () => {
      setActionError("");
      setNotice("Employment status updated.");
      toast.success("Employment status updated.");
      invalidate();
    },
    onError: (error) => {
      setActionError(error.message);
      toast.error(error.message);
    },
  });
  const transferMutation = useMutation({
    mutationFn: () => workforceApi.transferEmployee(id, departmentId || null),
    onSuccess: () => {
      setActionError("");
      setNotice("Department transfer saved.");
      toast.success("Department transfer saved.");
      invalidate();
    },
    onError: (error) => {
      setActionError(error.message);
      toast.error(error.message);
    },
  });
  const managerMutation = useMutation({
    mutationFn: () => workforceApi.assignReportingManager(id, managerId || null),
    onSuccess: () => {
      setActionError("");
      setNotice("Reporting manager updated.");
      toast.success("Reporting manager updated.");
      invalidate();
    },
    onError: (error) => {
      setActionError(error.message);
      toast.error(error.message);
    },
  });

  const employee = employeeQuery.data?.data;
  const departments = departmentsQuery.data?.data ?? [];
  const employees = employeesQuery.data?.data ?? [];
  const reports = reportsQuery.data?.data ?? [];

  if (employeeQuery.isLoading) return <LoadingSkeleton rows={6} />;
  if (employeeQuery.error) {
    return <ErrorState message={employeeQuery.error.message} onRetry={() => employeeQuery.refetch()} />;
  }
  if (!employee) {
    return (
      <EmptyState
        title="Employee not found"
        description="This profile does not exist in the active organization."
        action={<Link to="/employees" className="ws-btn ws-btn-primary">Back to employees</Link>}
      />
    );
  }

  const availStatus = deriveAvailabilityLabel(employee);
  const upcomingLeaves = employee.upcomingLeave || [];

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div>
        <Link to="/employees" className="ws-btn ws-btn-sm">← Back to employees</Link>
      </div>

      <div className="ws-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{employee.fullName}</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            <code>{employee.employeeId}</code> · {employee.designation || "No designation"} · {employee.department?.name || "Unassigned"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="ws-muted" style={{ fontSize: "0.8rem" }}>Employment:</span>
          <StatusBadge status={employmentStatusLabel(employee.employmentStatus)} />
          <span className="ws-muted" style={{ fontSize: "0.8rem", marginLeft: 4 }}>Availability:</span>
          <StatusBadge status={availStatus} />
        </div>
      </div>

      {notice && <div className="ws-alert ws-alert-success" role="status">{notice}</div>}
      {actionError && <div className="ws-alert ws-alert-error" role="alert">{actionError}</div>}

      <section className="ws-card" aria-labelledby="availability-heading">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
          <h2 id="availability-heading" style={{ margin: 0 }}>Current Availability &amp; Leave Schedule</h2>
          <StatusBadge status={availStatus} />
        </div>
        <p className="ws-muted" style={{ marginTop: 0 }}>
          {availStatus === "Available"
            ? "Available today. Approved future leaves do not affect today's availability or permanently change employment status."
            : availStatus === "On Leave"
            ? employee.currentLeave
              ? `Currently on approved ${employee.currentLeave.leaveType} leave (${formatLeaveDates(employee.currentLeave)}). Employment status remains ${employmentStatusLabel(employee.employmentStatus)}.`
              : "Employment status is manually set to On leave."
            : "Employee is marked Inactive and is unavailable for task assignment."}
        </p>

        {employee.canViewLeaveDetails ? (
          <div style={{ display: "grid", gap: 12 }}>
            {employee.currentLeave && (
              <div className="ws-alert ws-alert-warning" style={{ marginBottom: 0 }}>
                <strong>Active approved leave:</strong> {formatLeaveDates(employee.currentLeave)} ({employee.currentLeave.leaveType} · {employee.currentLeave.totalDays} business day{employee.currentLeave.totalDays === 1 ? "" : "s"})
              </div>
            )}
            <div>
              <h3 style={{ marginBottom: 6 }}>Upcoming approved leave</h3>
              {upcomingLeaves.length === 0 ? (
                <p className="ws-muted" style={{ margin: 0 }}>No upcoming approved leave scheduled.</p>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {upcomingLeaves.map((leave) => (
                    <div
                      key={leave._id}
                      style={{
                        border: "1px solid var(--ws-border)",
                        borderRadius: "var(--ws-radius-sm)",
                        padding: "8px 12px",
                        background: "#F8FAFC",
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{formatLeaveDates(leave)}</div>
                      <div className="ws-muted" style={{ fontSize: "0.78rem" }}>
                        {leave.leaveType} · {leave.totalDays} business day{leave.totalDays === 1 ? "" : "s"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="ws-muted" style={{ margin: 0, fontSize: "0.85rem" }}>
            Detailed leave dates are visible only to the employee, their reporting manager, and organization administrators.
          </p>
        )}
      </section>

      <div className="ws-grid-2">
        <section className="ws-card" aria-labelledby="personal-heading">
          <h2 id="personal-heading">Personal information</h2>
          <dl style={{ display: "grid", gap: 10, margin: 0 }}>
            <div><dt className="ws-muted">Employee ID</dt><dd style={{ margin: 0, fontWeight: 600 }}>{employee.employeeId}</dd></div>
            <div><dt className="ws-muted">Email</dt><dd style={{ margin: 0 }}>{employee.email || employee.user?.email || "—"}</dd></div>
            {employee.phoneNumber !== undefined && (
              <div><dt className="ws-muted">Phone</dt><dd style={{ margin: 0 }}>{employee.phoneNumber || "—"}</dd></div>
            )}
            <div>
              <dt className="ws-muted" style={{ marginBottom: 4 }}>Skills</dt>
              <dd style={{ margin: 0, display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(employee.skills || []).length > 0
                  ? employee.skills.map((skill) => <span key={skill} className="ws-badge ws-badge-neutral">{skill}</span>)
                  : "—"}
              </dd>
            </div>
            {employee.profileInfo !== undefined && (
              <div><dt className="ws-muted">Profile information</dt><dd style={{ margin: 0 }}>{employee.profileInfo || "—"}</dd></div>
            )}
          </dl>
        </section>

        <section className="ws-card" aria-labelledby="employment-heading">
          <h2 id="employment-heading">Employment information</h2>
          <dl style={{ display: "grid", gap: 10, margin: 0 }}>
            <div><dt className="ws-muted">Designation</dt><dd style={{ margin: 0, fontWeight: 600 }}>{employee.designation || "—"}</dd></div>
            <div><dt className="ws-muted">Employment type</dt><dd style={{ margin: 0 }}>{employmentTypeLabel(employee.employmentType)}</dd></div>
            <div>
              <dt className="ws-muted">Employment status</dt>
              <dd style={{ margin: "2px 0 0" }}><StatusBadge status={employmentStatusLabel(employee.employmentStatus)} /></dd>
            </div>
            <div><dt className="ws-muted">Joining date</dt><dd style={{ margin: 0 }}>{employee.joiningDate ? String(employee.joiningDate).slice(0, 10) : "—"}</dd></div>
            <div>
              <dt className="ws-muted">Department</dt>
              <dd style={{ margin: 0 }}>
                {employee.department?._id ? (
                  <Link to={`/departments/${employee.department._id}`}>{employee.department.name}</Link>
                ) : (
                  "Unassigned"
                )}
              </dd>
            </div>
            <div>
              <dt className="ws-muted">Reporting manager</dt>
              <dd style={{ margin: 0 }}>
                {employee.reportingManagerId?._id ? (
                  <Link to={`/employees/${employee.reportingManagerId._id}`}>{displayPerson(employee.reportingManagerId)}</Link>
                ) : (
                  displayPerson(employee.reportingManagerId)
                )}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {canAdmin && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
          <section className="ws-card" aria-labelledby="status-heading">
            <h2 id="status-heading">Manage employment status</h2>
            <form onSubmit={(e) => { e.preventDefault(); statusMutation.mutate(status || employee.employmentStatus); }} style={{ display: "grid", gap: 10 }}>
              <label className="ws-field">
                Employment status
                <select
                  aria-label="Employment status"
                  className="ws-select"
                  value={status || employee.employmentStatus}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {EMPLOYMENT_STATUSES.map((value) => (
                    <option key={value} value={value}>{employmentStatusLabel(value)}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="ws-btn ws-btn-primary" disabled={statusMutation.isPending}>
                {statusMutation.isPending ? "Saving…" : "Save status"}
              </button>
            </form>
          </section>

          <section className="ws-card" aria-labelledby="transfer-heading">
            <h2 id="transfer-heading">Transfer department</h2>
            <form onSubmit={(e) => { e.preventDefault(); transferMutation.mutate(); }} style={{ display: "grid", gap: 10 }}>
              <label className="ws-field">
                Department
                <select
                  aria-label="Transfer department"
                  className="ws-select"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {departments.map((department) => (
                    <option key={department._id} value={department._id}>{department.name}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="ws-btn ws-btn-primary" disabled={transferMutation.isPending}>
                {transferMutation.isPending ? "Saving…" : "Transfer employee"}
              </button>
            </form>
          </section>

          <section className="ws-card" aria-labelledby="manager-heading">
            <h2 id="manager-heading">Reporting manager</h2>
            <form onSubmit={(e) => { e.preventDefault(); managerMutation.mutate(); }} style={{ display: "grid", gap: 10 }}>
              <label className="ws-field">
                Reporting manager
                <select
                  aria-label="Reporting manager"
                  className="ws-select"
                  value={managerId}
                  onChange={(e) => setManagerId(e.target.value)}
                >
                  <option value="">No reporting manager</option>
                  {employees.filter((candidate) => candidate._id !== employee._id).map((candidate) => (
                    <option key={candidate._id} value={candidate._id}>
                      {candidate.fullName} ({candidate.employeeId})
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="ws-btn ws-btn-primary" disabled={managerMutation.isPending}>
                {managerMutation.isPending ? "Assigning…" : "Assign manager"}
              </button>
            </form>
          </section>
        </div>
      )}

      <section className="ws-card" aria-labelledby="reports-heading">
        <h2 id="reports-heading">Direct reports ({reports.length})</h2>
        {reportsQuery.isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : reportsQuery.error ? (
          <p className="ws-muted">Direct reports are unavailable for this profile.</p>
        ) : reports.length === 0 ? (
          <p className="ws-muted" style={{ margin: 0 }}>No direct reports assigned.</p>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Employee ID</th>
                  <th>Designation</th>
                  <th>Employment Status</th>
                  <th>Availability</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report._id}>
                    <td><Link to={`/employees/${report._id}`} style={{ fontWeight: 600 }}>{report.fullName}</Link></td>
                    <td><code>{report.employeeId}</code></td>
                    <td>{report.designation || "—"}</td>
                    <td><StatusBadge status={employmentStatusLabel(report.employmentStatus)} /></td>
                    <td><StatusBadge status={deriveAvailabilityLabel(report)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
