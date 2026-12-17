const AuditLog = require("../models/AuditLog");

const SENSITIVE_KEY_RE = /(password|token|secret|hash|cookie|authorization|otp|reseturl|verifyurl|inviteurl)/i;

function sanitizeMetadata(value, depth = 0) {
  if (value == null || depth > 3) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      const cleaned = sanitizeMetadata(v, depth + 1);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  }
  return String(value);
}

async function recordAudit({
  organizationId = null,
  actor = null,
  action,
  entityType,
  entityId = null,
  summary,
  metadata = {},
  req = null,
}) {
  try {
    return await AuditLog.create({
      organization: organizationId || null,
      actor: actor?._id || actor || null,
      actorEmail: actor?.email || "",
      action,
      entityType,
      entityId: entityId ? String(entityId) : null,
      summary: String(summary || action).slice(0, 500),
      metadata: sanitizeMetadata(metadata) || {},
      ip: req?.ip || "",
      userAgent: req?.headers?.["user-agent"]?.slice(0, 256) || "",
    });
  } catch (error) {
    console.error("[audit] failed to record audit log:", error.message);
    return null;
  }
}

async function listAuditLogs(req, query = {}) {
  const organizationId = req.organization._id;
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 25));
  const skip = (page - 1) * limit;

  const filter = { organization: organizationId };
  if (query.action) filter.action = query.action;
  if (query.entityType) filter.entityType = query.entityType;
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = new Date(query.from);
    if (query.to) {
      const toDate = new Date(query.to);
      toDate.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = toDate;
    }
  }
  if (query.search) {
    const regex = new RegExp(String(query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ summary: regex }, { action: regex }, { actorEmail: regex }, { entityType: regex }];
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .populate("actor", "name email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return {
    logs,
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

module.exports = {
  recordAudit,
  listAuditLogs,
  sanitizeMetadata,
};
