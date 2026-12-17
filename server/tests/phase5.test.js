const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");

let mongoServer;
let app;

let adminJar; let adminUser; let orgId;
let managerJar; let managerUser;
let empJar; let empUser;
let peerJar; let peerUser;
let otherAdminJar;

let managerEmpId;
let empEmpId;
let peerEmpId;
let deptId;
let projectId;

jest.setTimeout(120000);

const futureWeekdayRange = (offsetDays = 10) => {
  const start = new Date();
  start.setDate(start.getDate() + offsetDays);
  while (start.getDay() === 0 || start.getDay() === 6) {
    start.setDate(start.getDate() + 1);
  }
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  while (end.getDay() === 0 || end.getDay() === 6) {
    end.setDate(end.getDate() + 1);
  }
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
};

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

  const admin = await registerUser("P5 Admin", "p5-admin@example.com");
  adminJar = admin.jar; adminUser = admin.user;

  const orgRes = await request(app)
    .post("/api/organizations")
    .set(authHeaders(adminJar))
    .send({ name: "Phase5 Org" });
  expect(orgRes.status).toBe(201);
  orgId = orgRes.body.data._id;

  const mgr = await inviteAndAccept({ email: "p5-mgr@example.com", role: "manager", name: "P5 Manager" });
  managerJar = mgr.jar; managerUser = mgr.user;

  const emp = await inviteAndAccept({ email: "p5-emp@example.com", role: "member", name: "P5 Employee" });
  empJar = emp.jar; empUser = emp.user;

  const peer = await inviteAndAccept({ email: "p5-peer@example.com", role: "member", name: "P5 Peer" });
  peerJar = peer.jar; peerUser = peer.user;

  const other = await registerUser("P5 Other Admin", "p5-other@example.com");
  otherAdminJar = other.jar;
  await request(app).post("/api/organizations").set(authHeaders(otherAdminJar)).send({ name: "Other Org 5" });

  // Create Department
  const deptRes = await request(app)
    .post("/api/departments")
    .set(authHeaders(adminJar))
    .send({ name: "Engineering" });
  expect(deptRes.status).toBe(201);
  deptId = deptRes.body.data._id;

  // Create Employee profiles: Manager -> Employee (direct report), Peer (no manager)
  const mgrProf = await request(app)
    .post("/api/employees")
    .set(authHeaders(adminJar))
    .send({
      userId: managerUser._id,
      employeeId: "EMP100",
      fullName: "P5 Manager",
      departmentId: deptId,
      skills: ["Architecture", "Node"],
    });
  expect(mgrProf.status).toBe(201);
  managerEmpId = mgrProf.body.data._id;

  const empProf = await request(app)
    .post("/api/employees")
    .set(authHeaders(adminJar))
    .send({
      userId: empUser._id,
      employeeId: "EMP101",
      fullName: "P5 Employee",
      departmentId: deptId,
      reportingManagerId: managerEmpId,
      skills: ["React", "Node"],
    });
  expect(empProf.status).toBe(201);
  empEmpId = empProf.body.data._id;

  const peerProf = await request(app)
    .post("/api/employees")
    .set(authHeaders(adminJar))
    .send({
      userId: peerUser._id,
      employeeId: "EMP102",
      fullName: "P5 Peer",
      departmentId: deptId,
      skills: ["QA"],
    });
  expect(peerProf.status).toBe(201);
  peerEmpId = peerProf.body.data._id;

  const projRes = await request(app)
    .post("/api/projects")
    .set(authHeaders(adminJar))
    .send({ name: "Coordination Project", members: [managerUser._id, empUser._id, peerUser._id] });
  expect(projRes.status).toBe(201);
  projectId = projRes.body.data._id;
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Phase 5: Leave Management", () => {
  let empLeaveId;
  let peerLeaveId;
  const range1 = futureWeekdayRange(14);
  const range2 = futureWeekdayRange(25);

  it("rejects invalid leave dates (end before start -> 400)", async () => {
    const res = await request(app)
      .post("/api/leaves")
      .set(authHeaders(empJar))
      .send({
        leaveType: "casual",
        startDate: range1.endDate,
        endDate: range1.startDate,
        reason: "Bad dates",
      });
    expect(res.status).toBe(400);
  });

  it("employee submits leave request and overlaps are rejected (409)", async () => {
    const res = await request(app)
      .post("/api/leaves")
      .set(authHeaders(empJar))
      .send({
        leaveType: "casual",
        startDate: range1.startDate,
        endDate: range1.endDate,
        reason: "Family trip",
      });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("pending");
    expect(res.body.data.totalDays).toBeGreaterThanOrEqual(1);
    empLeaveId = res.body.data._id;

    const overlap = await request(app)
      .post("/api/leaves")
      .set(authHeaders(empJar))
      .send({
        leaveType: "sick",
        startDate: range1.startDate,
        endDate: range1.endDate,
        reason: "Overlap attempt",
      });
    expect(overlap.status).toBe(409);
  });

  it("employee lists own leave history; cannot review leaves (403)", async () => {
    const mine = await request(app).get("/api/leaves/my").set(authHeaders(empJar));
    expect(mine.status).toBe(200);
    expect(mine.body.data.some((l) => l._id === empLeaveId)).toBe(true);

    const reviewList = await request(app).get("/api/leaves/review").set(authHeaders(empJar));
    expect(reviewList.status).toBe(403);
  });

  it("manager sees direct report leave only and approves it; cannot approve non-direct-report or self", async () => {
    // Peer (not reporting to manager) submits leave
    const peerReq = await request(app)
      .post("/api/leaves")
      .set(authHeaders(peerJar))
      .send({ leaveType: "earned", startDate: range2.startDate, endDate: range2.endDate, reason: "Vacation" });
    expect(peerReq.status).toBe(201);
    peerLeaveId = peerReq.body.data._id;

    // Manager submits own leave
    const mgrOwn = await request(app)
      .post("/api/leaves")
      .set(authHeaders(managerJar))
      .send({ leaveType: "sick", startDate: range2.startDate, endDate: range2.endDate, reason: "Rest" });
    expect(mgrOwn.status).toBe(201);

    // Manager review list includes empLeaveId, excludes peerLeaveId
    const mgrQueue = await request(app).get("/api/leaves/review").set(authHeaders(managerJar));
    expect(mgrQueue.status).toBe(200);
    const ids = mgrQueue.body.data.map((l) => l._id);
    expect(ids).toContain(empLeaveId);
    expect(ids).not.toContain(peerLeaveId);

    // Self-approval blocked (403)
    const selfApprove = await request(app)
      .patch(`/api/leaves/${mgrOwn.body.data._id}/review`)
      .set(authHeaders(managerJar))
      .send({ decision: "approved" });
    expect(selfApprove.status).toBe(403);

    // Non-direct-report blocked for manager (403)
    const nonReport = await request(app)
      .patch(`/api/leaves/${peerLeaveId}/review`)
      .set(authHeaders(managerJar))
      .send({ decision: "approved" });
    expect(nonReport.status).toBe(403);

    // Direct report approved by manager
    const approved = await request(app)
      .patch(`/api/leaves/${empLeaveId}/review`)
      .set(authHeaders(managerJar))
      .send({ decision: "approved", reviewerRemarks: "Enjoy your trip" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("approved");
    expect(approved.body.data.reviewerRemarks).toBe("Enjoy your trip");

    // Repeated decision rejected (409)
    const repeat = await request(app)
      .patch(`/api/leaves/${empLeaveId}/review`)
      .set(authHeaders(adminJar))
      .send({ decision: "rejected" });
    expect(repeat.status).toBe(409);
  });

  it("admin reviews org-wide leave; cross-org access is 404", async () => {
    const crossOrg = await request(app)
      .patch(`/api/leaves/${peerLeaveId}/review`)
      .set(authHeaders(otherAdminJar))
      .send({ decision: "approved" });
    expect(crossOrg.status).toBe(404);

    const rejected = await request(app)
      .patch(`/api/leaves/${peerLeaveId}/review`)
      .set(authHeaders(adminJar))
      .send({ decision: "rejected", reviewerRemarks: "Sprint deadline" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe("rejected");
  });

  it("employee can cancel future approved leave; cannot cancel rejected leave", async () => {
    const cancelApproved = await request(app)
      .patch(`/api/leaves/${empLeaveId}/cancel`)
      .set(authHeaders(empJar))
      .send({});
    expect(cancelApproved.status).toBe(200);
    expect(cancelApproved.body.data.status).toBe("cancelled");

    const cancelRejected = await request(app)
      .patch(`/api/leaves/${peerLeaveId}/cancel`)
      .set(authHeaders(peerJar))
      .send({});
    expect(cancelRejected.status).toBe(409);
  });
});

describe("Phase 5: Availability, Workload, Conflicts & Recommendations", () => {
  const leaveRange = futureWeekdayRange(40);

  beforeAll(async () => {
    // Give empUser an approved leave in leaveRange
    const reqRes = await request(app)
      .post("/api/leaves")
      .set(authHeaders(empJar))
      .send({
        leaveType: "earned",
        startDate: leaveRange.startDate,
        endDate: leaveRange.endDate,
        reason: "Conference",
      });
    expect(reqRes.status).toBe(201);
    const appRes = await request(app)
      .patch(`/api/leaves/${reqRes.body.data._id}/review`)
      .set(authHeaders(adminJar))
      .send({ decision: "approved" });
    expect(appRes.status).toBe(200);
  });

  it("availability is date-aware (unavailable during approved leave window, available today)", async () => {
    const duringLeave = await request(app)
      .get(`/api/coordination/availability?from=${leaveRange.startDate}&to=${leaveRange.endDate}`)
      .set(authHeaders(adminJar));
    expect(duringLeave.status).toBe(200);
    const empRow = duringLeave.body.data.employees.find((e) => String(e.userId) === String(empUser._id));
    expect(empRow.available).toBe(false);

    const today = new Date().toISOString().slice(0, 10);
    const todayAvail = await request(app)
      .get(`/api/coordination/availability?date=${today}`)
      .set(authHeaders(empJar));
    expect(todayAvail.status).toBe(200);
    const empToday = todayAvail.body.data.employees.find((e) => String(e.userId) === String(empUser._id));
    expect(empToday.available).toBe(true);
  });

  it("assignment conflict checks: soft conflict warns 409 unless confirmConflicts=true; hard conflict rejects 400", async () => {
    // Assigning during approved leave triggers 409 ASSIGNMENT_CONFLICT
    const softRes = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set(authHeaders(managerJar))
      .send({
        title: "Build UI",
        assignee: empUser._id,
        startDate: leaveRange.startDate,
        dueDate: leaveRange.endDate,
        estimatedHours: 45,
      });
    expect(softRes.status).toBe(409);
    expect(softRes.body.code).toBe("ASSIGNMENT_CONFLICT");
    expect(softRes.body.data?.conflicts?.soft?.length).toBeGreaterThan(0);

    // Explicit confirmConflicts=true succeeds
    const confirmed = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set(authHeaders(managerJar))
      .send({
        title: "Build UI",
        assignee: empUser._id,
        startDate: leaveRange.startDate,
        dueDate: leaveRange.endDate,
        estimatedHours: 45,
        confirmConflicts: true,
      });
    expect(confirmed.status).toBe(201);

    // Workload dashboard detects >40h potentialConflict
    const workload = await request(app)
      .get("/api/coordination/workload")
      .set(authHeaders(managerJar));
    expect(workload.status).toBe(200);
    const empLoad = workload.body.data.employees.find((e) => String(e.userId) === String(empUser._id));
    expect(empLoad.estimatedHours).toBe(45);
    expect(empLoad.potentialConflict).toBe(true);

    // Employee cannot view workload or recommendations (403)
    const empWorkload = await request(app).get("/api/coordination/workload").set(authHeaders(empJar));
    expect(empWorkload.status).toBe(403);

    // Mark peer inactive -> hard conflict (400) even with confirmConflicts=true
    const deactivateRes = await request(app)
      .patch(`/api/employees/${peerEmpId}/employment-status`)
      .set(authHeaders(adminJar))
      .send({ employmentStatus: "inactive" });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.employmentStatus).toBe("inactive");

    const hardRes = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set(authHeaders(adminJar))
      .send({
        title: "QA pass",
        assignee: peerUser._id,
        confirmConflicts: true,
      });
    expect(hardRes.status).toBe(400);
  });

  it("deterministic employee recommendations rank available/skilled/eligible candidates ahead of overloaded/inactive", async () => {
    const recRes = await request(app)
      .get(`/api/coordination/recommendations?projectId=${projectId}&skill=Node`)
      .set(authHeaders(managerJar));
    expect(recRes.status).toBe(200);
    const list = recRes.body.data.recommendations;
    expect(list.length).toBe(3);

    const peerRec = list.find((r) => String(r.employeeId) === String(peerEmpId));
    expect(peerRec.eligible).toBe(false);
    // Inactive candidate ranks last
    expect(String(list[list.length - 1].employeeId)).toBe(String(peerEmpId));

    // Employee cannot query recommendations (403)
    const denied = await request(app).get("/api/coordination/recommendations").set(authHeaders(empJar));
    expect(denied.status).toBe(403);
  });

  it("Employee directory & details compute date-aware availability cleanly while preserving employmentStatus and leave privacy", async () => {
    const mongoose = require("mongoose");
    const LeaveRequest = mongoose.model("LeaveRequest");

    // 1. Future approved leave keeps empEmpId Available today and preserves employmentStatus="active"
    const dirBefore = await request(app).get("/api/employees").set(authHeaders(adminJar));
    expect(dirBefore.status).toBe(200);
    const empRowBefore = dirBefore.body.data.find((e) => String(e._id) === String(empEmpId));
    expect(empRowBefore.employmentStatus).toBe("active");
    expect(empRowBefore.availabilityStatus).toBe("Available");
    expect(empRowBefore.available).toBe(true);
    expect(empRowBefore.canViewLeaveDetails).toBe(true);
    expect(empRowBefore.upcomingLeave.length).toBeGreaterThanOrEqual(1);

    // Inactive peer shows Unavailable
    const peerRowBefore = dirBefore.body.data.find((e) => String(e._id) === String(peerEmpId));
    expect(peerRowBefore.employmentStatus).toBe("inactive");
    expect(peerRowBefore.availabilityStatus).toBe("Unavailable");
    expect(peerRowBefore.available).toBe(false);

    // Direct manager can see direct report's upcoming leave dates, NOT non-direct-report peer's leave details
    const mgrDir = await request(app).get("/api/employees").set(authHeaders(managerJar));
    expect(mgrDir.status).toBe(200);
    const mgrViewEmp = mgrDir.body.data.find((e) => String(e._id) === String(empEmpId));
    expect(mgrViewEmp.canViewLeaveDetails).toBe(true);
    expect(mgrViewEmp.upcomingLeave.length).toBeGreaterThanOrEqual(1);
    const mgrViewPeer = mgrDir.body.data.find((e) => String(e._id) === String(peerEmpId));
    expect(mgrViewPeer.canViewLeaveDetails).toBeUndefined();
    expect(mgrViewPeer.upcomingLeave).toBeUndefined();

    // 2. Current approved leave overlapping today shows "On Leave" without altering employmentStatus="active"
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const activeLeaveReq = await request(app)
      .post("/api/leaves")
      .set(authHeaders(empJar))
      .send({
        leaveType: "sick",
        startDate: yesterday.toISOString().slice(0, 10),
        endDate: tomorrow.toISOString().slice(0, 10),
        reason: "Medical recovery",
      });
    expect(activeLeaveReq.status).toBe(201);
    const approvedActive = await request(app)
      .patch(`/api/leaves/${activeLeaveReq.body.data._id}/review`)
      .set(authHeaders(adminJar))
      .send({ decision: "approved" });
    expect(approvedActive.status).toBe(200);

    const empDetailAdmin = await request(app).get(`/api/employees/${empEmpId}`).set(authHeaders(adminJar));
    expect(empDetailAdmin.status).toBe(200);
    expect(empDetailAdmin.body.data.employmentStatus).toBe("active");
    expect(empDetailAdmin.body.data.availabilityStatus).toBe("On Leave");
    expect(empDetailAdmin.body.data.available).toBe(false);
    expect(empDetailAdmin.body.data.currentLeave).toBeTruthy();

    // Employee viewing self sees their own current + upcoming leave dates
    const myProfile = await request(app).get("/api/employees/me-profile").set(authHeaders(empJar));
    expect(myProfile.status).toBe(200);
    expect(myProfile.body.data.availabilityStatus).toBe("On Leave");
    expect(myProfile.body.data.currentLeave).toBeTruthy();
    expect(myProfile.body.data.upcomingLeave.length).toBeGreaterThanOrEqual(1);

    // Coworker (peerJar) sees On Leave badge ONLY — leave dates/types are redacted
    const peerViewEmp = await request(app).get(`/api/employees/${empEmpId}`).set(authHeaders(peerJar));
    expect(peerViewEmp.status).toBe(200);
    expect(peerViewEmp.body.data.availabilityStatus).toBe("On Leave");
    expect(peerViewEmp.body.data.currentLeave).toBeUndefined();
    expect(peerViewEmp.body.data.upcomingLeave).toBeUndefined();

    // 3. Pending, rejected, and past approved leaves do NOT mark managerEmpId On Leave today
    const pastStart = new Date(today);
    pastStart.setDate(pastStart.getDate() - 7);
    const pastEnd = new Date(today);
    pastEnd.setDate(pastEnd.getDate() - 5);

    await LeaveRequest.create([
      {
        organization: orgId,
        employee: managerEmpId,
        user: managerUser._id,
        leaveType: "casual",
        startDate: yesterday,
        endDate: tomorrow,
        totalDays: 2,
        reason: "Pending today",
        status: "pending",
      },
      {
        organization: orgId,
        employee: managerEmpId,
        user: managerUser._id,
        leaveType: "casual",
        startDate: yesterday,
        endDate: tomorrow,
        totalDays: 2,
        reason: "Rejected today",
        status: "rejected",
      },
      {
        organization: orgId,
        employee: managerEmpId,
        user: managerUser._id,
        leaveType: "earned",
        startDate: pastStart,
        endDate: pastEnd,
        totalDays: 2,
        reason: "Ended leave",
        status: "approved",
      },
    ]);

    const mgrDetail = await request(app).get(`/api/employees/${managerEmpId}`).set(authHeaders(adminJar));
    expect(mgrDetail.status).toBe(200);
    expect(mgrDetail.body.data.employmentStatus).toBe("active");
    expect(mgrDetail.body.data.availabilityStatus).toBe("Available");
    expect(mgrDetail.body.data.available).toBe(true);
    expect(mgrDetail.body.data.currentLeave).toBeNull();
    expect(mgrDetail.body.data.upcomingLeave).toEqual([]);

    // Cross-org employee detail remains 404
    const crossOrg = await request(app).get(`/api/employees/${empEmpId}`).set(authHeaders(otherAdminJar));
    expect(crossOrg.status).toBe(404);
  });
});
