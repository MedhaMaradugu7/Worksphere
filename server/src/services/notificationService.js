const Notification = require("../models/Notification");
const Task = require("../models/Task");

const createError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const dayKey = (date = new Date()) => new Date(date).toISOString().slice(0, 10);

async function createNotification({
  organizationId,
  recipientId,
  actorId = null,
  type,
  title,
  message,
  entityType = "organization",
  entityId = null,
  link = "",
  dedupeKey = null,
  skipSelf = true,
}) {
  if (!organizationId || !recipientId) return null;
  if (skipSelf && actorId && String(recipientId) === String(actorId)) {
    return null;
  }

  if (dedupeKey) {
    try {
      return await Notification.findOneAndUpdate(
        { organization: organizationId, recipient: recipientId, dedupeKey },
        {
          $setOnInsert: {
            organization: organizationId,
            recipient: recipientId,
            actor: actorId,
            type,
            title,
            message,
            entityType,
            entityId,
            link,
            dedupeKey,
            readAt: null,
          },
        },
        { upsert: true, new: true }
      );
    } catch (error) {
      if (error.code === 11000) {
        return Notification.findOne({
          organization: organizationId,
          recipient: recipientId,
          dedupeKey,
        });
      }
      throw error;
    }
  }

  return Notification.create({
    organization: organizationId,
    recipient: recipientId,
    actor: actorId,
    type,
    title,
    message,
    entityType,
    entityId,
    link,
    dedupeKey: null,
  });
}

async function notifySafe(payload) {
  try {
    return await createNotification(payload);
  } catch (error) {
    console.error("[notification] failed:", error.message);
    return null;
  }
}

async function notifyManySafe(recipients, buildPayload) {
  const unique = [...new Set((recipients || []).filter(Boolean).map(String))];
  await Promise.all(
    unique.map((recipientId) => notifySafe(buildPayload(recipientId)))
  );
}

/**
 * Generates organization-scoped upcoming (within 48h) and overdue task
 * deadline notifications for a user, deduplicated per task per calendar day.
 */
async function syncDeadlineNotifications(organizationId, userId) {
  if (!organizationId || !userId) return;
  const now = new Date();
  const upcomingCutoff = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const today = dayKey(now);

  const openTasks = await Task.find({
    organization: organizationId,
    assignee: userId,
    status: { $ne: "done" },
    dueDate: { $ne: null, $lte: upcomingCutoff },
  }).select("_id title project dueDate");

  await Promise.all(
    openTasks.map((task) => {
      const due = new Date(task.dueDate);
      const isOverdue = due < now;
      return notifySafe({
        organizationId,
        recipientId: userId,
        type: isOverdue ? "task_overdue" : "task_due_soon",
        title: isOverdue ? "Task overdue" : "Upcoming task deadline",
        message: isOverdue
          ? `"${task.title}" was due on ${dayKey(due)}.`
          : `"${task.title}" is due on ${dayKey(due)}.`,
        entityType: "task",
        entityId: task._id,
        link: task.project ? `/projects/${task.project}` : "/my-tasks",
        dedupeKey: `${isOverdue ? "task_overdue" : "task_due_soon"}:${task._id}:${today}`,
        skipSelf: false,
      });
    })
  );
}

async function listNotifications(req, query = {}) {
  const organizationId = req.organization._id;
  const userId = req.user._id;

  await syncDeadlineNotifications(organizationId, userId);

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = { organization: organizationId, recipient: userId };
  if (query.unread === "true") filter.readAt = null;
  else if (query.unread === "false") filter.readAt = { $ne: null };

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .populate("actor", "name email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({
      organization: organizationId,
      recipient: userId,
      readAt: null,
    }),
  ]);

  return {
    notifications: items,
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function markNotificationRead(req, notificationId) {
  const notification = await Notification.findOne({
    _id: notificationId,
    organization: req.organization._id,
    recipient: req.user._id,
  });
  if (!notification) {
    throw createError(404, "Notification not found");
  }
  if (!notification.readAt) {
    notification.readAt = new Date();
    await notification.save();
  }
  return notification;
}

async function markAllNotificationsRead(req) {
  const result = await Notification.updateMany(
    {
      organization: req.organization._id,
      recipient: req.user._id,
      readAt: null,
    },
    { $set: { readAt: new Date() } }
  );
  return { modifiedCount: result.modifiedCount ?? 0 };
}

module.exports = {
  createNotification,
  notifySafe,
  notifyManySafe,
  syncDeadlineNotifications,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
