import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { workforceApi, workforceQueryKeys } from "../features/workforce/api/workforceApi";
import {
  canAdministerWorkforce,
  deriveAvailabilityLabel,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_TYPES,
  employmentStatusLabel,
  employmentTypeLabel,
  formatLeaveDates,
} from "../features/workforce/permissions";
import { useAuth } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

const emptyForm = {
  userId: "",
  employeeId: "",
  fullName: "",
  email: "",
  designation: "",
  departmentId: "",
  reportingManagerId: "",
  employmentType: "full-time",
  employmentStatus: "active",
  joiningDate: "",
  phoneNumber: "",
  skills: "",
  profileInfo: "",
};

function recordList(employee) {
  if (!employee) return "—";
  if (typeof employee === "object") return employee.fullName || employee.employeeId || employee.name || "Employee";
  return String(employee);
}

export default function EmployeeDirectoryPage() {
  const { activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;
  const canAdmin = canAdministerWorkforce(orgRole);
  const queryClient = useQueryClient();
  const toast = useToast();
  const formRef = useRef(null);

  const [search, setSearch] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [skill, setSkill] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");

  const params = useMemo(
    () => ({ search, departmentId, employmentStatus, employmentType, skill, page, limit: 20 }),
    [search, departmentId, employmentStatus, employmentType, skill, page]
  );

  const employeesQuery = useQuery({
    queryKey: workforceQueryKeys.employees(orgId, params),
    queryFn: () => workforceApi.listEmployees(params),
    enabled: Boolean(orgId),
  });

  const departmentsQuery = useQuery({
    queryKey: workforceQueryKeys.departments(orgId),
    queryFn: () => workforceApi.listDepartments(),
    enabled: Boolean(orgId),
  });

  const candidatesQuery = useQuery({
    queryKey: ["workforce-candidates", orgId],
    queryFn: workforceApi.listProfileCandidates,
    enabled: Boolean(orgId && canAdmin),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["workforce-employees", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-stats", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-candidates", orgId] });
  };

  const createMutation = useMutation({
    mutationFn: (payload) => workforceApi.createEmployee(payload),
    onSuccess: () => {
      setForm(emptyForm);
      setNotice("Employee profile created.");
      toast.success("Employee profile created.");
      invalidate();
    },
    onError: (error) => {
      const msg = error.message || "Could not create employee profile.";
      setFormError(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }) => workforceApi.updateEmployee(id, payload),
    onSuccess: () => {
      setEditingId(null);
      setForm(emptyForm);
      setNotice("Employee profile updated.");
      toast.success("Employee profile updated.");
      invalidate();
    },
    onError: (error) => {
      const msg = error.message || "Could not update employee profile.";
      setFormError(msg);
      toast.error(msg);
    },
  });

  const employees = employeesQuery.data?.data ?? [];
  const pagination = employeesQuery.data?.pagination ?? { page: 1, pages: 1, total: 0 };
  const departments = departmentsQuery.data?.data ?? [];
  const candidates = candidatesQuery.data?.data ?? [];

  const clearFilters = () => {
    setSearch("");
    setDepartmentId("");
    setEmploymentStatus("");
    setEmploymentType("");
    setSkill("");
    setPage(1);
  };

  const onSubmit = (event) => {
    event.preventDefault();
    setNotice("");
    setFormError("");

    if (editingId) {
      updateMutation.mutate({
        id: editingId,
        payload: {
          fullName: form.fullName,
          email: form.email || null,
          designation: form.designation,
          employmentType: form.employmentType,
          joiningDate: form.joiningDate || null,
          phoneNumber: form.phoneNumber,
          skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
          profileInfo: form.profileInfo,
        },
      });
      return;
    }

    if (!form.userId) {
      setFormError("Select an organization member without an employee profile.");
      return;
    }

    createMutation.mutate({
      userId: form.userId,
      employeeId: form.employeeId.trim().toUpperCase(),
      fullName: form.fullName,
      email: form.email || undefined,
      designation: form.designation || undefined,
      departmentId: form.departmentId || null,
      reportingManagerId: form.reportingManagerId || null,
      employmentType: form.employmentType,
      employmentStatus: form.employmentStatus,
      joiningDate: form.joiningDate || undefined,
      phoneNumber: form.phoneNumber || undefined,
      skills: form.skills.split(",").map((s) => s.trim()).filter(Boolean),
      profileInfo: form.profileInfo || undefined,
    });
  };

  const startEdit = (employee) => {
    setEditingId(employee._id);
    setFormError("");
    setNotice("");
    setForm({
      ...emptyForm,
      fullName: employee.fullName || "",
      email: employee.email || "",
      designation: employee.designation || "",
      employmentType: employee.employmentType || "full-time",
      joiningDate: employee.joiningDate ? String(employee.joiningDate).slice(0, 10) : "",
      phoneNumber: employee.phoneNumber || "",
      skills: (employee.skills || []).join(", "),
      profileInfo: employee.profileInfo || "",
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const employeeOptions = employees;
  const hasFilters = Boolean(search || departmentId || employmentStatus || employmentType || skill);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div className="ws-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Employees</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            {activeOrganization?.name} · {pagination.total} employee profile{pagination.total === 1 ? "" : "s"}
          </p>
        </div>
        {canAdmin && (
          <button
            type="button"
            className="ws-btn ws-btn-primary"
            onClick={() => {
              setEditingId(null);
              setForm(emptyForm);
              formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            New employee profile
          </button>
        )}
      </div>

      {notice && <div className="ws-alert ws-alert-success" role="status">{notice}</div>}
      {formError && <div className="ws-alert ws-alert-error" role="alert">{formError}</div>}

      <section className="ws-card">
        <form
          aria-label="Filter employees"
          onSubmit={(e) => { e.preventDefault(); setPage(1); }}
          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 12, alignItems: "end" }}
        >
          <label className="ws-field">
            Search
            <input
              aria-label="Search employees"
              className="ws-input"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Name, ID, or designation"
            />
          </label>
          <label className="ws-field">
            Department
            <select
              aria-label="Department filter"
              className="ws-select"
              value={departmentId}
              onChange={(e) => { setDepartmentId(e.target.value); setPage(1); }}
            >
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department._id} value={department._id}>{department.name}</option>
              ))}
            </select>
          </label>
          <label className="ws-field">
            Employment status
            <select
              aria-label="Employment status filter"
              className="ws-select"
              value={employmentStatus}
              onChange={(e) => { setEmploymentStatus(e.target.value); setPage(1); }}
            >
              <option value="">All statuses</option>
              {EMPLOYMENT_STATUSES.map((status) => (
                <option key={status} value={status}>{employmentStatusLabel(status)}</option>
              ))}
            </select>
          </label>
          <label className="ws-field">
            Type
            <select
              aria-label="Employment type filter"
              className="ws-select"
              value={employmentType}
              onChange={(e) => { setEmploymentType(e.target.value); setPage(1); }}
            >
              <option value="">All types</option>
              {EMPLOYMENT_TYPES.map((type) => (
                <option key={type} value={type}>{employmentTypeLabel(type)}</option>
              ))}
            </select>
          </label>
          <label className="ws-field">
            Skill
            <input
              aria-label="Skill filter"
              className="ws-input"
              value={skill}
              onChange={(e) => { setSkill(e.target.value); setPage(1); }}
              placeholder="e.g. React"
            />
          </label>
          <div>
            <button type="button" className="ws-btn" style={{ width: "100%" }} onClick={clearFilters} disabled={!hasFilters}>
              Clear filters
            </button>
          </div>
        </form>
      </section>

      {employeesQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : employeesQuery.error ? (
        <ErrorState message={employeesQuery.error.message} onRetry={() => employeesQuery.refetch()} />
      ) : employees.length === 0 ? (
        <EmptyState
          title="No employee profiles found"
          description={hasFilters ? "Try clearing or broadening your search filters." : "Create an employee profile below for an active organization member."}
          action={hasFilters ? <button type="button" className="ws-btn" onClick={clearFilters}>Clear filters</button> : null}
        />
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Department</th>
                <th>Manager</th>
                <th>Employment</th>
                <th>Availability</th>
                <th>Upcoming Leave</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((employee) => {
                const availStatus = deriveAvailabilityLabel(employee);
                const nextLeave = employee.upcomingLeave?.[0];
                const extraLeaves = Math.max(0, (employee.upcomingLeave?.length || 0) - 1);
                return (
                  <tr key={employee._id}>
                    <td>
                      <Link to={`/employees/${employee._id}`} style={{ fontWeight: 600 }}>
                        {employee.fullName}
                      </Link>
                      <div className="ws-muted" style={{ fontSize: "0.78rem" }}>
                        <code>{employee.employeeId}</code> · {employee.designation || "No designation"}
                      </div>
                    </td>
                    <td>{employee.department?.name || <span className="ws-muted">Unassigned</span>}</td>
                    <td>{recordList(employee.reportingManagerId)}</td>
                    <td>
                      <StatusBadge status={employmentStatusLabel(employee.employmentStatus)} />
                    </td>
                    <td>
                      <div style={{ display: "grid", gap: 4 }}>
                        <div><StatusBadge status={availStatus} /></div>
                        {employee.canViewLeaveDetails && employee.currentLeave && (
                          <span className="ws-muted" style={{ fontSize: "0.76rem" }}>
                            {formatLeaveDates(employee.currentLeave)} ({employee.currentLeave.leaveType})
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      {employee.canViewLeaveDetails ? (
                        nextLeave ? (
                          <div style={{ fontSize: "0.82rem" }}>
                            <div style={{ fontWeight: 500 }}>{formatLeaveDates(nextLeave)}</div>
                            <div className="ws-muted" style={{ fontSize: "0.75rem" }}>
                              {nextLeave.leaveType}
                              {extraLeaves > 0 ? ` · +${extraLeaves} more` : ""}
                            </div>
                          </div>
                        ) : (
                          <span className="ws-muted" style={{ fontSize: "0.82rem" }}>None scheduled</span>
                        )
                      ) : (
                        <span className="ws-muted" style={{ fontSize: "0.8rem" }} aria-label="Leave schedule restricted">
                          Restricted
                        </span>
                      )}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <Link to={`/employees/${employee._id}`} className="ws-btn ws-btn-sm">
                          View
                        </Link>
                        {canAdmin && (
                          <button type="button" className="ws-btn ws-btn-sm" onClick={() => startEdit(employee)}>
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pagination.total > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span className="ws-muted">
            Page {pagination.page} of {pagination.pages} · {pagination.total} total
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="ws-btn ws-btn-sm"
              disabled={pagination.page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="ws-btn ws-btn-sm"
              disabled={pagination.page >= pagination.pages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {canAdmin && (
        <section ref={formRef} className="ws-card" aria-labelledby="employee-form-heading">
          <h2 id="employee-form-heading">{editingId ? "Edit employee profile" : "Create employee profile"}</h2>
          <p className="ws-muted" style={{ marginTop: 0 }}>
            Only existing active organization members can receive a profile. An employee profile records HR metadata without changing authorization roles.
          </p>
          <form onSubmit={onSubmit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            {!editingId && (
              <>
                <label className="ws-field">
                  Organization member without profile
                  <select
                    aria-label="Organization member"
                    className="ws-select"
                    required
                    value={form.userId}
                    onChange={(e) => setForm({ ...form, userId: e.target.value })}
                  >
                    <option value="">Select member</option>
                    {candidates.map((candidate) => (
                      <option key={candidate.userId} value={candidate.userId}>
                        {candidate.name} ({candidate.email})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ws-field">
                  Employee ID
                  <input
                    aria-label="Employee ID"
                    className="ws-input"
                    required
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    placeholder="EMP001"
                  />
                </label>
              </>
            )}

            <label className="ws-field">
              Full name
              <input
                aria-label="Full name"
                className="ws-input"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </label>
            <label className="ws-field">
              Email
              <input
                aria-label="Email"
                className="ws-input"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label className="ws-field">
              Designation
              <input
                aria-label="Designation"
                className="ws-input"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
              />
            </label>

            {!editingId && (
              <>
                <label className="ws-field">
                  Department
                  <select
                    aria-label="Department"
                    className="ws-select"
                    value={form.departmentId}
                    onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {departments.map((department) => (
                      <option key={department._id} value={department._id}>{department.name}</option>
                    ))}
                  </select>
                </label>
                <label className="ws-field">
                  Reporting manager
                  <select
                    aria-label="Reporting manager"
                    className="ws-select"
                    value={form.reportingManagerId}
                    onChange={(e) => setForm({ ...form, reportingManagerId: e.target.value })}
                  >
                    <option value="">None</option>
                    {employeeOptions.map((employee) => (
                      <option key={employee._id} value={employee._id}>
                        {employee.fullName} ({employee.employeeId})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ws-field">
                  Employment status
                  <select
                    aria-label="Employment status"
                    className="ws-select"
                    value={form.employmentStatus}
                    onChange={(e) => setForm({ ...form, employmentStatus: e.target.value })}
                  >
                    {EMPLOYMENT_STATUSES.map((status) => (
                      <option key={status} value={status}>{employmentStatusLabel(status)}</option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <label className="ws-field">
              Employment type
              <select
                aria-label="Employment type"
                className="ws-select"
                value={form.employmentType}
                onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
              >
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>{employmentTypeLabel(type)}</option>
                ))}
              </select>
            </label>
            <label className="ws-field">
              Joining date
              <input
                aria-label="Joining date"
                className="ws-input"
                type="date"
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
              />
            </label>
            <label className="ws-field">
              Phone number
              <input
                aria-label="Phone number"
                className="ws-input"
                value={form.phoneNumber}
                onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
              />
            </label>
            <label className="ws-field">
              Skills (comma-separated)
              <input
                aria-label="Skills"
                className="ws-input"
                value={form.skills}
                onChange={(e) => setForm({ ...form, skills: e.target.value })}
                placeholder="React, Node.js, SQL"
              />
            </label>
            <label className="ws-field" style={{ gridColumn: "1 / -1" }}>
              Profile information
              <textarea
                aria-label="Profile information"
                className="ws-textarea"
                value={form.profileInfo}
                onChange={(e) => setForm({ ...form, profileInfo: e.target.value })}
                rows={3}
              />
            </label>

            <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10 }}>
              <button type="submit" className="ws-btn ws-btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                {editingId ? "Save changes" : "Create profile"}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="ws-btn"
                  onClick={() => { setEditingId(null); setForm(emptyForm); }}
                >
                  Cancel edit
                </button>
              )}
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
