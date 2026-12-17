const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");
const AuditLog = require("../src/models/AuditLog");

let mongoServer;
let app;

let adminJar; let adminUser; let orgId;
let managerJar; let managerUser;
let empJar; let empUser;
let otherAdminJar;

let projectId;
let taskId;

jest.setTimeout(120000);

const registerUser = async (name, email) => {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ name, email, password: "Password123!" });
  expect(res.status).toBe(201);
  return { jar: cookieJar(res), user: res.body.data.user };
};

const inviteAndAccept = async ({ email, role, name }) => {
  const invited = await request(app)
    .post(`/api/organizations/${orgId}/invitations`)
    .set(authHeaders(adminJar))
    .send({ email, role });
  expect(invited.status).toBe(201);
  const reg = await registerUser(name, email);
  const acc = await request(app)
    .post("/api/invitations/accept")
    .set(authHeaders(reg.jar))
    .send({ token: invited.body.data.token });
  expect(acc.status).toBe(200);
  return reg;
};

beforeAll(async () => {
  mongoServer = await startTestDb();
  app = require("../src/app");

  const admin = await registerUser("P6 Admin", "p6-admin@example.com");
  adminJar = admin.jar; adminUser = admin.user;

  const orgRes = await request(app)
    .post("/api/organizations")
    .set(authHeaders(adminJar))
    .send({ name: "Phase6 Org" });
  expect(orgRes.status).toBe(201);
  orgId = orgRes.body.data._id;

  const mgr = await inviteAndAccept({ email: "p6-mgr@example.com", role: "manager", name: "P6 Manager" });
  managerJar = mgr.jar; managerUser = mgr.user;

  const emp = await inviteAndAccept({ email: "p6-emp@example.com", role: "member", name: "P6 Employee" });
  empJar = emp.jar; empUser = emp.user;

  const other = await registerUser("P6 Other", "p6-other@example.com");
  otherAdminJar = other.jar;
  await request(app).post("/api/organizations").set(authHeaders(otherAdminJar)).send({ name: "Other Org 6" });

  // Create dept & employee profiles (Manager -> Employee)
  const deptRes = await request(app).post("/api/departments").set(authHeaders(adminJar)).send({ name: "Product" });
  const deptId = deptRes.body.data._id;

  const mgrProf = await request(app)
    .post("/api/employees")
    .set(authHeaders(adminJar))
    .send({ userId: managerUser._id, employeeId: "EMP200", fullName: "P6 Manager", departmentId: deptId });
  await request(app)
    .post("/api/employees")
    .set(authHeaders(adminJar))
    .send({
      userId: empUser._id,
      employeeId: "EMP201",
      fullName: "P6 Employee",
      departmentId: deptId,
      reportingManagerId: mgrProf.body.data._id,
    });

  // Create project + overdue task + comment
  const projRes = await request(app)
    .post("/api/projects")
    .set(authHeaders(managerJar))
    .send({ name: "Analytics Project", status: "active", members: [empUser._id] });
  expect(projRes.status).toBe(201);
  projectId = projRes.body.data._id;

  const taskRes = await request(app)
    .post(`/api/projects/${projectId}/tasks`)
    .set(authHeaders(managerJar))
    .send({
      title: "Overdue Deliverable",
      assignee: empUser._id,
      dueDate: "2000-01-01",
      estimatedHours: 5,
    });
  expect(taskRes.status).toBe(201);
  taskId = taskRes.body.data._id;

  const commentRes = await request(app)
    .post(`/api/tasks/${taskId}/comments`)
    .set(authHeaders(managerJar))
    .send({ body: "Please check this today" });
  expect(commentRes.status).toBe(201);
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Phase 6: Notifications", () => {
  it("generates org-scoped notifications (assignment, comment, overdue without duplicates) and protects ownership", async () => {
    const first = await request(app).get("/api/notifications").set(authHeaders(empJar));
    expect(first.status).toBe(200);
    const types = first.body.data.map((n) => n.type);
    expect(types).toContain("task_assigned");
    expect(types).toContain("task_commented");
    expect(types).toContain("task_overdue");
    const initialUnread = first.body.unreadCount;
    expect(initialUnread).toBeGreaterThanOrEqual(3);

    // Calling again on the same day does NOT duplicate overdue notifications
    const second = await request(app).get("/api/notifications").set(authHeaders(empJar));
    expect(second.status).toBe(200);
    expect(second.body.data.filter((n) => n.type === "task_overdue")).toHaveLength(1);

    const notifId = first.body.data[0]._id;

    // Another user in same org cannot mark someone else's notification read (404)
    const wrongUser = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set(authHeaders(adminJar))
      .send({});
    expect(wrongUser.status).toBe(404);

    // Cross-org admin cannot read it (404)
    const wrongOrg = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set(authHeaders(otherAdminJar))
      .send({});
    expect(wrongOrg.status).toBe(404);

    // Owner marks one read, then marks all read
    const readOne = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set(authHeaders(empJar))
      .send({});
    expect(readOne.status).toBe(200);
    expect(readOne.body.data.readAt).toBeTruthy();

    const readAll = await request(app)
      .patch("/api/notifications/read-all")
      .set(authHeaders(empJar))
      .send({});
    expect(readAll.status).toBe(200);

    const after = await request(app).get("/api/notifications?unread=true").set(authHeaders(empJar));
    expect(after.status).toBe(200);
    expect(after.body.unreadCount).toBe(0);
    expect(after.body.data).toHaveLength(0);
  });
});

describe("Phase 6: Role-Scoped Analytics", () => {
  it("returns distinct, accurate DB-driven analytics for Admin, Manager, and Employee", async () => {
    const adminRes = await request(app).get("/api/analytics").set(authHeaders(adminJar));
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.role).toBe("admin");
    expect(adminRes.body.data.totalEmployees).toBe(2);
    expect(adminRes.body.data.totalDepartments).toBe(1);
    expect(adminRes.body.data.activeProjects).toBe(1);
    expect(adminRes.body.data.overdueTasks).toBe(1);

    const mgrRes = await request(app).get("/api/analytics").set(authHeaders(managerJar));
    expect(mgrRes.status).toBe(200);
    expect(mgrRes.body.data.role).toBe("manager");
    expect(mgrRes.body.data.authorizedTeamSize).toBe(1);
    expect(mgrRes.body.data.assignedProjects).toBe(1);
    expect(mgrRes.body.data.pendingTasks).toBe(1);

    const empRes = await request(app).get("/api/analytics").set(authHeaders(empJar));
    expect(empRes.status).toBe(200);
    expect(empRes.body.data.role).toBe("member");
    expect(empRes.body.data.assignedTasks).toBe(1);
    expect(empRes.body.data.overdueTasks).toBe(1);
    expect(empRes.body.data.completedTasks).toBe(0);
  });
});

describe("Phase 6: Audit Logs", () => {
  it("is Admin-only, org-isolated, append-only, and never leaks secrets", async () => {
    const empDenied = await request(app).get("/api/audit-logs").set(authHeaders(empJar));
    expect(empDenied.status).toBe(403);

    const mgrDenied = await request(app).get("/api/audit-logs").set(authHeaders(managerJar));
    expect(mgrDenied.status).toBe(403);

    const adminLogs = await request(app).get("/api/audit-logs").set(authHeaders(adminJar));
    expect(adminLogs.status).toBe(200);
    expect(adminLogs.body.data.length).toBeGreaterThanOrEqual(5);
    expect(adminLogs.body.data.every((l) => String(l.organization) === String(orgId))).toBe(true);

    const serialized = JSON.stringify(adminLogs.body.data);
    expect(serialized).not.toMatch(/Password123/);
    expect(serialized).not.toMatch(/tokenHash/i);

    // Other org admin only sees Other Org 6 logs
    const otherLogs = await request(app).get("/api/audit-logs").set(authHeaders(otherAdminJar));
    expect(otherLogs.status).toBe(200);
    expect(otherLogs.body.data.some((l) => String(l.organization) === String(orgId))).toBe(false);

    // Model enforces append-only immutability
    await expect(AuditLog.updateMany({}, { summary: "Tampered" })).rejects.toThrow(/append-only/i);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/append-only/i);
  });
});
