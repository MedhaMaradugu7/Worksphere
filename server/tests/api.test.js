const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");

let mongoServer;
let app;
let jar;

jest.setTimeout(120000);

beforeAll(async () => {
  mongoServer = await startTestDb();
  app = require("../src/app");
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Health check", () => {
  it("GET /api/health returns 200", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it("unknown route returns 404 shape", async () => {
    const res = await request(app).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

// Phase 1 regression, adapted to the Phase 2 cookie flow:
// register issues access+refresh+CSRF cookies (no token in the body),
// /me restores the session, org creation grants admin, and the creator
// can create/manage projects and tasks inside their organization.
describe("Phase 1 regression (Phase 2 auth flow)", () => {
  it("registers a user and sets auth cookies, without tokens in the body", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test User",
        email: "test@example.com",
        password: "Password123!",
      });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe("test@example.com");
    // No privilege material in the body.
    expect(res.body.data.user.role).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/eyJ/); // no JWTs in body
    expect(res.headers["set-cookie"].join(" ")).toMatch(/access_token=/);
    expect(res.headers["set-cookie"].join(" ")).toMatch(/refresh_token=/);
    expect(res.headers["set-cookie"].join(" ")).toMatch(/csrf_token=/);
    jar = cookieJar(res);
  });

  it("GET /api/auth/me with cookies returns the user (no organization yet)", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Cookie", jar);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe("test@example.com");
    expect(res.body.data.hasOrganization).toBe(false);
  });

  it("GET /api/auth/me without cookies returns 401", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("creates an organization and becomes its admin, then manages a project/task", async () => {
    const orgRes = await request(app)
      .post("/api/organizations")
      .set(authHeaders(jar))
      .send({ name: "Regression Org" });
    expect(orgRes.status).toBe(201);
    expect(orgRes.body.data.role).toBe("admin");

    const projectRes = await request(app)
      .post("/api/projects")
      .set(authHeaders(jar))
      .send({ name: "Regression Project" });
    expect(projectRes.status).toBe(201);
    const projectId = projectRes.body.data._id;
    expect(String(projectRes.body.data.organization)).toBe(String(orgRes.body.data._id));

    const taskRes = await request(app)
      .post(`/api/projects/${projectId}/tasks`)
      .set(authHeaders(jar))
      .send({ title: "Regression Task" });
    expect(taskRes.status).toBe(201);
    expect(taskRes.body.data.title).toBe("Regression Task");
  });

  it("logout revokes the session: refresh afterwards returns 401", async () => {
    const res = await request(app)
      .post("/api/auth/logout")
      .set(authHeaders(jar));
    expect(res.status).toBe(200);

    const refreshRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", jar);
    expect(refreshRes.status).toBe(401);
  });
});
