const mongoose = require("mongoose");
const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");
const { validateCreateEmployee, schemas } = require("../src/middleware/validate");

let mongoServer;
let app;

let adminJar;
let adminUser;
let orgId;
let otherOrgId;
let otherAdminJar;

let managerJar;
let managerUser;
let employeeJar;
let employeeUser;
let workerJar;
let workerUser;
let outsiderJar;

let engineeringId;
let productId;
let otherEngineeringId;

let adminEmployeeId;
let managerEmployeeId;
let employeeEmployeeId;
let workerEmployeeId;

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

const createProfile = async (jar, payload, expected = 201) => {
  const res = await request(app)
    .post("/api/employees")
    .set(authHeaders(jar))
    .send(payload);
  expect(res.status).toBe(expected);
  return res;
};

const createDepartment = async (jar, payload, expected = 201) => {
  const res = await request(app)
    .post("/api/departments")
    .set(authHeaders(jar))
    .send(payload);
  expect(res.status).toBe(expected);
  return res;
};

jest.setTimeout(120000);

beforeAll(async () => {
  mongoServer = await startTestDb();
  app = require("../src/app");

  const admin = await registerUser("Phase3 Admin", "p3-admin@example.com");
  adminJar = admin.jar;
  adminUser = admin.user;

  const orgRes = await request(app)
    .post("/api/organizations")
    .set(authHeaders(adminJar))
    .send({ name: "TechNova Solutions" });
  expect(orgRes.status).toBe(201);
  orgId = orgRes.body.data._id;

  const manager = await inviteAndAccept({ email: "p3-manager@example.com", role: "manager", name: "Maya Manager" });
  managerJar = manager.jar;
  managerUser = manager.user;

  const employee = await inviteAndAccept({ email: "p3-employee@example.com", role: "member", name: "Evan Employee" });
  employeeJar = employee.jar;
  employeeUser = employee.user;

  const worker = await inviteAndAccept({ email: "p3-worker@example.com", role: "member", name: "Wren Worker" });
  workerJar = worker.jar;
  workerUser = worker.user;

  const outsider = await registerUser("Outside User", "p3-outside@example.com");
  outsiderJar = outsider.jar;

  const otherAdmin = await registerUser("Other Admin", "p3-other-admin@example.com");
  otherAdminJar = otherAdmin.jar;
  const otherOrgRes = await request(app)
    .post("/api/organizations")
    .set(authHeaders(otherAdminJar))
    .send({ name: "Other Org" });
  expect(otherOrgRes.status).toBe(201);
  otherOrgId = otherOrgRes.body.data._id;
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Phase 3 employee profiles", () => {
  it("Admin can create an employee profile for an existing active member", async () => {
    const res = await createProfile(adminJar, {
      userId: adminUser._id,
      employeeId: "EMP001",
      fullName: "Phase3 Admin",
      designation: "Chief Executive",
      employmentType: "full-time",
      employmentStatus: "active",
      skills: ["leadership"],
    });
    adminEmployeeId = res.body.data._id;
    expect(res.body.data.employeeId).toBe("EMP001");
    expect(res.body.data.user._id).toBe(adminUser._id);
    expect(String(res.body.data.organization)).toBe(String(orgId));
    expect(res.body.data.role).toBeUndefined();
    expect(res.body.data.password).toBeUndefined();
  });

  it("rejects duplicate employee IDs within the same organization (409)", async () => {
    const res = await request(app)
      .post("/api/employees")
      .set(authHeaders(adminJar))
      .send({
        userId: managerUser._id,
        employeeId: "EMP001",
        fullName: "Duplicate ID",
      });
    expect(res.status).toBe(409);
  });

  it("rejects a second profile for the same user in the same organization (409)", async () => {
    const res = await request(app)
      .post("/api/employees")
      .set(authHeaders(adminJar))
      .send({
        userId: adminUser._id,
        employeeId: "EMP999",
        fullName: "Duplicate Profile",
      });
    expect(res.status).toBe(409);
  });

  it("rejects profiles for users who are not active organization members", async () => {
    const res = await request(app)
      .post("/api/employees")
      .set(authHeaders(adminJar))
      .send({
        userId: outsiderJar ? (await request(app).get("/api/auth/me").set("Cookie", outsiderJar)).body.data.user._id : adminUser._id,
        employeeId: "EMP404",
        fullName: "Outsider Profile",
      });
    expect(res.status).toBe(400);
  });

  it("Manager and Employee cannot create employee profiles (403)", async () => {
    const managerAttempt = await request(app)
      .post("/api/employees")
      .set(authHeaders(managerJar))
      .send({ userId: managerUser._id, employeeId: "EMP002", fullName: "Manager Attempt" });
    expect(managerAttempt.status).toBe(403);

    const employeeAttempt = await request(app)
      .post("/api/employees")
      .set(authHeaders(employeeJar))
      .send({ userId: employeeUser._id, employeeId: "EMP003", fullName: "Employee Attempt" });
    expect(employeeAttempt.status).toBe(403);
  });

  it("creates Manager, Employee, and Worker profiles", async () => {
    const managerProfile = await createProfile(adminJar, {
      userId: managerUser._id,
      employeeId: "EMP002",
      fullName: "Maya Manager",
      designation: "Engineering Manager",
      employmentType: "full-time",
    });
    managerEmployeeId = managerProfile.body.data._id;

    const employeeProfile = await createProfile(adminJar, {
      userId: employeeUser._id,
      employeeId: "EMP003",
      fullName: "Evan Employee",
      designation: "Software Engineer",
      skills: ["React", "Node.js"],
      phoneNumber: "+1-555-0100",
    });
    employeeEmployeeId = employeeProfile.body.data._id;

    const workerProfile = await createProfile(adminJar, {
      userId: workerUser._id,
      employeeId: "EMP004",
      fullName: "Wren Worker",
      designation: "QA Engineer",
      skills: ["Testing"],
    });
    workerEmployeeId = workerProfile.body.data._id;
  });

  it("allows the same user to have a separate profile in another organization", async () => {
    // The other organization's Admin first needs an active membership for
    // the shared user. Invite adminUser into Other Org as a member, accept,
    // then create a second profile there.
    const invited = await request(app)
      .post(`/api/organizations/${otherOrgId}/invitations`)
      .set(authHeaders(otherAdminJar))
      .send({ email: adminUser.email, role: "member" });
    expect(invited.status).toBe(201);

    const accepted = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(adminJar))
      .send({ token: invited.body.data.token });
    expect(accepted.status).toBe(200);

    const created = await request(app)
      .post("/api/employees")
      .set(authHeaders(otherAdminJar))
      .send({ userId: adminUser._id, employeeId: "OTH001", fullName: "Phase3 Admin Elsewhere" });
    expect(created.status).toBe(201);
    expect(String(created.body.data.organization)).toBe(String(otherOrgId));

    // Switch the primary admin back to TechNova for the remainder of the suite.
    const back = await request(app)
      .post("/api/organizations/switch")
      .set(authHeaders(adminJar))
      .send({ organizationId: orgId });
    expect(back.status).toBe(200);
  });

  it("lists, searches, filters, and paginates the employee directory", async () => {
    const all = await request(app).get("/api/employees").set("Cookie", adminJar);
    expect(all.status).toBe(200);
    expect(all.body.data.length).toBeGreaterThanOrEqual(4);
    expect(all.body.pagination.total).toBeGreaterThanOrEqual(4);

    const searched = await request(app)
      .get("/api/employees?search=Evan")
      .set("Cookie", adminJar);
    expect(searched.body.data).toHaveLength(1);
    expect(searched.body.data[0].fullName).toBe("Evan Employee");

    const byStatus = await request(app)
      .get("/api/employees?employmentStatus=active")
      .set("Cookie", adminJar);
    expect(byStatus.body.data.every((e) => e.employmentStatus === "active")).toBe(true);

    const byType = await request(app)
      .get("/api/employees?employmentType=full-time")
      .set("Cookie", adminJar);
    expect(byType.body.data.every((e) => e.employmentType === "full-time")).toBe(true);

    const bySkill = await request(app)
      .get("/api/employees?skill=React")
      .set("Cookie", adminJar);
    expect(bySkill.body.data.map((e) => e.fullName)).toContain("Evan Employee");

    const pageOne = await request(app)
      .get("/api/employees?page=1&limit=2")
      .set("Cookie", adminJar);
    expect(pageOne.body.data).toHaveLength(2);
    expect(pageOne.body.pagination.page).toBe(1);
    expect(pageOne.body.pagination.pages).toBeGreaterThanOrEqual(2);
  });

  it("Admin can update permitted employee fields; Employee cannot update another profile", async () => {
    const updated = await request(app)
      .patch(`/api/employees/${employeeEmployeeId}`)
      .set(authHeaders(adminJar))
      .send({ designation: "Senior Software Engineer", skills: ["React", "Node.js", "MongoDB"] });
    expect(updated.status).toBe(200);
    expect(updated.body.data.designation).toBe("Senior Software Engineer");

    const denied = await request(app)
      .patch(`/api/employees/${managerEmployeeId}`)
      .set(authHeaders(employeeJar))
      .send({ designation: "Hijacked" });
    expect(denied.status).toBe(403);
  });

  it("my-profile is 404 before a profile exists and works after creation", async () => {
    const fresh = await inviteAndAccept({ email: "p3-noprofile@example.com", role: "member", name: "No Profile" });
    const missing = await request(app).get("/api/employees/me-profile").set("Cookie", fresh.jar);
    expect(missing.status).toBe(404);

    const own = await request(app).get("/api/employees/me-profile").set("Cookie", employeeJar);
    expect(own.status).toBe(200);
    expect(own.body.data._id).toBe(employeeEmployeeId);
  });

  it("employees can update only phone, skills, and profile information on their own profile", async () => {
    const ok = await request(app)
      .patch("/api/employees/me-profile")
      .set(authHeaders(employeeJar))
      .send({ phoneNumber: "+1-555-0199", skills: ["React", "TypeScript"], profileInfo: "Updated bio" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.phoneNumber).toBe("+1-555-0199");
    expect(ok.body.data.skills).toContain("TypeScript");

    const forbidden = await request(app)
      .patch("/api/employees/me-profile")
      .set(authHeaders(employeeJar))
      .send({ designation: "Chief Everything" });
    expect(forbidden.status).toBe(400);

    const forbiddenStatus = await request(app)
      .patch("/api/employees/me-profile")
      .set(authHeaders(employeeJar))
      .send({ employmentStatus: "inactive" });
    expect(forbiddenStatus.status).toBe(400);
  });
});

describe("Phase 3 departments", () => {
  it("Admin can create departments and counts are computed accurately", async () => {
    const engineering = await createDepartment(adminJar, { name: "Engineering", description: "Product engineering" });
    engineeringId = engineering.body.data._id;
    expect(engineering.body.data.employeeCount).toBe(0);

    const product = await createDepartment(adminJar, { name: "Product", description: "Product management" });
    productId = product.body.data._id;

    const list = await request(app).get("/api/departments").set("Cookie", adminJar);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
  });

  it("rejects duplicate department names within the same organization (409)", async () => {
    const res = await request(app)
      .post("/api/departments")
      .set(authHeaders(adminJar))
      .send({ name: "engineering" });
    expect(res.status).toBe(409);
  });

  it("allows the same department name in a different organization", async () => {
    const other = await createDepartment(otherAdminJar, { name: "Engineering" });
    otherEngineeringId = other.body.data._id;
    expect(other.body.data.name).toBe("Engineering");
  });

  it("Manager and Employee cannot create, update, or delete departments (403)", async () => {
    const managerCreate = await request(app)
      .post("/api/departments")
      .set(authHeaders(managerJar))
      .send({ name: "Manager Department" });
    expect(managerCreate.status).toBe(403);

    const employeeCreate = await request(app)
      .post("/api/departments")
      .set(authHeaders(employeeJar))
      .send({ name: "Employee Department" });
    expect(employeeCreate.status).toBe(403);

    const managerUpdate = await request(app)
      .patch(`/api/departments/${engineeringId}`)
      .set(authHeaders(managerJar))
      .send({ description: "Nope" });
    expect(managerUpdate.status).toBe(403);

    const managerDelete = await request(app)
      .delete(`/api/departments/${productId}`)
      .set(authHeaders(managerJar));
    expect(managerDelete.status).toBe(403);
  });

  it("Admin can update department information and reject renamed duplicates", async () => {
    const updated = await request(app)
      .patch(`/api/departments/${engineeringId}`)
      .set(authHeaders(adminJar))
      .send({ description: "Engineering and platform" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.description).toBe("Engineering and platform");

    const duplicate = await request(app)
      .patch(`/api/departments/${productId}`)
      .set(authHeaders(adminJar))
      .send({ name: "Engineering" });
    expect(duplicate.status).toBe(409);
  });

  it("searches departments by name", async () => {
    const res = await request(app).get("/api/departments?search=prod").set("Cookie", employeeJar);
    expect(res.status).toBe(200);
    expect(res.body.data.map((d) => d.name)).toEqual(["Product"]);
  });

  it("transfers employees between departments and maintains computed counts", async () => {
    const moveManager = await request(app)
      .patch(`/api/employees/${managerEmployeeId}/transfer`)
      .set(authHeaders(adminJar))
      .send({ departmentId: engineeringId });
    expect(moveManager.status).toBe(200);

    await request(app)
      .patch(`/api/employees/${employeeEmployeeId}/transfer`)
      .set(authHeaders(adminJar))
      .send({ departmentId: engineeringId });
    await request(app)
      .patch(`/api/employees/${workerEmployeeId}/transfer`)
      .set(authHeaders(adminJar))
      .send({ departmentId: productId });

    const engineering = await request(app).get(`/api/departments/${engineeringId}`).set("Cookie", adminJar);
    expect(engineering.body.data.employeeCount).toBe(2);

    const members = await request(app).get(`/api/departments/${engineeringId}/members`).set("Cookie", managerJar);
    expect(members.status).toBe(200);
    expect(members.body.data.map((m) => m.fullName).sort()).toEqual(["Evan Employee", "Maya Manager"]);

    const denied = await request(app)
      .patch(`/api/employees/${workerEmployeeId}/transfer`)
      .set(authHeaders(managerJar))
      .send({ departmentId: engineeringId });
    expect(denied.status).toBe(403);
  });

  it("department heads must be active members of the same department; heading grants no Admin role", async () => {
    const wrongDepartment = await request(app)
      .patch(`/api/departments/${engineeringId}/head`)
      .set(authHeaders(adminJar))
      .send({ departmentHeadId: workerEmployeeId });
    expect(wrongDepartment.status).toBe(400);

    const ok = await request(app)
      .patch(`/api/departments/${engineeringId}/head`)
      .set(authHeaders(adminJar))
      .send({ departmentHeadId: managerEmployeeId });
    expect(ok.status).toBe(200);
    expect(String(ok.body.data.departmentHead._id || ok.body.data.departmentHead)).toBe(String(managerEmployeeId));

    // Maya is department head but remains a Manager, not an Admin.
    const me = await request(app).get("/api/auth/me").set("Cookie", managerJar);
    expect(me.body.data.activeOrganization.role).toBe("manager");
    const dish = await request(app).post("/api/departments").set(authHeaders(managerJar)).send({ name: "Still Not Admin" });
    expect(dish.status).toBe(403);
  });

  it("prevents unsafe deletion and allows deletion of an empty department", async () => {
    const unsafe = await request(app)
      .delete(`/api/departments/${engineeringId}`)
      .set(authHeaders(adminJar));
    expect(unsafe.status).toBe(409);

    const empty = await createDepartment(adminJar, { name: "Temporary" });
    const removed = await request(app)
      .delete(`/api/departments/${empty.body.data._id}`)
      .set(authHeaders(adminJar));
    expect(removed.status).toBe(200);

    const gone = await request(app).get(`/api/departments/${empty.body.data._id}`).set("Cookie", adminJar);
    expect(gone.status).toBe(404);
  });

  it("cross-organization department access and transfers are rejected", async () => {
    const read = await request(app).get(`/api/departments/${otherEngineeringId}`).set("Cookie", adminJar);
    expect(read.status).toBe(404);

    const transfer = await request(app)
      .patch(`/api/employees/${employeeEmployeeId}/transfer`)
      .set(authHeaders(adminJar))
      .send({ departmentId: otherEngineeringId });
    expect(transfer.status).toBe(400);
  });
});

describe("Phase 3 reporting hierarchy", () => {
  it("Admin can assign a valid reporting manager and retrieve hierarchy data", async () => {
    const assign = await request(app)
      .patch(`/api/employees/${employeeEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: managerEmployeeId });
    expect(assign.status).toBe(200);
    expect(String(assign.body.data.reportingManagerId._id || assign.body.data.reportingManagerId)).toBe(String(managerEmployeeId));

    const myManager = await request(app).get("/api/reporting/my-manager").set("Cookie", employeeJar);
    expect(myManager.status).toBe(200);
    expect(myManager.body.data.fullName).toBe("Maya Manager");

    const reports = await request(app).get(`/api/employees/${managerEmployeeId}/direct-reports`).set("Cookie", adminJar);
    expect(reports.status).toBe(200);
    expect(reports.body.data.map((r) => r.fullName)).toContain("Evan Employee");

    const aliasReports = await request(app).get(`/api/reporting/direct-reports/${managerEmployeeId}`).set("Cookie", managerJar);
    expect(aliasReports.status).toBe(200);
  });

  it("rejects self-reporting", async () => {
    const res = await request(app)
      .patch(`/api/employees/${managerEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: managerEmployeeId });
    expect(res.status).toBe(400);
  });

  it("rejects direct and indirect circular reporting", async () => {
    const direct = await request(app)
      .patch(`/api/employees/${managerEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: employeeEmployeeId });
    expect(direct.status).toBe(400);

    const workerUnderEmployee = await request(app)
      .patch(`/api/employees/${workerEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: employeeEmployeeId });
    expect(workerUnderEmployee.status).toBe(200);

    const indirect = await request(app)
      .patch(`/api/employees/${managerEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: workerEmployeeId });
    expect(indirect.status).toBe(400);
  });

  it("rejects cross-organization and nonexistent reporting managers", async () => {
    const Employee = require("../src/models/Employee");
    const otherProfile = await Employee.findOne({ organization: otherOrgId });
    expect(otherProfile).toBeTruthy();

    const crossOrg = await request(app)
      .patch(`/api/employees/${workerEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: otherProfile._id });
    expect(crossOrg.status).toBe(400);

    const missing = await request(app)
      .patch(`/api/employees/${workerEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: "507f1f77bcf86cd799439011" });
    expect(missing.status).toBe(400);
  });

  it("rejects inactive reporting managers and deactivation with direct reports", async () => {
    const inactive = await request(app)
      .patch(`/api/employees/${workerEmployeeId}/employment-status`)
      .set(authHeaders(adminJar))
      .send({ employmentStatus: "inactive" });
    expect(inactive.status).toBe(200);

    const assignInactive = await request(app)
      .patch(`/api/employees/${employeeEmployeeId}/reporting-manager`)
      .set(authHeaders(adminJar))
      .send({ reportingManagerId: workerEmployeeId });
    expect(assignInactive.status).toBe(400);

    const blockedDeactivation = await request(app)
      .patch(`/api/employees/${managerEmployeeId}/employment-status`)
      .set(authHeaders(adminJar))
      .send({ employmentStatus: "inactive" });
    expect(blockedDeactivation.status).toBe(409);
  });

  it("Managers and Employees cannot assign reporting managers (403)", async () => {
    const managerAttempt = await request(app)
      .patch(`/api/employees/${employeeEmployeeId}/reporting-manager`)
      .set(authHeaders(managerJar))
      .send({ reportingManagerId: adminEmployeeId });
    expect(managerAttempt.status).toBe(403);

    const employeeAttempt = await request(app)
      .patch(`/api/employees/${workerEmployeeId}/reporting-manager`)
      .set(authHeaders(employeeJar))
      .send({ reportingManagerId: managerEmployeeId });
    expect(employeeAttempt.status).toBe(403);
  });

  it("an Employee can view only their own direct reports through the hierarchy endpoint", async () => {
    const ownReports = await request(app).get(`/api/employees/${employeeEmployeeId}/direct-reports`).set("Cookie", employeeJar);
    expect(ownReports.status).toBe(200);
    expect(ownReports.body.data.map((r) => r.fullName)).toContain("Wren Worker");

    const otherReports = await request(app).get(`/api/employees/${managerEmployeeId}/direct-reports`).set("Cookie", employeeJar);
    expect(otherReports.status).toBe(403);
  });
});

describe("Phase 3 security, RBAC, and workforce stats", () => {
  it("cross-organization employee reads behave as 404", async () => {
    const res = await request(app).get(`/api/employees/${adminEmployeeId}`).set("Cookie", otherAdminJar);
    expect(res.status).toBe(404);
  });

  it("unauthorized fields are rejected by strict validation", async () => {
    const res = await request(app)
      .post("/api/employees")
      .set(authHeaders(adminJar))
      .send({
        userId: managerUser._id,
        employeeId: "EMP777",
        fullName: "Forged",
        role: "admin",
        organization: orgId,
      });
    expect(res.status).toBe(400);

    const profile = await request(app)
      .patch("/api/employees/me-profile")
      .set(authHeaders(employeeJar))
      .send({ skills: ["React"], role: "admin" });
    expect(profile.status).toBe(400);
  });

  it("employee directory responses do not expose credentials or tokens", async () => {
    const res = await request(app).get("/api/employees").set("Cookie", adminJar);
    const raw = JSON.stringify(res.body);
    expect(raw).not.toMatch(/password/i);
    expect(raw).not.toMatch(/refresh_token/i);
    expect(raw).not.toMatch(/eyJ/);
    expect(res.body.data[0].user.password).toBeUndefined();
  });

  it("Employee directory data is redacted for private fields", async () => {
    const own = await request(app).get("/api/employees/me-profile").set("Cookie", employeeJar);
    expect(own.body.data.phoneNumber).toBe("+1-555-0199");

    const other = await request(app).get(`/api/employees/${employeeEmployeeId}`).set("Cookie", workerJar);
    expect(other.status).toBe(200);
    expect(other.body.data.phoneNumber).toBeUndefined();
    expect(other.body.data.profileInfo).toBeUndefined();
  });

  it("workforce statistics use real organization data", async () => {
    const res = await request(app).get("/api/reporting/stats").set("Cookie", adminJar);
    expect(res.status).toBe(200);
    expect(res.body.data.totalEmployees).toBeGreaterThanOrEqual(4);
    expect(res.body.data.totalDepartments).toBe(2);
    expect(res.body.data.inactiveEmployees).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(res.body.data.departmentDistribution)).toBe(true);
    const engineering = res.body.data.departmentDistribution.find((d) => d.departmentName === "Engineering");
    expect(engineering.count).toBe(2);
  });

  it("organization switching changes workforce scope", async () => {
    const statsBefore = await request(app).get("/api/reporting/stats").set("Cookie", otherAdminJar);
    expect(statsBefore.body.data.totalDepartments).toBe(1);

    const employees = await request(app).get("/api/employees").set("Cookie", otherAdminJar);
    expect(employees.body.data.every((e) => String(e.organization) === String(otherOrgId))).toBe(true);
    expect(employees.body.data.some((e) => e.employeeId === "EMP001")).toBe(false);
  });

  it("retains the invited-Manager project creation regression", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set(authHeaders(managerJar))
      .send({ name: "Manager Phase 3 Project" });
    expect(res.status).toBe(201);
    expect(String(res.body.data.organization)).toBe(String(orgId));
  });
});
