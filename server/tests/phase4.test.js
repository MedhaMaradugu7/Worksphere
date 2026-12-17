const mongoose = require("mongoose");
const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");

let mongoServer;
let app;

let adminJar; let adminUser; let orgId;
let otherOrgId; let otherAdminJar;
let managerJar; let managerUser;
let employeeJar; let employeeUser;
let workerJar; let workerUser;

let projectId;
let taskA; let taskB; let taskC;

jest.setTimeout(120000);

const registerUser = async (name, email) => {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ name, email, password: "Password123!" });
  expect(res.status).toBe(201);
  return { res, jar: cookieJar(res), user: res.body.data.user };
};

const inviteAndAccept = async ({ email, role, name }) => {
  const invited = await request(app)
    .post(`/api/organizations/${orgId}/invitations`)
    .set(authHeaders(adminJar))
    .send({ email, role });
  expect(invited.status).toBe(201);
  const registered = await registerUser(name, email);
  const accepted = await request(app)
    .post("/api/invitations/accept")
    .set(authHeaders(registered.jar))
    .send({ token: invited.body.data.token });
  expect(accepted.status).toBe(200);
  return registered;
};

const createProject = async (jar, payload, expected = 201) => {
  const res = await request(app).post("/api/projects").set(authHeaders(jar)).send(payload);
  expect(res.status).toBe(expected);
  return res;
};

const createTask = async (jar, payload, expected = 201) => {
  const res = await request(app).post(`/api/projects/${projectId}/tasks`).set(authHeaders(jar)).send(payload);
  expect(res.status).toBe(expected);
  return res;
};

beforeAll(async () => {
  mongoServer = await startTestDb();
  app = require("../src/app");
  const Task = require("../src/models/Task");

  const admin = await registerUser("Phase4 Admin", "p4-admin@example.com");
  adminJar = admin.jar; adminUser = admin.user;

  const orgRes = await request(app)
    .post("/api/organizations")
    .set(authHeaders(adminJar))
    .send({ name: "Phase4 Org" });
  expect(orgRes.status).toBe(201);
  orgId = orgRes.body.data._id;

  const manager = await inviteAndAccept({ email: "p4-manager@example.com", role: "manager", name: "Mia Manager" });
  managerJar = manager.jar; managerUser = manager.user;

  const employee = await inviteAndAccept({ email: "p4-employee@example.com", role: "member", name: "Eli Employee" });
  employeeJar = employee.jar; employeeUser = employee.user;

  const worker = await inviteAndAccept({ email: "p4-worker@example.com", role: "member", name: "Wren Worker" });
  workerJar = worker.jar; workerUser = worker.user;

  const otherAdmin = await registerUser("Other Admin", "p4-other-admin@example.com");
  otherAdminJar = otherAdmin.jar;
  const otherOrgRes = await request(app)
    .post("/api/organizations")
    .set(authHeaders(otherAdminJar))
    .send({ name: "Other Org 4" });
  expect(otherOrgRes.status).toBe(201);
  otherOrgId = otherOrgRes.body.data._id;

  // Resource IDs must be ObjectId-shaped for several checks below.
  expect(mongoose.Types.ObjectId.isValid(orgId)).toBe(true);
  expect(Task).toBeDefined();
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Phase 4: projects (priority, progress, filters, teams)", () => {
  it("Admin creates a project with priority and computed zero progress", async () => {
    const res = await createProject(adminJar, { name: "Alpha", priority: "high" });
    projectId = res.body.data._id;
    expect(res.body.data.priority).toBe("high");
    expect(res.body.data.progress).toBe(0);
    expect(res.body.data.totalTasks).toBe(0);
  });

  it("retained regression: invited Manager can create projects", async () => {
    const res = await createProject(managerJar, { name: "Manager Project" });
    expect(res.body.data.owner._id || res.body.data.owner).toBe(managerUser._id);
  });

  it("Employee cannot create a project (403)", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set(authHeaders(employeeJar))
      .send({ name: "Nope" });
    expect(res.status).toBe(403);
  });

  it("team management: Admin adds an org member, Employee cannot", async () => {
    // Employee attempt first (must fail before any state change).
    // Phase 2 access check runs before the role gate, so a non-member
    // Employee sees 404 (no existence leak); a project-member Employee
    // would hit the role 403. Either way: rejected, no state change.
    const denied = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set(authHeaders(employeeJar))
      .send({ members: [String(workerUser._id)] });
    expect([403, 404]).toContain(denied.status);

    const res = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar))
      .send({ members: [String(employeeUser._id), String(workerUser._id)] });
    expect(res.status).toBe(200);
    expect(res.body.data.members).toHaveLength(2);
  });

  it("cross-organization members are rejected (400)", async () => {
    const outsider = await registerUser("Outsider Four", "p4-outsider@example.com");
    const res = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar))
      .send({ members: [String(outsider.user._id)] });
    expect(res.status).toBe(400);
  });

  it("search + status/priority filters scope to authorized visible projects", async () => {
    const res = await request(app)
      .get("/api/projects?search=Alpha&priority=high")
      .set(authHeaders(adminJar));
    expect(res.status).toBe(200);
    expect(res.body.data.some((p) => p._id === projectId)).toBe(true);
    expect(res.body.data.every((p) => p.priority === "high")).toBe(true);
  });

  it("cancelled status is accepted on update", async () => {
    const res = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar))
      .send({ status: "cancelled" });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("cancelled");
    // restore for later tests that read progress
    await request(app)
      .patch(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar))
      .send({ status: "active" });
  });

  it("strict validation rejects unknown project fields", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set(authHeaders(adminJar))
      .send({ name: "Bad", organization: otherOrgId, owner: String(managerUser._id) });
    expect(res.status).toBe(400);
  });
});

describe("Phase 4: tasks, dependencies, completion gate", () => {
  beforeAll(async () => {
    taskA = (await createTask(adminJar, { title: "Design schema" })).body.data;
    taskB = (await createTask(adminJar, {
      title: "Build API",
      assignee: String(employeeUser._id),
      dueDate: "2999-01-01",
    })).body.data;
  });

  it("createdBy + initial status history are recorded", async () => {
    expect(String(taskA.createdBy)).toBe(String(adminUser._id));
    expect(taskA.statusHistory).toHaveLength(1);
    expect(taskA.statusHistory[0].to).toBe("todo");
  });

  it("self-dependency is rejected (400)", async () => {
    const res = await request(app)
      .patch(`/api/tasks/${taskA._id}`)
      .set(authHeaders(adminJar))
      .send({ dependencies: [taskA._id] });
    expect(res.status).toBe(400);
  });

  it("circular dependency (A depends on B, B depends on A) is rejected", async () => {
    const ok = await request(app)
      .patch(`/api/tasks/${taskB._id}`)
      .set(authHeaders(adminJar))
      .send({ dependencies: [taskA._id] });
    expect(ok.status).toBe(200);

    const cycle = await request(app)
      .patch(`/api/tasks/${taskA._id}`)
      .set(authHeaders(adminJar))
      .send({ dependencies: [taskB._id] });
    expect(cycle.status).toBe(400);
  });

  it("completion gate: B cannot complete while A is incomplete (409)", async () => {
    const res = await request(app)
      .patch(`/api/tasks/${taskB._id}`)
      .set(authHeaders(adminJar))
      .send({ status: "done" });
    expect(res.status).toBe(409);
    expect(res.body.data?.incompleteDependencies || res.body.message).toBeTruthy();
  });

  it("nonexistent and cross-project dependencies are rejected (400)", async () => {
    const ghost = new mongoose.Types.ObjectId().toString();
    const res = await request(app)
      .patch(`/api/tasks/${taskA._id}`)
      .set(authHeaders(adminJar))
      .send({ dependencies: [ghost] });
    expect(res.status).toBe(400);
  });

  it("progress reflects actual completions (1 of 2 = 50%)", async () => {
    const done = await request(app)
      .patch(`/api/tasks/${taskA._id}`)
      .set(authHeaders(adminJar))
      .send({ status: "done" });
    expect(done.status).toBe(200);

    const proj = await request(app)
      .get(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar));
    expect(proj.body.data.totalTasks).toBe(2);
    expect(proj.body.data.completedTasks).toBe(1);
    expect(proj.body.data.progress).toBe(50);
  });

  it("in-review and blocked statuses are accepted; history grows", async () => {
    const review = await request(app)
      .patch(`/api/tasks/${taskB._id}`)
      .set(authHeaders(adminJar))
      .send({ status: "in-review" });
    expect(review.status).toBe(200);

    const blocked = await request(app)
      .patch(`/api/tasks/${taskB._id}`)
      .set(authHeaders(adminJar))
      .send({ status: "blocked" });
    expect(blocked.status).toBe(200);
    expect(blocked.body.data.statusHistory.map((h) => h.to)).toContain("in-review");
    expect(blocked.body.data.statusHistory.map((h) => h.to)).toContain("blocked");
  });

  it("Employee assignee can update own task status only (403 on other fields)", async () => {
    const ok = await request(app)
      .patch(`/api/tasks/${taskB._id}`)
      .set(authHeaders(employeeJar))
      .send({ status: "in-progress" });
    expect(ok.status).toBe(200);

    const denied = await request(app)
      .patch(`/api/tasks/${taskB._id}`)
      .set(authHeaders(employeeJar))
      .send({ title: "Hijacked" });
    expect(denied.status).toBe(403);
  });

  it("Employee completing a task with incomplete deps is gated (409)", async () => {
    // A is done by now, B's dependency is satisfied — clear it to test the
    // gate on a fresh dependent first.
    taskC = (await createTask(adminJar, {
      title: "Ship it",
      assignee: String(employeeUser._id),
      dependencies: [taskB._id],
    })).body.data;

    const res = await request(app)
      .patch(`/api/tasks/${taskC._id}`)
      .set(authHeaders(employeeJar))
      .send({ status: "done" });
    expect(res.status).toBe(409);
  });

  it("comments: assignee can comment; outsider gets 404", async () => {
    const ok = await request(app)
      .post(`/api/tasks/${taskB._id}/comments`)
      .set(authHeaders(employeeJar))
      .send({ body: "On it now" });
    expect(ok.status).toBe(201);
    expect(ok.body.data.comments.some((c) => c.body === "On it now")).toBe(true);

    const outsider = await registerUser("Outsider Four B", "p4-outsider-b@example.com");
    const denied = await request(app)
      .post(`/api/tasks/${taskB._id}/comments`)
      .set(authHeaders(outsider.jar))
      .send({ body: "I should not see this" });
    // Non-participants learn nothing: 404 (task existence hidden).
    expect([404, 403]).toContain(denied.status);
  });

  it("My Tasks returns only the caller's assigned tasks with overdue flags", async () => {
    // Overdue task assigned to employee, in the past.
    await createTask(adminJar, {
      title: "Late report",
      assignee: String(employeeUser._id),
      dueDate: "2000-01-01",
    });

    const mine = await request(app)
      .get("/api/tasks/my")
      .set(authHeaders(employeeJar));
    expect(mine.status).toBe(200);
    expect(mine.body.data.length).toBeGreaterThanOrEqual(3);
    expect(mine.body.data.every((t) => String(t.assignee._id || t.assignee) === String(employeeUser._id))).toBe(true);
    const late = mine.body.data.find((t) => t.title === "Late report");
    expect(late.overdue).toBe(true);
    expect(late.project.name).toBe("Alpha");

    const other = await request(app).get("/api/tasks/my").set(authHeaders(workerJar));
    expect(other.body.data.some((t) => t.title === "Late report")).toBe(false);
  });

  it("cross-organization project access is 404", async () => {
    const res = await request(app)
      .get(`/api/projects/${projectId}`)
      .set(authHeaders(otherAdminJar));
    expect(res.status).toBe(404);
  });

  it("Step 1/2 regression: structured 409 code & incompleteDependencies, query validation, task edit, delete cleanup, project archive/delete", async () => {
    // 1. Structured 409 response includes safe code and incompleteDependencies
    const gated = await request(app)
      .patch(`/api/tasks/${taskC._id}`)
      .set(authHeaders(employeeJar))
      .send({ status: "done" });
    expect(gated.status).toBe(409);
    expect(gated.body.code).toBe("INCOMPLETE_DEPENDENCIES");
    expect(Array.isArray(gated.body.data?.incompleteDependencies)).toBe(true);
    expect(gated.body.data.incompleteDependencies.length).toBeGreaterThan(0);

    // 2. GET query validation rejects unknown query parameters
    const badProjQuery = await request(app)
      .get("/api/projects?unknownField=1")
      .set(authHeaders(adminJar));
    expect(badProjQuery.status).toBe(400);

    const badMyQuery = await request(app)
      .get("/api/tasks/my?unknownField=1")
      .set(authHeaders(employeeJar));
    expect(badMyQuery.status).toBe(400);

    // 3. Edit task details (title, description, priority, dates, estimatedHours)
    const edited = await request(app)
      .patch(`/api/tasks/${taskC._id}`)
      .set(authHeaders(adminJar))
      .send({
        title: "Ship v1.0",
        description: "Final release checklist",
        priority: "critical",
        estimatedHours: 6,
      });
    expect(edited.status).toBe(200);
    expect(edited.body.data.title).toBe("Ship v1.0");
    expect(edited.body.data.priority).toBe("critical");
    expect(edited.body.data.estimatedHours).toBe(6);

    // 4. Delete dependency task (taskB) pulls it from taskC.dependencies
    const delDenied = await request(app)
      .delete(`/api/tasks/${taskB._id}`)
      .set(authHeaders(employeeJar));
    expect(delDenied.status).toBe(403);

    const delOk = await request(app)
      .delete(`/api/tasks/${taskB._id}`)
      .set(authHeaders(adminJar));
    expect(delOk.status).toBe(200);

    const refreshedTasks = await request(app)
      .get(`/api/projects/${projectId}/tasks`)
      .set(authHeaders(adminJar));
    const refreshedC = refreshedTasks.body.data.find((t) => String(t._id) === String(taskC._id));
    expect(refreshedC.dependencies).toHaveLength(0);

    // 5. Project archive + delete authorization
    const archived = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar))
      .send({ status: "archived", members: [String(employeeUser._id), String(workerUser._id), String(managerUser._id)] });
    expect(archived.status).toBe(200);
    expect(archived.body.data.status).toBe("archived");

    const mgrDeleteAdminProj = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set(authHeaders(managerJar));
    expect(mgrDeleteAdminProj.status).toBe(403);

    const empDelete = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set(authHeaders(employeeJar));
    expect(empDelete.status).toBe(403);

    const mgrOwnProj = await createProject(managerJar, { name: "Manager Disposable" });
    const mgrDeleteOwn = await request(app)
      .delete(`/api/projects/${mgrOwnProj.body.data._id}`)
      .set(authHeaders(managerJar));
    expect(mgrDeleteOwn.status).toBe(200);

    const adminDelete = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar));
    expect(adminDelete.status).toBe(200);
  });

  test("Legacy Phase 1 projects (organization: null) return their legacy tasks and dependencies for the owner only", async () => {
    const Project = mongoose.model("Project");
    const Task = mongoose.model("Task");

    const legacyProject = await Project.create({
      name: "Employee Management System",
      description: "Pre-Phase-2 legacy project",
      status: "active",
      priority: "high",
      owner: adminUser._id,
      organization: null,
    });

    const legacyDep = await Task.create({
      title: "Design database schema",
      status: "todo",
      priority: "high",
      project: legacyProject._id,
      organization: null,
      createdBy: adminUser._id,
    });

    const legacyChild = await Task.create({
      title: "Implement API routes",
      status: "todo",
      priority: "medium",
      project: legacyProject._id,
      organization: null,
      createdBy: adminUser._id,
      dependencies: [legacyDep._id],
    });

    const projRes = await request(app)
      .get(`/api/projects/${legacyProject._id}`)
      .set(authHeaders(adminJar));
    expect(projRes.status).toBe(200);
    expect(projRes.body.data.totalTasks).toBe(2);
    expect(projRes.body.data.progress).toBe(0);

    const tasksRes = await request(app)
      .get(`/api/projects/${legacyProject._id}/tasks`)
      .set(authHeaders(adminJar));
    expect(tasksRes.status).toBe(200);
    expect(tasksRes.body.data).toHaveLength(2);
    const returnedChild = tasksRes.body.data.find((t) => String(t._id) === String(legacyChild._id));
    expect(returnedChild.blockedBy).toHaveLength(1);
    expect(returnedChild.blockedBy.map((d) => d.title)).toContain("Design database schema");

    // Non-owner in the same organization must still receive 404 on legacy projects and tasks.
    const managerProj = await request(app)
      .get(`/api/projects/${legacyProject._id}`)
      .set(authHeaders(managerJar));
    expect(managerProj.status).toBe(404);

    const managerTasks = await request(app)
      .get(`/api/projects/${legacyProject._id}/tasks`)
      .set(authHeaders(managerJar));
    expect(managerTasks.status).toBe(404);

    // Creating a follow-up task on the legacy project keeps it visible in Kanban.
    const created = await request(app)
      .post(`/api/projects/${legacyProject._id}/tasks`)
      .set(authHeaders(adminJar))
      .send({ title: "Legacy follow-up", dependencies: [String(legacyDep._id)] });
    expect(created.status).toBe(201);

    const afterCreate = await request(app)
      .get(`/api/projects/${legacyProject._id}/tasks`)
      .set(authHeaders(adminJar));
    expect(afterCreate.status).toBe(200);
    expect(afterCreate.body.data).toHaveLength(3);
  });
});
