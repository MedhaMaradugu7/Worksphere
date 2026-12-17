const mongoose = require("mongoose");

const NOTIFICATION_TYPES = [
  "task_assigned",
  "task_status_changed",
  "task_commented",
  "task_due_soon",
  "task_overdue",
  "leave_submitted",
  "leave_approved",
  "leave_rejected",
  "leave_cancelled",
  "organization_activity",
];

const notificationSchema = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    entityType: {
      type: String,
      enum: ["task", "project", "leave", "organization", "employee", "department", "auth"],
      default: "organization",
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    link: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    dedupeKey: {
      type: String,
      default: null,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ organization: 1, recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index(
  { organization: 1, recipient: 1, dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: "string" } },
  }
);

module.exports =
  mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
