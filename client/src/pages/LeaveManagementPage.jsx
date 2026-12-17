import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { leavesApi, leaveQueryKeys, LEAVE_TYPES } from "../features/workforce/api/coordinationApi";
import { useAuth } from "../features/auth/store/AuthContext";
import { StatusBadge, EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";
import ConfirmDialog from "../shared/ui/ConfirmDialog";
import { useToast } from "../shared/ui/ToastContext";

export default function LeaveManagementPage() {
  const { activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;
  const canReview = orgRole === "admin" || orgRole === "manager";
  const queryClient = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState("mine");
  const [form, setForm] = useState({ leaveType: "casual", startDate: "", endDate: "", reason: "" });
  const [formError, setFormError] = useState("");
  const [reviewFilters, setReviewFilters] = useState({ status: "", leaveType: "", search: "" });
  const [reviewTarget, setReviewTarget] = useState(null); // { leave, decision }
  const [remarks, setRemarks] = useState("");
  const [cancelTarget, setCancelTarget] = useState(null);

  const myLeavesQuery = useQuery({
    queryKey: leaveQueryKeys.mine(orgId),
    queryFn: leavesApi.listMine,
    enabled: Boolean(orgId),
  });

  const reviewQueueQuery = useQuery({
    queryKey: leaveQueryKeys.reviewable(orgId, reviewFilters),
    queryFn: () => leavesApi.listReviewable(reviewFilters),
    enabled: Boolean(orgId && canReview),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["leaves-mine", orgId] });
    queryClient.invalidateQueries({ queryKey: ["leaves-reviewable", orgId] });
    queryClient.invalidateQueries({ queryKey: ["analytics", orgId] });
    queryClient.invalidateQueries({ queryKey: ["coordination-availability", orgId] });
  };

  const submitMutation = useMutation({
    mutationFn: (payload) => leavesApi.submit(payload),
    onSuccess: () => {
      setForm({ leaveType: "casual", startDate: "", endDate: "", reason: "" });
      setFormError("");
      toast.success("Leave request submitted.");
      invalidate();
    },
    onError: (err) => setFormError(err.message || "Could not submit leave request."),
  });

  const cancelMutation = useMutation({
    mutationFn: (id) => leavesApi.cancel(id),
    onSuccess: () => {
      setCancelTarget(null);
      toast.success("Leave request cancelled.");
      invalidate();
    },
    onError: (err) => toast.error(err.message || "Could not cancel leave request."),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision, reviewerRemarks }) =>
      leavesApi.review(id, { decision, reviewerRemarks }),
    onSuccess: (_, vars) => {
      setReviewTarget(null);
      setRemarks("");
      toast.success(`Leave request ${vars.decision}.`);
      invalidate();
    },
    onError: (err) => toast.error(err.message || "Review action failed."),
  });

  const myLeaves = myLeavesQuery.data?.data ?? [];
  const reviewableLeaves = reviewQueueQuery.data?.data ?? [];

  const onSubmit = (e) => {
    e.preventDefault();
    setFormError("");
    submitMutation.mutate(form);
  };

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <h1>Leave Management</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Request time off, track approval history, and coordinate team absences.
          </p>
        </div>
      </div>

      {canReview && (
        <div className="ws-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mine"}
            className={`ws-tab ${tab === "mine" ? "is-active" : ""}`}
            onClick={() => setTab("mine")}
          >
            My Leave Requests ({myLeaves.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "review"}
            className={`ws-tab ${tab === "review" ? "is-active" : ""}`}
            onClick={() => setTab("review")}
          >
            Team Approvals ({reviewableLeaves.filter((l) => l.status === "pending").length} pending)
          </button>
        </div>
      )}

      {tab === "mine" && (
        <div style={{ display: "grid", gap: 20 }}>
          <section className="ws-card" aria-labelledby="request-leave-heading">
            <h2 id="request-leave-heading">Submit Leave Request</h2>
            <form onSubmit={onSubmit} style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
                <label className="ws-field">
                  Leave type
                  <select
                    className="ws-select"
                    value={form.leaveType}
                    onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
                  >
                    {LEAVE_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label className="ws-field">
                  Start date
                  <input
                    type="date"
                    required
                    className="ws-input"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  />
                </label>
                <label className="ws-field">
                  End date
                  <input
                    type="date"
                    required
                    className="ws-input"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  />
                </label>
              </div>
              <label className="ws-field">
                Reason
                <textarea
                  rows={2}
                  required
                  className="ws-textarea"
                  placeholder="Provide context for your reviewer…"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </label>
              {formError && <div className="ws-alert ws-alert-error" role="alert">{formError}</div>}
              <div>
                <button type="submit" className="ws-btn ws-btn-primary" disabled={submitMutation.isPending}>
                  {submitMutation.isPending ? "Submitting…" : "Submit leave request"}
                </button>
              </div>
            </form>
          </section>

          <section>
            <h2>My Leave History</h2>
            {myLeavesQuery.isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : myLeavesQuery.error ? (
              <ErrorState message={myLeavesQuery.error.message} onRetry={myLeavesQuery.refetch} />
            ) : myLeaves.length === 0 ? (
              <EmptyState title="No leave requests yet" description="Your submitted leave requests and decisions will appear here." />
            ) : (
              <div className="ws-table-wrap">
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Dates</th>
                      <th>Days</th>
                      <th>Status</th>
                      <th>Reason & Remarks</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myLeaves.map((l) => (
                      <tr key={l._id}>
                        <td style={{ textTransform: "capitalize" }}>{l.leaveType}</td>
                        <td>{String(l.startDate).slice(0, 10)} → {String(l.endDate).slice(0, 10)}</td>
                        <td>{l.totalDays}</td>
                        <td><StatusBadge status={l.status} /></td>
                        <td>
                          <div>{l.reason}</div>
                          {l.reviewerRemarks ? (
                            <div className="ws-muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                              Reviewer ({l.reviewer?.name || "Reviewer"}): {l.reviewerRemarks}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          {(l.status === "pending" || l.status === "approved") && (
                            <button
                              type="button"
                              className="ws-btn ws-btn-sm"
                              onClick={() => setCancelTarget(l)}
                            >
                              Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "review" && canReview && (
        <section>
          <div className="ws-card" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <input
                aria-label="Search leave reason"
                className="ws-input"
                style={{ maxWidth: 260 }}
                placeholder="Search reason…"
                value={reviewFilters.search}
                onChange={(e) => setReviewFilters((f) => ({ ...f, search: e.target.value }))}
              />
              <select
                aria-label="Filter status"
                className="ws-select"
                style={{ maxWidth: 180 }}
                value={reviewFilters.status}
                onChange={(e) => setReviewFilters((f) => ({ ...f, status: e.target.value }))}
              >
                <option value="">All statuses</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <select
                aria-label="Filter leave type"
                className="ws-select"
                style={{ maxWidth: 180 }}
                value={reviewFilters.leaveType}
                onChange={(e) => setReviewFilters((f) => ({ ...f, leaveType: e.target.value }))}
              >
                <option value="">All types</option>
                {LEAVE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          {reviewQueueQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : reviewQueueQuery.error ? (
            <ErrorState message={reviewQueueQuery.error.message} onRetry={reviewQueueQuery.refetch} />
          ) : reviewableLeaves.length === 0 ? (
            <EmptyState
              title="No leave requests to review"
              description={orgRole === "manager" ? "Leave requests from your direct reports will appear here." : "No organization leave requests match your filters."}
            />
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                    <th>Status</th>
                    <th>Reason</th>
                    <th>Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {reviewableLeaves.map((l) => (
                    <tr key={l._id}>
                      <td>
                        <strong>{l.employee?.fullName || l.user?.name || "Employee"}</strong>
                        <div className="ws-muted" style={{ fontSize: "0.78rem" }}>
                          {l.employee?.employeeId || ""} {l.employee?.designation ? `· ${l.employee.designation}` : ""}
                        </div>
                      </td>
                      <td style={{ textTransform: "capitalize" }}>{l.leaveType}</td>
                      <td>{String(l.startDate).slice(0, 10)} → {String(l.endDate).slice(0, 10)}</td>
                      <td>{l.totalDays}</td>
                      <td><StatusBadge status={l.status} /></td>
                      <td>
                        <div>{l.reason}</div>
                        {l.reviewerRemarks ? (
                          <div className="ws-muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                            Remarks: {l.reviewerRemarks}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {l.status === "pending" ? (
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              className="ws-btn ws-btn-primary ws-btn-sm"
                              onClick={() => {
                                setRemarks("");
                                setReviewTarget({ leave: l, decision: "approved" });
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="ws-btn ws-btn-danger ws-btn-sm"
                              onClick={() => {
                                setRemarks("");
                                setReviewTarget({ leave: l, decision: "rejected" });
                              }}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="ws-muted" style={{ fontSize: "0.8rem" }}>
                            {l.reviewer?.name ? `By ${l.reviewer.name}` : "Processed"}
                          </span>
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

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel leave request"
        message="Are you sure you want to cancel this leave request?"
        confirmLabel="Cancel request"
        danger
        pending={cancelMutation.isPending}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => cancelMutation.mutate(cancelTarget._id)}
      />

      {reviewTarget && (
        <div className="ws-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="review-modal-title">
          <div className="ws-modal">
            <h3 id="review-modal-title">
              {reviewTarget.decision === "approved" ? "Approve" : "Reject"} Leave Request
            </h3>
            <p className="ws-muted" style={{ marginTop: 4 }}>
              {reviewTarget.leave.employee?.fullName || reviewTarget.leave.user?.name} ·{" "}
              {String(reviewTarget.leave.startDate).slice(0, 10)} → {String(reviewTarget.leave.endDate).slice(0, 10)}
            </p>
            <label className="ws-field" style={{ marginTop: 12 }}>
              Reviewer remarks (optional)
              <textarea
                rows={3}
                className="ws-textarea"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Add decision notes…"
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="ws-btn" onClick={() => setReviewTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={`ws-btn ${reviewTarget.decision === "rejected" ? "ws-btn-danger" : "ws-btn-primary"}`}
                disabled={reviewMutation.isPending}
                onClick={() =>
                  reviewMutation.mutate({
                    id: reviewTarget.leave._id,
                    decision: reviewTarget.decision,
                    reviewerRemarks: remarks.trim(),
                  })
                }
              >
                {reviewMutation.isPending
                  ? "Saving…"
                  : reviewTarget.decision === "approved"
                    ? "Confirm approval"
                    : "Confirm rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
