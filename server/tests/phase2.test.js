const mongoose = require("mongoose");
const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");

let mongoServer;
let app;

let adminJar;
let adminUser;
let orgId;
let memberJar;
let memberUser;
let outsiderJar;

jest.setTimeout(120000);

const registerUser = async (name, email) => {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ name, email, password: "Password123!" });
  return { res, jar: cookieJar(res), user: res.body.data?.user };
};

beforeAll(async () => {
  mongoServer = await startTestDb();
  app = require("../src/app");
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Authentication", () => {
  it("registers without privileges; a role in the body is rejected (no self-promotion)", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Sneaky",
        email: "sneaky@example.com",
        password: "Password123!",
        role: "admin",
      });
    expect(res.status).toBe(400);
  });

  it("login with wrong password returns the generic 401", async () => {
    await registerUser("Login User", "login@example.com");
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@example.com", password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/invalid email or password/i);
  });

  it("login for an unknown email returns the same generic 401", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "Password123!" });
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/invalid email or password/i);
  });

  it("refresh without a refresh cookie returns 401", async () => {
    const res = await request(app).post("/api/auth/refresh").send({});
    expect(res.status).toBe(401);
  });

  it("refresh rotates: the old refresh token cannot be replayed and the family is revoked", async () => {
    const { jar } = await registerUser("Rotator", "rotator@example.com");

    const first = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", jar)
      .send({});
    expect(first.status).toBe(200);
    const rotatedJar = cookieJar(first);
    expect(rotatedJar).not.toBe(jar);

    // Replay the pre-rotation token -> reuse detected.
    const replay = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", jar)
      .send({});
    expect(replay.status).toBe(401);

    // Family revoked: even the rotated token is now dead.
    const afterRevoke = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", rotatedJar)
      .send({});
    expect(afterRevoke.status).toBe(401);
  });

  it("concurrent refreshes with the same cookie cannot mint competing valid chains", async () => {
    const { jar } = await registerUser("Concurrent", "concurrent@example.com");

    const attempts = await Promise.all([
      request(app).post("/api/auth/refresh").set("Cookie", jar).send({}),
      request(app).post("/api/auth/refresh").set("Cookie", jar).send({}),
      request(app).post("/api/auth/refresh").set("Cookie", jar).send({}),
    ]);

    const successes = attempts.filter((res) => res.status === 200);
    const failures = attempts.filter((res) => res.status === 401);

    // Atomic claim: at most one request may consume the presented token.
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(2);

    // The losers' reuse signal revokes the family (including the winner's
    // successor), so the browser cannot retain a divergent valid chain.
    const winnerJar = cookieJar(successes[0]);
    const afterFamilyRevoke = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", winnerJar)
      .send({});
    expect(afterFamilyRevoke.status).toBe(401);
  });

  it("logout invalidates the refresh session", async () => {
    const { jar } = await registerUser("Logger", "logger@example.com");
    const out = await request(app).post("/api/auth/logout").set(authHeaders(jar));
    expect(out.status).toBe(200);

    const res = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", jar)
      .send({});
    expect(res.status).toBe(401);
  });
});

describe("Organizations & memberships", () => {
  beforeAll(async () => {
    const admin = await registerUser("Org Admin", "admin@example.com");
    adminJar = admin.jar;
    adminUser = admin.user;

    const orgRes = await request(app)
      .post("/api/organizations")
      .set(authHeaders(adminJar))
      .send({ name: "Acme Corp" });
    expect(orgRes.status).toBe(201);
    orgId = orgRes.body.data._id;

    // Outsider with no membership anywhere.
    const outsider = await registerUser("Outsider", "outsider@example.com");
    outsiderJar = outsider.jar;
  });

  it("creator receives administrator permissions (/me shows admin + active org)", async () => {
    const res = await request(app).get("/api/auth/me").set("Cookie", adminJar);
    expect(res.status).toBe(200);
    expect(res.body.data.activeOrganization._id).toBeTruthy();
    expect(res.body.data.activeOrganization.role).toBe("admin");
    expect(res.body.data.organizations).toHaveLength(1);
  });

  it("organization slugs are unique", async () => {
    const res = await request(app)
      .post("/api/organizations")
      .set(authHeaders(adminJar))
      .send({ name: "Acme Corp" });
    expect(res.status).toBe(201);
    expect(res.body.data.slug).not.toBe("acme-corp");
    expect(res.body.data.slug).toMatch(/^acme-corp-\d+$/);

    // Creating an org makes it active; switch back so the rest of the
    // suite operates on the first organization.
    const back = await request(app)
      .post("/api/organizations/switch")
      .set(authHeaders(adminJar))
      .send({ organizationId: orgId });
    expect(back.status).toBe(200);
  });

  it("non-member cannot view the organization (404, no enumeration)", async () => {
    const res = await request(app)
      .get(`/api/organizations/${orgId}`)
      .set("Cookie", outsiderJar);
    expect(res.status).toBe(404);
  });

  it("switching to a non-member organization is rejected", async () => {
    const res = await request(app)
      .post("/api/organizations/switch")
      .set(authHeaders(outsiderJar))
      .send({ organizationId: orgId });
    expect([403, 404]).toContain(res.status);
  });

  it("only admins can update organization settings", async () => {
    // Admin succeeds.
    const ok = await request(app)
      .patch(`/api/organizations/${orgId}`)
      .set(authHeaders(adminJar))
      .send({ name: "Acme Corporation" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.name).toBe("Acme Corporation");

    // Outsider is not even a member -> 404.
    const denied = await request(app)
      .patch(`/api/organizations/${orgId}`)
      .set(authHeaders(outsiderJar))
      .send({ name: "Hacked" });
    expect(denied.status).toBe(404);
  });
});

describe("Invitations", () => {
  let invitationToken;
  let invitationId;

  beforeAll(async () => {
    const res = await request(app)
      .post(`/api/organizations/${orgId}/invitations`)
      .set(authHeaders(adminJar))
      .send({ email: "employee@example.com", role: "member" });
    expect(res.status).toBe(201);
    invitationToken = res.body.data.token;
    invitationId = res.body.data._id;
    expect(invitationToken).toBeTruthy();
    expect(res.body.data.inviteUrl).toContain("/invitations/accept?token=");
  });

  it("stores only a hash: the DB document never contains the raw token", async () => {
    const Invitation = require("../src/models/Invitation");
    const doc = await Invitation.findById(invitationId);
    expect(doc.tokenHash).not.toBe(invitationToken);
    expect(doc.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("lists invitations without token material", async () => {
    const res = await request(app)
      .get(`/api/organizations/${orgId}/invitations`)
      .set("Cookie", adminJar);
    expect(res.status).toBe(200);
    const found = res.body.data.find((i) => i._id === invitationId);
    expect(found).toBeTruthy();
    expect(found.token).toBeUndefined();
  });

  it("preview exposes only safe metadata (org name, role, expiry)", async () => {
    const res = await request(app).get(`/api/invitations/${invitationToken}/preview`);
    expect(res.status).toBe(200);
    expect(res.body.data.organizationName).toBeTruthy();
    expect(res.body.data.role).toBe("member");
    expect(res.body.data.tokenHash).toBeUndefined();
  });

  it("rejects acceptance by a different email (403)", async () => {
    const res = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(outsiderJar))
      .send({ token: invitationToken });
    expect(res.status).toBe(403);
  });

  it("accepts with the matching email and grants the invitation role", async () => {
    const employee = await registerUser("Employee One", "employee@example.com");
    memberJar = employee.jar;
    memberUser = employee.user;

    const res = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(memberJar))
      .send({ token: invitationToken });
    expect(res.status).toBe(200);
    expect(res.body.data.organization.role).toBe("member");
  });

  it("rejects reuse of an accepted invitation (400)", async () => {
    const res = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(memberJar))
      .send({ token: invitationToken });
    expect(res.status).toBe(400);
  });

  it("members cannot create invitations (403)", async () => {
    const res = await request(app)
      .post(`/api/organizations/${orgId}/invitations`)
      .set(authHeaders(memberJar))
      .send({ email: "another@example.com", role: "member" });
    expect(res.status).toBe(403);
  });

  it("expired invitations are rejected (410)", async () => {
    const Invitation = require("../src/models/Invitation");
    const created = await request(app)
      .post(`/api/organizations/${orgId}/invitations`)
      .set(authHeaders(adminJar))
      .send({ email: "late@example.com", role: "manager" });
    expect(created.status).toBe(201);

    await Invitation.findByIdAndUpdate(created.body.data._id, {
      expiresAt: new Date(Date.now() - 1000),
    });

    const late = await registerUser("Late Joiner", "late@example.com");
    const res = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(late.jar))
      .send({ token: created.body.data.token });
    expect(res.status).toBe(410);
  });

  it("revoked invitations cannot be accepted", async () => {
    const created = await request(app)
      .post(`/api/organizations/${orgId}/invitations`)
      .set(authHeaders(adminJar))
      .send({ email: "revoked@example.com", role: "member" });
    expect(created.status).toBe(201);

    const revoke = await request(app)
      .delete(`/api/organizations/${orgId}/invitations/${created.body.data._id}`)
      .set(authHeaders(adminJar));
    expect(revoke.status).toBe(200);

    const revokedUser = await registerUser("Revoked User", "revoked@example.com");
    const res = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(revokedUser.jar))
      .send({ token: created.body.data.token });
    expect(res.status).toBe(400);
  });
});

describe("RBAC & organization isolation (projects/tasks)", () => {
  let projectId;
  let taskId;

  beforeAll(async () => {
    const created = await request(app)
      .post("/api/projects")
      .set(authHeaders(adminJar))
      .send({ name: "Isolation Project" });
    expect(created.status).toBe(201);
    projectId = created.body.data._id;
    expect(String(created.body.data.organization)).toBe(String(orgId));

    const task = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set(authHeaders(adminJar))
      .send({ title: "Assignable Task", assignee: memberUser._id });
    expect(task.status).toBe(201);
    taskId = task.body.data._id;
  });

  it("Employees (member role) cannot create projects (403)", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set(authHeaders(memberJar))
      .send({ name: "Employee Project" });
    expect(res.status).toBe(403);
  });

  it("Employees cannot delete projects (403)", async () => {
    const res = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set(authHeaders(memberJar));
    expect(res.status).toBe(403);
  });

  it("a client-supplied organization field is rejected (400, strict schema)", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set(authHeaders(adminJar))
      .send({ name: "Forged Org Project", organization: orgId });
    expect(res.status).toBe(400);
  });

  it("cross-organization user cannot be added as a project member (400)", async () => {
    // outsiderJar belongs to a user with no membership in this org.
    const outsiderMe = await request(app).get("/api/auth/me").set("Cookie", outsiderJar);
    const outsiderId = outsiderMe.body.data.user._id;

    const res = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set(authHeaders(adminJar))
      .send({ members: [outsiderId] });
    expect(res.status).toBe(400);
  });

  it("cross-organization user cannot be assigned to a task (400)", async () => {
    const outsiderMe = await request(app).get("/api/auth/me").set("Cookie", outsiderJar);
    const outsiderId = outsiderMe.body.data.user._id;

    const res = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set(authHeaders(adminJar))
      .send({ title: "Bad Assignment", assignee: outsiderId });
    expect(res.status).toBe(400);
  });

  it("outsider cannot read the project (404)", async () => {
    const res = await request(app)
      .get(`/api/projects/${projectId}`)
      .set("Cookie", outsiderJar);
    expect([403, 404]).toContain(res.status);
  });

  it("Employee can update only the status of their assigned task", async () => {
    const ok = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set(authHeaders(memberJar))
      .send({ status: "in-progress" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe("in-progress");

    const forbiddenField = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set(authHeaders(memberJar))
      .send({ status: "done", title: "Retitled By Employee" });
    expect(forbiddenField.status).toBe(403);
  });

  it("member cannot change their own role (escalation blocked)", async () => {
    const res = await request(app)
      .patch(`/api/organizations/${orgId}/members/${memberUser._id}`)
      .set(authHeaders(memberJar))
      .send({ role: "admin" });
    expect(res.status).toBe(403);
  });

  it("last administrator cannot be demoted or removed (409)", async () => {
    // admin@example.com is the only admin of Acme Corp at this point.
    const demote = await request(app)
      .patch(`/api/organizations/${orgId}/members/${adminUser._id}`)
      .set(authHeaders(adminJar))
      .send({ role: "member" });
    expect(demote.status).toBe(409);

    const remove = await request(app)
      .delete(`/api/organizations/${orgId}/members/${adminUser._id}`)
      .set(authHeaders(adminJar));
    expect(remove.status).toBe(409);
  });

  it("requests without an organization are rejected (403 NO_ACTIVE_ORGANIZATION)", async () => {
    const res = await request(app)
      .get("/api/projects")
      .set("Cookie", outsiderJar);
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/organization/i);
  });
});

describe("CSRF protection", () => {
  it("mutating request without X-CSRF-Token is rejected (403)", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set("Cookie", adminJar) // cookies present, header missing
      .send({ name: "No CSRF Header" });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/csrf/i);
  });

  it("mutating request with the CSRF header succeeds", async () => {
    const res = await request(app)
      .post("/api/projects")
      .set(authHeaders(adminJar))
      .send({ name: "With CSRF Header" });
    expect(res.status).toBe(201);
  });

  it("safe methods (GET) do not require the CSRF header", async () => {
    const res = await request(app).get("/api/projects").set("Cookie", adminJar);
    expect(res.status).toBe(200);
  });
});

describe("Legacy migration dry-run (seeded in-memory data)", () => {
  it("builds a proposal without creating organizations or assigning reviewers", async () => {
    const User = require("../src/models/User");
    const Project = require("../src/models/Project");
    const Organization = require("../src/models/Organization");
    const { buildPlan } = require("../src/scripts/migrate-orgs");

    // Seed Phase-1-shaped legacy documents (no organization refs).
    const owner = await User.create({
      name: "Legacy Owner",
      email: "legacy-owner@example.com",
      password: "Password123!",
    });
    const pureMember = await User.create({
      name: "Legacy Member",
      email: "legacy-member@example.com",
      password: "Password123!",
    });
    const coOwner = await User.create({
      name: "Legacy Co-Owner",
      email: "legacy-coowner@example.com",
      password: "Password123!",
    });

    await Project.create({
      name: "Legacy Project A",
      owner: owner._id,
      members: [pureMember._id, coOwner._id],
    });
    await Project.create({
      name: "Legacy Project B",
      owner: coOwner._id,
      members: [],
    });

    const orgsBefore = await Organization.countDocuments();
    const plan = await buildPlan();
    const orgsAfter = await Organization.countDocuments();
    expect(orgsAfter).toBe(orgsBefore); // dry-run plan creation changes nothing

    const proposal = plan.proposals.find((p) => String(p.ownerId) === String(owner._id));
    expect(proposal).toBeTruthy();
    expect(proposal.memberUserIds).toContain(String(pureMember._id));
    expect(proposal.reviewUserIds).toContain(String(coOwner._id));

    const flagged = plan.flaggedReview.find((f) => f.userId === String(coOwner._id));
    expect(flagged).toBeTruthy();
  });
});
