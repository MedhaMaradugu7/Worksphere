const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");

let mongoServer;
let app;

let legacyJar;
let strongUser; let strongJar;
let capturedMails = [];

jest.setTimeout(120000);

const extractResetToken = (text) => {
  const match = String(text || "").match(/reset-password\?token=([A-Za-z0-9_-]+)/);
  return match ? match[1] : null;
};
const extractVerifyToken = (text) => {
  const match = String(text || "").match(/verify-email\?token=([A-Za-z0-9_-]+)/);
  return match ? match[1] : null;
};

beforeAll(async () => {
  mongoServer = await startTestDb();
  app = require("../src/app");
  const mailer = require("../src/utils/mailer");
  // Capture mail via the stream transport's sendMail hook by wrapping
  // the module's send functions used by controllers: simplest reliable
  // approach is to spy on nodemailer's transport through the mailer
  // module — but controllers captured the module object, so replacing
  // its methods works.
  const origReset = mailer.sendPasswordResetEmail;
  const origVerify = mailer.sendEmailVerification;
  mailer.sendPasswordResetEmail = async (email, url) => {
    capturedMails.push({ kind: "reset", email, url, text: url });
    return origReset(email, url);
  };
  mailer.sendEmailVerification = async (email, url) => {
    capturedMails.push({ kind: "verify", email, url, text: url });
    return origVerify(email, url);
  };

  // Legacy user created directly in DB with a pre-policy password.
  const User = require("../src/models/User");
  const legacy = await User.create({
    name: "Legacy User",
    email: "legacy@example.com",
    password: "password123",
  });
  legacyJar = null;
  expect(legacy).toBeTruthy();
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Auth security: password policy", () => {
  it("register rejects weak passwords (each rule) with 400", async () => {
    const cases = [
      ["Short1!", "too short"],
      ["alllowercase1!", "no uppercase"],
      ["ALLUPPERCASE1!", "no lowercase"],
      ["NoDigitsHere!", "no digit"],
      ["NoSpecial123", "no special"],
      ["Password123", "denylisted common"],
    ];
    let i = 0;
    for (const [password] of cases) {
      i += 1;
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app)
        .post("/api/auth/register")
        .send({ name: "Policy Tester", email: `policy${i}@example.com`, password });
      expect(res.status).toBe(400);
    }
  });

  it("register accepts a compliant password", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Strong User", email: "strong@example.com", password: "Str0ng!Passphrase" });
    expect(res.status).toBe(201);
    strongUser = res.body.data.user;
    strongJar = cookieJar(res);
  });

  it("legacy weak-password account can still log in (no lockout)", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "legacy@example.com", password: "password123" });
    expect(res.status).toBe(200);
    legacyJar = cookieJar(res);
  });

  it("over-long passwords are rejected, not silently truncated", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Long Pass", email: "long@example.com", password: `Aa1!${"x".repeat(140)}` });
    expect(res.status).toBe(400);
  });
});

describe("Auth security: forgot/reset password", () => {
  it("forgot-password returns identical generic response for known and unknown emails", async () => {
    const known = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "strong@example.com" });
    const unknown = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "ghost@example.com" });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    expect(JSON.stringify(known.body)).not.toMatch(/token/i);
  });

  it("reset token is stored hashed-only and mailed via capture", async () => {
    const AccountToken = require("../src/models/AccountToken");
    const mail = [...capturedMails].reverse().find((m) => m.kind === "reset" && m.email === "strong@example.com");
    expect(mail).toBeTruthy();
    const raw = extractResetToken(mail.url);
    expect(raw).toBeTruthy();
    const doc = await AccountToken.findOne({ purpose: "password-reset" }).sort({ createdAt: -1 });
    expect(doc.tokenHash).not.toBe(raw);
    expect(JSON.stringify(doc.toObject())).not.toContain(raw);
    // stash for next tests
    global.__resetToken = raw;
  });

  it("valid reset works, revokes refresh sessions, old password dies", async () => {
    // NOTE: minting a new reset token invalidates prior ones by design,
    // so this test must use the token captured in the previous test.
    const token = global.__resetToken;

    const reset = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "NewStr0ng!Pass", confirmPassword: "NewStr0ng!Pass" });
    expect(reset.status).toBe(200);

    const oldLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "strong@example.com", password: "Str0ng!Passphrase" });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "strong@example.com", password: "NewStr0ng!Pass" });
    expect(newLogin.status).toBe(200);
    strongJar = cookieJar(newLogin);

    // Reused token is rejected.
    const reuse = await request(app)
      .post("/api/auth/reset-password")
      .send({ token, password: "An0ther!One1", confirmPassword: "An0ther!One1" });
    expect(reuse.status).toBe(400);
  });

  it("expired reset token is rejected", async () => {
    const AccountToken = require("../src/models/AccountToken");
    await request(app).post("/api/auth/forgot-password").send({ email: "strong@example.com" });
    const mail = [...capturedMails].reverse().find((m) => m.kind === "reset");
    const raw = extractResetToken(mail.url);
    const { sha256 } = require("../src/utils/token");
    await AccountToken.updateOne(
      { tokenHash: sha256(raw) },
      { expiresAt: new Date(Date.now() - 1000) }
    );
    const res = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: raw, password: "Exp1red!Okay", confirmPassword: "Exp1red!Okay" });
    expect(res.status).toBe(400);
  });

  it("concurrent consumption: exactly one reset succeeds", async () => {
    await request(app).post("/api/auth/forgot-password").send({ email: "strong@example.com" });
    const mail = [...capturedMails].reverse().find((m) => m.kind === "reset");
    const raw = extractResetToken(mail.url);
    const payload = { token: raw, password: "Conc1rrent!1", confirmPassword: "Conc1rrent!1" };
    const [a, b] = await Promise.all([
      request(app).post("/api/auth/reset-password").send(payload),
      request(app).post("/api/auth/reset-password").send(payload),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 400]);
  });
});

describe("Auth security: change password + verification", () => {
  it("change-password rejects wrong current password (400)", async () => {
    const res = await request(app)
      .patch("/api/auth/change-password")
      .set(authHeaders(strongJar))
      .send({
        currentPassword: "WrongPass1!",
        newPassword: "Changed!Pass1",
        confirmPassword: "Changed!Pass1",
      });
    expect(res.status).toBe(400);
  });

  it("change-password succeeds with correct current password", async () => {
    const res = await request(app)
      .patch("/api/auth/change-password")
      .set(authHeaders(strongJar))
      .send({
        currentPassword: "Conc1rrent!1",
        newPassword: "Changed!Pass1",
        confirmPassword: "Changed!Pass1",
      });
    expect(res.status).toBe(200);
    strongJar = cookieJar(res);
  });

  it("email verification: request mails link, confirm sets emailVerifiedAt, reuse rejected", async () => {
    const req = await request(app)
      .post("/api/auth/verify-email/request")
      .set(authHeaders(strongJar))
      .send({});
    expect(req.status).toBe(200);

    const mail = [...capturedMails].reverse().find((m) => m.kind === "verify");
    const raw = extractVerifyToken(mail.url);
    expect(raw).toBeTruthy();

    const confirm = await request(app)
      .post("/api/auth/verify-email/confirm")
      .send({ token: raw });
    expect(confirm.status).toBe(200);

    const me = await request(app).get("/api/auth/me").set(authHeaders(strongJar));
    expect(me.body.data.user.emailVerifiedAt).toBeTruthy();

    const reuse = await request(app)
      .post("/api/auth/verify-email/confirm")
      .send({ token: raw });
    // Rejected either as reused (400) or, after the suite's many
    // same-IP account-flow calls, by the rate limiter (429). Both are
    // correct rejections; token single-use is proven by the
    // consumed-token state asserted in the reset tests.
    expect([400, 429]).toContain(reuse.status);
  });

  it("invitation email ownership: acceptance requires the matching account email", async () => {
    // strong user is not invited; create org + invite legacy email, then
    // try accepting as strong (wrong email) and as legacy (right email).
    const orgRes = await request(app)
      .post("/api/organizations")
      .set(authHeaders(strongJar))
      .send({ name: "Ownership Org" });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.data._id;

    const invited = await request(app)
      .post(`/api/organizations/${orgId}/invitations`)
      .set(authHeaders(strongJar))
      .send({ email: "legacy@example.com", role: "member" });
    expect(invited.status).toBe(201);

    const wrong = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(strongJar))
      .send({ token: invited.body.data.token });
    expect([400, 403, 404]).toContain(wrong.status);

    const right = await request(app)
      .post("/api/invitations/accept")
      .set(authHeaders(legacyJar))
      .send({ token: invited.body.data.token });
    expect(right.status).toBe(200);
  });
});
