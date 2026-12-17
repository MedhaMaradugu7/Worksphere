import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { workforceApi, workforceQueryKeys } from "../features/workforce/api/workforceApi";
import { canManageDepartments } from "../features/workforce/permissions";
import { useAuth } from "../features/auth/store/AuthContext";
import { EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";
import ConfirmDialog from "../shared/ui/ConfirmDialog";
import { useToast } from "../shared/ui/ToastContext";

export default function DepartmentManagementPage() {
  const { activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;
  const canManage = canManageDepartments(orgRole);
  const queryClient = useQueryClient();
  const toast = useToast();
  const formRef = useRef(null);

  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const [departmentToDelete, setDepartmentToDelete] = useState(null);

  const departmentsQuery = useQuery({
    queryKey: [...workforceQueryKeys.departments(orgId), search],
    queryFn: () => workforceApi.listDepartments({ search }),
    enabled: Boolean(orgId),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["workforce-departments", orgId] });
    queryClient.invalidateQueries({ queryKey: ["workforce-stats", orgId] });
  };

  const createMutation = useMutation({
    mutationFn: (payload) => workforceApi.createDepartment(payload),
    onSuccess: () => {
      setName("");
      setDescription("");
      setNotice("Department created.");
      toast.success("Department created.");
      invalidate();
    },
    onError: (error) => {
      setFormError(error.message);
      toast.error(error.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }) => workforceApi.updateDepartment(id, payload),
    onSuccess: () => {
      setEditingId(null);
      setName("");
      setDescription("");
      setNotice("Department updated.");
      toast.success("Department updated.");
      invalidate();
    },
    onError: (error) => {
      setFormError(error.message);
      toast.error(error.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => workforceApi.deleteDepartment(id),
    onSuccess: () => {
      setDepartmentToDelete(null);
      setNotice("Department deleted.");
      toast.success("Department deleted.");
      invalidate();
    },
    onError: (error) => {
      setDepartmentToDelete(null);
      setFormError(error.message);
      toast.error(error.message);
    },
  });

  const departments = departmentsQuery.data?.data ?? [];

  const onSubmit = (event) => {
    event.preventDefault();
    setNotice("");
    setFormError("");
    const payload = { name, description };
    if (editingId) updateMutation.mutate({ id: editingId, payload });
    else createMutation.mutate(payload);
  };

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div className="ws-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>Departments</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            {activeOrganization?.name} · {departments.length} department{departments.length === 1 ? "" : "s"}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="ws-btn ws-btn-primary"
            onClick={() => {
              setEditingId(null);
              setName("");
              setDescription("");
              formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            New department
          </button>
        )}
      </div>

      {notice && <div className="ws-alert ws-alert-success" role="status">{notice}</div>}
      {formError && <div className="ws-alert ws-alert-error" role="alert">{formError}</div>}

      <section className="ws-card">
        <form aria-label="Search departments" onSubmit={(e) => e.preventDefault()} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
          <label className="ws-field" style={{ flex: "1 1 240px", maxWidth: 360 }}>
            Search departments
            <input
              aria-label="Search departments"
              className="ws-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Department name"
            />
          </label>
          {search && (
            <button type="button" className="ws-btn" onClick={() => setSearch("")}>Clear</button>
          )}
        </form>
      </section>

      {departmentsQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : departmentsQuery.error ? (
        <ErrorState message={departmentsQuery.error.message} onRetry={() => departmentsQuery.refetch()} />
      ) : departments.length === 0 ? (
        <EmptyState
          title="No departments found"
          description={search ? "No departments match your search." : "Create your first department below to organize teams."}
        />
      ) : (
        <div className="ws-grid-2">
          {departments.map((department) => (
            <article key={department._id} className="ws-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <h2 style={{ marginBottom: 4 }}>
                    <Link to={`/departments/${department._id}`}>{department.name}</Link>
                  </h2>
                  <span className="ws-badge ws-badge-teal">
                    {department.employeeCount} employee{department.employeeCount === 1 ? "" : "s"}
                  </span>
                </div>
                <p className="ws-muted" style={{ marginTop: 4 }}>
                  {department.description || "No description yet."}
                </p>
                <div className="ws-muted" style={{ fontSize: "0.84rem" }}>
                  Department Head: <strong>{department.departmentHead?.fullName || "Unassigned"}</strong>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Link to={`/departments/${department._id}`} className="ws-btn ws-btn-sm">
                  View members
                </Link>
                {canManage && (
                  <>
                    <button
                      type="button"
                      className="ws-btn ws-btn-sm"
                      onClick={() => {
                        setEditingId(department._id);
                        setName(department.name);
                        setDescription(department.description || "");
                        setFormError("");
                        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="ws-btn ws-btn-sm ws-btn-danger"
                      disabled={deleteMutation.isPending}
                      onClick={() => setDepartmentToDelete(department)}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {canManage && (
        <section ref={formRef} className="ws-card" aria-labelledby="department-form-heading" style={{ maxWidth: 680 }}>
          <h2 id="department-form-heading">{editingId ? "Edit department" : "Create department"}</h2>
          <form onSubmit={onSubmit} style={{ display: "grid", gap: 12 }}>
            <label className="ws-field">
              Department name
              <input
                aria-label="Department name"
                className="ws-input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="ws-field">
              Description
              <textarea
                aria-label="Description"
                className="ws-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" className="ws-btn ws-btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                {editingId ? "Save department" : "Create department"}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="ws-btn"
                  onClick={() => { setEditingId(null); setName(""); setDescription(""); }}
                >
                  Cancel edit
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(departmentToDelete)}
        title="Delete department?"
        message={
          departmentToDelete
            ? `Delete "${departmentToDelete.name}"? Only departments without assigned employees can be deleted.`
            : ""
        }
        confirmLabel="Delete department"
        danger
        pending={deleteMutation.isPending}
        onCancel={() => setDepartmentToDelete(null)}
        onConfirm={() => departmentToDelete && deleteMutation.mutate(departmentToDelete._id)}
      />
    </div>
  );
}
