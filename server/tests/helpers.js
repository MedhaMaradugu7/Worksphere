const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");

/**
 * Shared test helpers for WorkSphere suites.
 * Auth is cookie-based with double-submit CSRF: every authenticated
 * mutating request must echo the csrf_token cookie in X-CSRF-Token.
 */

const DEFAULT_MONGOMS_LAUNCH_TIMEOUT_MS = 60000;

async function startTestDb() {
  process.env.NODE_ENV = "test";
  const mongoServer = await MongoMemoryServer.create({
    instance: { launchTimeout: DEFAULT_MONGOMS_LAUNCH_TIMEOUT_MS },
  });
  await mongoose.connect(mongoServer.getUri());
  return mongoServer;
}

async function stopTestDb(mongoServer) {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
  }
}

// Extract both cookies from a login/register/refresh response.
function cookieJar(res) {
  const cookies = res.headers["set-cookie"] || [];
  return cookies.map((c) => c.split(";")[0]).join("; ");
}

function csrfFromJar(jar) {
  const match = String(jar).match(/csrf_token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function authHeaders(jar) {
  const csrf = csrfFromJar(jar);
  const headers = { Cookie: jar };
  if (csrf) headers["X-CSRF-Token"] = csrf;
  return headers;
}

module.exports = {
  DEFAULT_MONGOMS_LAUNCH_TIMEOUT_MS,
  startTestDb,
  stopTestDb,
  cookieJar,
  csrfFromJar,
  authHeaders,
};
