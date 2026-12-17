import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { projectsApi, projectQueryKeys } from "../features/projects/api/projectsApi";
import { analyticsApi, analyticsQueryKeys } from "../features/analytics/api/analyticsApi";
import { useAuth, roleLabel } from "../features/auth/store/AuthContext";
import ProgressBar from "../features/projects/components/ProgressBar";
import { StatCard, StatusBadge, BarChartCard, EmptyState, ErrorState, LoadingSkeleton } from "../shared/ui/UiPrimitives";

export default function DashboardPage() {
  const { user, activeOrganization, orgRole } = useAuth();
  const orgId = activeOrganization?._id;

  const projectsQuery = useQuery({
    queryKey: projectQueryKeys.projects(orgId),
    queryFn: () => projectsApi.list(),
    enabled: Boolean(orgId),
  });

  const analyticsQuery = useQuery({
    queryKey: analyticsQueryKeys.summary(orgId),
    queryFn: analyticsApi.get,
    enabled: Boolean(orgId),
  });

  const projects = projectsQuery.data?.data ?? [];
  const analytics = analyticsQuery.data?.data;

  return (
    <div>
      <div className="ws-page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="ws-muted" style={{ margin: 0 }}>
            Welcome back, <strong>{user?.name}</strong>
            {activeOrganization ? ` · ${activeOrganization.name} (${roleLabel(orgRole)})` : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link to="/projects" className="ws-btn">View Projects</Link>
          <Link to="/my-tasks" className="ws-btn ws-btn-primary">My Tasks</Link>
        </div>
      </div>

      {analyticsQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : analyticsQuery.error ? (
        <ErrorState message={analyticsQuery.error.message} onRetry={analyticsQuery.refetch} />
      ) : analytics?.role === "admin" ? (
        <>
          <section className="ws-stat-grid" aria-label="Organization analytics">
            <StatCard label="Total Employees" value={analytics.totalEmployees} sub={`${analytics.activeEmployees} active · ${analytics.employeesOnLeave} on leave`} />
            <StatCard label="Total Departments" value={analytics.totalDepartments} />
            <StatCard label="Active / Completed Projects" value={`${analytics.activeProjects} / ${analytics.completedProjects}`} sub={`${analytics.totalProjects} total projects`} accent="teal" />
            <StatCard label="Task Completion Rate" value={`${analytics.taskCompletionRate}%`} sub={`${analytics.completedTasks}/${analytics.totalTasks} tasks done`} accent="teal" />
            <StatCard label="Overdue Tasks" value={analytics.overdueTasks} accent={analytics.overdueTasks > 0 ? "danger" : "navy"} />
            <StatCard label="Pending Leave Requests" value={analytics.pendingLeaveRequests} />
          </section>

          <div className="ws-grid-2" style={{ marginBottom: 20 }}>
            <BarChartCard
              title="Department Workforce Distribution"
              items={analytics.departmentDistribution}
              labelKey="departmentName"
              valueKey="count"
              emptyText="No employee profiles yet."
            />
            <BarChartCard
              title="Project Status Distribution"
              items={analytics.projectStatusDistribution}
              labelKey="status"
              valueKey="count"
              emptyText="No projects yet."
            />
          </div>
        </>
      ) : analytics?.role === "manager" ? (
        <>
          <section className="ws-stat-grid" aria-label="Manager analytics">
            <StatCard label="Authorized Team" value={analytics.authorizedTeamSize} sub={`${analytics.teamOnLeaveToday} on leave today`} />
            <StatCard label="Assigned Projects" value={analytics.assignedProjects} sub={`${analytics.activeAssignedProjects} active`} accent="teal" />
            <StatCard label="Pending Project Tasks" value={analytics.pendingTasks} sub={`${analytics.overdueTasks} overdue`} accent={analytics.overdueTasks > 0 ? "danger" : "navy"} />
            <StatCard label="Team Open Workload" value={`${analytics.teamEstimatedHours}h`} sub={`${analytics.teamOpenTasks} open tasks`} />
            <StatCard label="Leave Requests to Review" value={analytics.leaveRequestsRequiringReview} accent="teal" />
          </section>

          <div className="ws-grid-2" style={{ marginBottom: 20 }}>
            <div className="ws-card">
              <h3 style={{ marginBottom: 12 }}>Team Workload (Direct Reports)</h3>
              {(analytics.teamWorkload || []).length === 0 ? (
                <p className="ws-muted">No direct reports assigned yet.</p>
              ) : (
                <div className="ws-table-wrap">
                  <table className="ws-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Open Tasks</th>
                        <th>Est. Hours</th>
                        <th>Overdue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.teamWorkload.map((member) => (
                        <tr key={member.employeeId}>
                          <td>{member.fullName}</td>
                          <td>{member.openTaskCount}</td>
                          <td>{member.estimatedHours}h</td>
                          <td>{member.overdueCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <BarChartCard
              title="Assigned Project Status Distribution"
              items={analytics.projectStatusDistribution}
              labelKey="status"
              valueKey="count"
              emptyText="No assigned projects yet."
            />
          </div>
        </>
      ) : analytics?.role === "member" ? (
        <>
          <section className="ws-stat-grid" aria-label="Personal analytics">
            <StatCard label="Assigned Tasks" value={analytics.assignedTasks} sub={`${analytics.inProgressTasks} in progress`} />
            <StatCard label="Completed Tasks" value={analytics.completedTasks} sub={`${analytics.personalTaskProgress}% completion`} accent="teal" />
            <StatCard label="Upcoming Deadlines" value={analytics.upcomingDeadlinesCount} sub={`${analytics.overdueTasks} overdue`} accent={analytics.overdueTasks > 0 ? "danger" : "navy"} />
            <StatCard label="My Leave Requests" value={analytics.personalLeaveRequests?.total ?? 0} sub={`${analytics.personalLeaveRequests?.pending ?? 0} pending · ${analytics.personalLeaveRequests?.approved ?? 0} approved`} />
          </section>

          <div className="ws-grid-2" style={{ marginBottom: 20 }}>
            <div className="ws-card">
              <h3>Upcoming Deadlines (Next 7 Days)</h3>
              {(analytics.upcomingDeadlines || []).length === 0 ? (
                <p className="ws-muted">No upcoming task deadlines in the next 7 days.</p>
              ) : (
                <ul style={{ paddingLeft: 18, margin: 0, display: "grid", gap: 8 }}>
                  {analytics.upcomingDeadlines.map((t) => (
                    <li key={t._id}>
                      <Link to={`/projects/${t.projectId}`}>{t.title}</Link> ({t.projectName}) · due {String(t.dueDate).slice(0, 10)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <BarChartCard
              title="My Task Status Breakdown"
              items={analytics.taskStatusDistribution}
              labelKey="status"
              valueKey="count"
              emptyText="No tasks assigned yet."
            />
          </div>
        </>
      ) : null}

      <section>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h2 style={{ margin: 0 }}>Visible Projects ({projects.length})</h2>
          <Link to="/projects">View all →</Link>
        </div>
        {projectsQuery.isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : projectsQuery.error ? (
          <ErrorState message={projectsQuery.error.message} onRetry={projectsQuery.refetch} />
        ) : projects.length === 0 ? (
          <EmptyState title="No projects yet" description="Authorized projects in this organization will appear here." />
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
            {projects.slice(0, 6).map((p) => (
              <article key={p._id} className="ws-card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                  <Link to={`/projects/${p._id}`} style={{ fontWeight: 600 }}>{p.name}</Link>
                  <StatusBadge status={p.status} />
                </div>
                <div className="ws-muted" style={{ fontSize: "0.82rem", marginBottom: 10 }}>
                  {p.priority || "medium"} priority · {p.completedTasks ?? 0}/{p.totalTasks ?? 0} tasks done
                </div>
                <ProgressBar value={p.progress ?? 0} label={`${p.name} progress`} />
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
