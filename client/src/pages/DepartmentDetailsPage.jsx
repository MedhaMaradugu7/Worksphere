import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { workforceApi, workforceQueryKeys } from "../features/workforce/api/workforceApi";
import {
  canManageDepartments,
  deriveAvailabilityLabel,
  employmentStatusLabel,
} from "../features/workforce/permissions";
import { useAuth } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

export default function DepartmentDetailsPage() {
  const { id } = useParams();
  const { activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;
  const canManage = canManageDepartments(orgRole);
  const queryClient = useQueryClient();
  const toast = useToast();

  const [headId, setHeadId] = useState("");
  const [transferEmployeeId, setTransferEmployeeId] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const departmentQuery = useQuery({
    queryKey: workforceQueryKeys.department(orgId, id),
    queryFn: () => workforceApi.getDepartment(id),
    enabled: Boolean(orgId && id),
  });
  const membersQuery = useQuery({
    queryKey: ["workforce-department-members", orgId, id],
    queryFn: () => workforceApi.listDepartmentMembers(id),
    enabled: Boolean(orgId && id),
  });
  const employeesQuery = useQuery({
    queryKey: workforceQueryKeys.employees(orgId, { limit: 100 }),
    queryFn: () => workforceApi.listEmployees({ limit: 100 }),
    enabled: Boolean(orgId && canManage),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["workforce-department", orgId, id] });
    queryClient.invalidateQueries({ queryKey: ["workforce-departments", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-department-members", orgId, id] });
    queryClient.invalidateQueries({ queryKey: ["workforce-employees", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-stats", orgId] });
  };

  const headMutation = useMutation({
    mutationFn: () => workforceApi.assignDepartmentHead(id, headId || null),
    onSuccess: () => {
      setActionError("");
      setNotice("Department head updated.");
      toast.success("Department head updated.");
      invalidate();
    },
    onError: (error) => {
      setActionError(error.message);
      toast.error(error.message);
    },
  });

  const transferMutation = useMutation({
    mutationFn: () => workforceApi.transferEmployee(transferEmployeeId, id),
    onSuccess: () => {
      setActionError("");
      setTransferEmployeeId("");
      setNotice("Employee assigned to this department.");
      toast.success("Employee assigned to department.");
      invalidate();
    },
    onError: (error) => {
      setActionError(error.message);
      toast.error(error.message);
    },
  });

  const department = departmentQuery.data?.data;
  const members = membersQuery.data?.data ?? [];
  const employees = employeesQuery.data?.data ?? [];

  if (departmentQuery.isLoading) return <LoadingSkeleton rows={5} />;
  if (departmentQuery.error) {
    return <ErrorState message={departmentQuery.error.message} onRetry={() => departmentQuery.refetch()} />;
  }
  if (!department) {
    return (
      <EmptyState
        title="Department not found"
        description="This department does not exist in the active organization."
        action={<Link to="/departments" className="ws-btn ws-btn-primary">Back to departments</Link>}
      />
    );
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div>
        <Link to="/departments" className="ws-btn ws-btn-sm">← Back to departments</Link>
      </div>

      <div className="ws-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{department.name}</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            {department.description || "No description yet."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="ws-badge ws-badge-info">
            Head: {department.departmentHead?.fullName || "Unassigned"}
          </span>
          <span className="ws-badge ws-badge-teal">
            {department.employeeCount} employee{department.employeeCount === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {notice && <div className="ws-alert ws-alert-success" role="status">{notice}</div>}
      {actionError && <div className="ws-alert ws-alert-error" role="alert">{actionError}</div>}

      {canManage && (
        <div className="ws-grid-2">
          <section className="ws-card" aria-labelledby="assign-head-heading">
            <h2 id="assign-head-heading">Assign department head</h2>
            <p className="ws-muted" style={{ marginTop: 0, fontSize: "0.85rem" }}>
              Selected employee must be active and belong to this department. Department leadership does not elevate authorization role.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); headMutation.mutate(); }} style={{ display: "grid", gap: 10 }}>
              <label className="ws-field">
                Department head
                <select
                  aria-label="Department head"
                  className="ws-select"
                  value={headId}
                  onChange={(e) => setHeadId(e.target.value)}
                >
                  <option value="">No department head</option>
                  {employees.map((employee) => (
                    <option key={employee._id} value={employee._id}>
                      {employee.fullName} ({employee.employeeId}) — {employee.department?.name || "Unassigned"}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <button type="submit" className="ws-btn ws-btn-primary" disabled={headMutation.isPending}>
                  {headMutation.isPending ? "Saving…" : "Assign head"}
                </button>
              </div>
            </form>
          </section>

          <section className="ws-card" aria-labelledby="assign-employee-heading">
            <h2 id="assign-employee-heading">Assign or transfer employee</h2>
            <p className="ws-muted" style={{ marginTop: 0, fontSize: "0.85rem" }}>
              Move an organization employee profile into {department.name}.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); transferMutation.mutate(); }} style={{ display: "grid", gap: 10 }}>
              <label className="ws-field">
                Employee
                <select
                  aria-label="Employee to assign"
                  className="ws-select"
                  value={transferEmployeeId}
                  onChange={(e) => setTransferEmployeeId(e.target.value)}
                  required
                >
                  <option value="">Select employee</option>
                  {employees.map((employee) => (
                    <option key={employee._id} value={employee._id}>
                      {employee.fullName} ({employee.employeeId})
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <button
                  type="submit"
                  className="ws-btn ws-btn-primary"
                  disabled={transferMutation.isPending || !transferEmployeeId}
                >
                  {transferMutation.isPending ? "Assigning…" : "Assign to department"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <section className="ws-card" aria-labelledby="members-heading">
        <h2 id="members-heading">Department members ({members.length})</h2>
        {membersQuery.isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : membersQuery.error ? (
          <ErrorState message={membersQuery.error.message} onRetry={() => membersQuery.refetch()} />
        ) : members.length === 0 ? (
          <EmptyState title="No members in this department" description="Assign or transfer employees above." />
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
                {members.map((member) => (
                  <tr key={member._id}>
                    <td>
                      <Link to={`/employees/${member._id}`} style={{ fontWeight: 600 }}>
                        {member.fullName}
                      </Link>
                    </td>
                    <td><code>{member.employeeId}</code></td>
                    <td>{member.designation || "—"}</td>
                    <td><StatusBadge status={employmentStatusLabel(member.employmentStatus)} /></td>
                    <td><StatusBadge status={deriveAvailabilityLabel(member)} /></td>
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
