import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { workforceApi, workforceQueryKeys } from "../features/workforce/api/workforceApi";
import {
  deriveAvailabilityLabel,
  employmentStatusLabel,
  employmentTypeLabel,
  formatLeaveDates,
} from "../features/workforce/permissions";
import { useAuth } from "../features/auth/store/AuthContext";
import { StatusBadge } from "../shared/ui/UiPrimitives";
import { useToast } from "../shared/ui/ToastContext";

const displayPerson = (value) => {
  if (!value) return "—";
  if (typeof value === "object") return value.fullName || value.employeeId || "—";
  return String(value);
};

export default function MyProfilePage() {
  const { user, activeOrganization } = useAuth();
  const orgId = activeOrganization?._id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [skills, setSkills] = useState("");
  const [profileInfo, setProfileInfo] = useState("");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");

  const profileQuery = useQuery({
    queryKey: workforceQueryKeys.myProfile(orgId),
    queryFn: workforceApi.getMyProfile,
    enabled: Boolean(orgId),
    retry: false,
  });
  const managerQuery = useQuery({
    queryKey: ["workforce-my-manager", orgId],
    queryFn: workforceApi.getMyManager,
    enabled: Boolean(orgId),
    retry: false,
  });

  const profile = profileQuery.data?.data;
  const manager = managerQuery.data?.data;

  useEffect(() => {
    if (!profile) return;
    setPhoneNumber(profile.phoneNumber || "");
    setSkills((profile.skills || []).join(", "));
    setProfileInfo(profile.profileInfo || "");
  }, [profile]);

  const mutation = useMutation({
    mutationFn: (payload) => workforceApi.updateMyProfile(payload),
    onSuccess: () => {
      setNotice("Profile updated.");
      toast.success("Profile updated.");
      queryClient.invalidateQueries({ queryKey: workforceQueryKeys.myProfile(orgId) });
      queryClient.invalidateQueries({ queryKey: ["workforce-employees", orgId] });
    },
    onError: (error) => {
      setFormError(error.message);
      toast.error(error.message);
    },
  });

  if (profileQuery.isLoading) return <p>Loading your profile…</p>;
  if (profileQuery.error?.status === 404 || profileQuery.error?.response?.status === 404) {
    return (
      <div className="ws-card">
        <h1>My Profile</h1>
        <p>You do not yet have an employee profile in {activeOrganization?.name || "this organization"}.</p>
        <p className="ws-muted">Ask an administrator to create one for your existing account. Your login and organization membership are unaffected.</p>
      </div>
    );
  }
  if (profileQuery.error) return <div className="ws-alert ws-alert-error">{profileQuery.error.message}</div>;
  if (!profile) return <p>Employee profile not found.</p>;

  const onSubmit = (event) => {
    event.preventDefault();
    setNotice("");
    setFormError("");
    mutation.mutate({
      phoneNumber,
      skills: skills.split(",").map((skill) => skill.trim()).filter(Boolean),
      profileInfo,
    });
  };

  return (
    <div style={{ display: "grid", gap: 20, maxWidth: 860 }}>
      <div className="ws-page-header">
        <div>
          <h1>My Profile</h1>
          <p className="ws-muted" style={{ margin: 0 }}>{user?.name} · {activeOrganization?.name}</p>
        </div>
      </div>
      {notice && <div className="ws-alert ws-alert-success" role="status">{notice}</div>}
      {formError && <div className="ws-alert ws-alert-error" role="alert">{formError}</div>}

      <section className="ws-card" aria-labelledby="own-profile-heading">
        <h2 id="own-profile-heading">Employment information</h2>
        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, margin: 0 }}>
          <div><dt className="ws-muted">Employee ID</dt><dd style={{ margin: 0, fontWeight: 600 }}>{profile.employeeId}</dd></div>
          <div><dt className="ws-muted">Full name</dt><dd style={{ margin: 0, fontWeight: 600 }}>{profile.fullName}</dd></div>
          <div><dt className="ws-muted">Email</dt><dd style={{ margin: 0 }}>{profile.email || profile.user?.email || "—"}</dd></div>
          <div><dt className="ws-muted">Designation</dt><dd style={{ margin: 0 }}>{profile.designation || "—"}</dd></div>
          <div><dt className="ws-muted">Department</dt><dd style={{ margin: 0 }}>{profile.department?.name || "Unassigned"}</dd></div>
          <div><dt className="ws-muted">Reporting manager</dt><dd style={{ margin: 0 }}>{displayPerson(manager || profile.reportingManagerId)}</dd></div>
          <div><dt className="ws-muted">Employment type</dt><dd style={{ margin: 0 }}>{employmentTypeLabel(profile.employmentType)}</dd></div>
          <div>
            <dt className="ws-muted">Employment status</dt>
            <dd style={{ margin: "2px 0 0" }}><StatusBadge status={employmentStatusLabel(profile.employmentStatus)} /></dd>
          </div>
          <div>
            <dt className="ws-muted">Current availability</dt>
            <dd style={{ margin: "2px 0 0" }}><StatusBadge status={deriveAvailabilityLabel(profile)} /></dd>
          </div>
          <div><dt className="ws-muted">Joining date</dt><dd style={{ margin: 0 }}>{profile.joiningDate ? String(profile.joiningDate).slice(0, 10) : "—"}</dd></div>
        </dl>
      </section>

      <section className="ws-card" aria-labelledby="own-leave-schedule-heading">
        <h2 id="own-leave-schedule-heading">Leave &amp; Availability Schedule</h2>
        {profile.currentLeave && (
          <div className="ws-alert ws-alert-warning" style={{ marginBottom: 10 }}>
            <strong>Active approved leave:</strong> {formatLeaveDates(profile.currentLeave)} ({profile.currentLeave.leaveType})
          </div>
        )}
        {(profile.upcomingLeave || []).length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {profile.upcomingLeave.map((leave) => (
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
        ) : (
          !profile.currentLeave && (
            <p className="ws-muted" style={{ margin: 0 }}>No upcoming approved leave scheduled.</p>
          )
        )}
      </section>

      <section className="ws-card" aria-labelledby="personal-fields-heading">
        <h2 id="personal-fields-heading">Personal fields you can update</h2>
        <p className="ws-muted">Employee ID, designation, department, reporting manager, employment type, and employment status are managed by administrators.</p>
        <form onSubmit={onSubmit} style={{ display: "grid", gap: 12, maxWidth: 640 }}>
          <label className="ws-field">
            Phone number
            <input aria-label="Phone number" className="ws-input" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
          </label>
          <label className="ws-field">
            Skills (comma-separated)
            <input aria-label="Skills" className="ws-input" value={skills} onChange={(e) => setSkills(e.target.value)} />
          </label>
          <label className="ws-field">
            Profile information
            <textarea aria-label="Profile information" className="ws-textarea" value={profileInfo} onChange={(e) => setProfileInfo(e.target.value)} rows={4} />
          </label>
          <div>
            <button type="submit" className="ws-btn ws-btn-primary" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving…" : "Save profile"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
