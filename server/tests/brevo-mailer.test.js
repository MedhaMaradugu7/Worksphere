const request = require("supertest");
const { cookieJar, authHeaders, startTestDb, stopTestDb } = require("./helpers");
const mailer = require("../src/utils/mailer");
const {
  buildPasswordResetTemplate,
  buildEmailVerificationTemplate,
  buildInvitationTemplate,
} = require("../src/utils/emailTemplates");

jest.setTimeout(120000);

let mongoServer;
let app;
let userJar;
let user;

beforeAll(async () => {
  mongoServer = await startTestDb();
  app = require("../src/app");

  const reg = await request(app)
    .post("/api/auth/register")
    .send({
      name: "Brevo Tester",
      email: "brevo-tester@example.com",
      password: "Str0ng!Passphrase",
    });
  expect(reg.status).toBe(201);
  user = reg.body.data.user;
  userJar = cookieJar(reg);
});

afterEach(() => {
  mailer.configureForTests(null);
  jest.restoreAllMocks();
});

afterAll(async () => {
  await stopTestDb(mongoServer);
});

describe("Brevo HTTPS transactional email integration", () => {
  it("templates escape HTML and include both WorkSphere branded HTML and plain-text alternatives", () => {
    const reset = buildPasswordResetTemplate({
      resetUrl: "https://worksphere.vercel.app/reset-password?token=abc123",
      ttlMinutes: 30,
    });
    expect(reset.html).toContain("WorkSphere");
    expect(reset.html).toContain("#172B4D");
    expect(reset.html).toContain("#0F766E");
    expect(reset.html).toContain("https://worksphere.vercel.app/reset-password?token=abc123");
    expect(reset.text).toContain("https://worksphere.vercel.app/reset-password?token=abc123");

    const verify = buildEmailVerificationTemplate({
      verifyUrl: "https://worksphere.vercel.app/verify-email?token=verify456",
      ttlHours: 24,
    });
    expect(verify.html).toContain("Verify Email Address");
    expect(verify.text).toContain("https://worksphere.vercel.app/verify-email?token=verify456");

    const invite = buildInvitationTemplate({
      organizationName: '<script>alert("xss")</script> Acme Corp',
      inviterName: "Alice & Bob",
      role: "Manager",
      inviteUrl: "https://worksphere.vercel.app/invitations/accept?token=inv789",
      expiresAt: "2026-12-25T00:00:00.000Z",
    });
    expect(invite.html).not.toContain("<script>");
    expect(invite.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(invite.html).toContain("Alice &amp; Bob");
    expect(invite.html).toContain("Accept Invitation");
    expect(invite.text).toContain("https://worksphere.vercel.app/invitations/accept?token=inv789");
  });

  it("resolveMailConfig defaults to capture in NODE_ENV=test unless overridden and respects provider precedence", () => {
    expect(mailer.resolveMailConfig().provider).toBe("capture");

    const brevoProd = mailer.resolveMailConfig({
      NODE_ENV: "production",
      isProduction: true,
      MAIL_PROVIDER: "brevo",
      BREVO_API_KEY: "xkeysib-fake",
      MAIL_FROM_EMAIL: "no-reply@worksphere.example",
      MAIL_FROM_NAME: "WorkSphere",
    });
    expect(brevoProd.provider).toBe("brevo");
    expect(brevoProd.sender.name).toBe("WorkSphere");
    expect(brevoProd.sender.email).toBe("no-reply@worksphere.example");

    const smtpPreferred = mailer.resolveMailConfig({
      NODE_ENV: "production",
      isProduction: true,
      MAIL_PROVIDER: "smtp",
      BREVO_API_KEY: "xkeysib-fake",
      SMTP_HOST: "smtp.example.com",
    });
    expect(smtpPreferred.provider).toBe("smtp");
  });

  it("delivers password reset, email verification, and organization invitation via mocked Brevo HTTPS API", async () => {
    const requests = [];
    const mockFetch = jest.fn(async (url, init) => {
      requests.push({
        url,
        method: init.method,
        headers: init.headers,
        body: JSON.parse(init.body),
      });
      return {
        ok: true,
        status: 201,
        json: async () => ({ messageId: `<msg-${requests.length}@brevo.test>` }),
      };
    });

    mailer.configureForTests({
      fetchImpl: mockFetch,
      config: {
        MAIL_PROVIDER: "brevo",
        BREVO_API_KEY: "xkeysib-test-secret-key",
        MAIL_FROM_NAME: "WorkSphere",
        MAIL_FROM_EMAIL: "no-reply@worksphere.example",
        clientBaseUrl: "https://worksphere.vercel.app",
      },
    });

    // 1. Password reset
    const forgotRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: user.email });
    expect(forgotRes.status).toBe(200);

    // 2. Email verification
    const verifyRes = await request(app)
      .post("/api/auth/verify-email/request")
      .set(authHeaders(userJar))
      .send({});
    expect(verifyRes.status).toBe(200);

    // 3. Organization invitation
    const orgRes = await request(app)
      .post("/api/organizations")
      .set(authHeaders(userJar))
      .send({ name: "Brevo Verification Org" });
    expect(orgRes.status).toBe(201);

    const inviteRes = await request(app)
      .post(`/api/organizations/${orgRes.body.data._id}/invitations`)
      .set(authHeaders(userJar))
      .send({ email: "invitee@example.com", role: "manager" });
    expect(inviteRes.status).toBe(201);

    expect(mockFetch).toHaveBeenCalledTimes(3);
    requests.forEach((reqItem) => {
      expect(reqItem.url).toBe("https://api.brevo.com/v3/smtp/email");
      expect(reqItem.method).toBe("POST");
      expect(reqItem.headers["api-key"]).toBe("xkeysib-test-secret-key");
      expect(reqItem.headers["content-type"]).toBe("application/json");
      expect(reqItem.body.sender).toEqual({
        name: "WorkSphere",
        email: "no-reply@worksphere.example",
      });
      expect(reqItem.body.htmlContent).toContain("WorkSphere");
      expect(reqItem.body.textContent).toBeTruthy();
    });

    expect(requests[0].body.to).toEqual([{ email: "brevo-tester@example.com" }]);
    expect(requests[0].body.subject).toMatch(/reset/i);
    expect(requests[0].body.htmlContent).toContain("/reset-password?token=");

    expect(requests[1].body.to).toEqual([{ email: "brevo-tester@example.com" }]);
    expect(requests[1].body.subject).toMatch(/verify/i);
    expect(requests[1].body.htmlContent).toContain("/verify-email?token=");

    expect(requests[2].body.to).toEqual([{ email: "invitee@example.com" }]);
    expect(requests[2].body.subject).toContain("Brevo Verification Org");
    expect(requests[2].body.htmlContent).toContain("/invitations/accept?token=");
  });

  it("handles Brevo API errors and timeouts gracefully without leaking API keys or tokens", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    // Case A: Non-2xx response from Brevo API
    const failingFetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ code: "unauthorized", message: "Invalid key" }),
    }));
    const apiErrRes = await mailer.sendViaBrevo(
      {
        to: "victim@example.com",
        subject: "Reset your WorkSphere password",
        text: "https://worksphere.vercel.app/reset-password?token=RAW_SECRET_RESET_TOKEN",
        html: "<p>https://worksphere.vercel.app/reset-password?token=RAW_SECRET_RESET_TOKEN</p>",
      },
      {
        brevoFetch: failingFetch,
        BREVO_API_KEY: "xkeysib-never-log-this-secret",
        MAIL_FROM_EMAIL: "no-reply@worksphere.example",
        MAIL_FROM_NAME: "WorkSphere",
      }
    );
    expect(apiErrRes).toEqual({
      delivered: false,
      provider: "brevo",
      reason: "brevo-api-error",
      status: 401,
    });

    // Case B: Timeout / AbortError
    const abortErr = new Error("The operation was aborted");
    abortErr.name = "AbortError";
    const timeoutFetch = jest.fn(async () => {
      throw abortErr;
    });
    const timeoutRes = await mailer.sendViaBrevo(
      {
        to: "victim@example.com",
        subject: "Verify your WorkSphere email",
        text: "https://worksphere.vercel.app/verify-email?token=RAW_VERIFY_SECRET",
      },
      {
        brevoFetch: timeoutFetch,
        BREVO_API_KEY: "xkeysib-never-log-this-secret",
        MAIL_FROM_EMAIL: "no-reply@worksphere.example",
        MAIL_FROM_NAME: "WorkSphere",
      }
    );
    expect(timeoutRes).toEqual({
      delivered: false,
      provider: "brevo",
      reason: "brevo-timeout",
    });

    // Case C: Missing config fails soft
    const missingCfg = await mailer.sendViaBrevo(
      { to: "victim@example.com", subject: "Test", text: "Hello" },
      { BREVO_API_KEY: "", MAIL_FROM_EMAIL: "" }
    );
    expect(missingCfg).toEqual({
      delivered: false,
      provider: "brevo",
      reason: "brevo-not-configured",
    });

    const logged = errorSpy.mock.calls.map((args) => args.join(" ")).join("\n");
    expect(logged).not.toContain("xkeysib-never-log-this-secret");
    expect(logged).not.toContain("RAW_SECRET_RESET_TOKEN");
    expect(logged).not.toContain("RAW_VERIFY_SECRET");
  });

  it("production clientBaseUrl prefers deployed Vercel origin over localhost and endpoints survive Brevo 502", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevClientUrls = process.env.CLIENT_URLS;
    let isolatedEnv;
    try {
      process.env.NODE_ENV = "production";
      process.env.CLIENT_URLS = "http://localhost:5173,https://worksphere.vercel.app/";
      jest.isolateModules(() => {
        isolatedEnv = require("../src/config/env");
      });
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevClientUrls === undefined) delete process.env.CLIENT_URLS;
      else process.env.CLIENT_URLS = prevClientUrls;
    }
    expect(isolatedEnv.clientBaseUrl).toBe("https://worksphere.vercel.app");

    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const downFetch = jest.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => ({ message: "Bad Gateway" }),
    }));
    mailer.configureForTests({
      fetchImpl: downFetch,
      config: {
        MAIL_PROVIDER: "brevo",
        BREVO_API_KEY: "xkeysib-prod-secret",
        MAIL_FROM_NAME: "WorkSphere",
        MAIL_FROM_EMAIL: "no-reply@worksphere.example",
      },
    });

    const orgRes = await request(app)
      .post("/api/organizations")
      .set(authHeaders(userJar))
      .send({ name: "Resilient Org" });
    expect(orgRes.status).toBe(201);

    const invRes = await request(app)
      .post(`/api/organizations/${orgRes.body.data._id}/invitations`)
      .set(authHeaders(userJar))
      .send({ email: "resilient-invite@example.com", role: "member" });
    expect(invRes.status).toBe(201);
    expect(invRes.body.data.inviteUrl).toContain("/invitations/accept?token=");

    const forgotRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: user.email });
    expect(forgotRes.status).toBe(200);

    const logged = errorSpy.mock.calls.map((args) => args.join(" ")).join("\n");
    expect(logged).not.toContain("xkeysib-prod-secret");
    expect(logged).not.toContain(invRes.body.data.token);
  });
});
