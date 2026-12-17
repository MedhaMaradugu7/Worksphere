const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
  },
  { timestamps: true }
);

const statusHistorySchema = new mongoose.Schema(
  {
    from: { type: String, default: null },
    to: { type: String, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, "Task title is required"], trim: true },
    description: { type: String, trim: true, default: "" },
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: [true, "Project is required"], index: true },
    // Phase 2: denormalised from the parent project at creation so
    // organization scoping never needs a join. Server-set only.
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      index: true,
      default: null,
    },
    // Phase 4 fields (all additive; legacy documents remain valid).
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: {
      type: String,
      // Backward-compatible: Phase 1-3 values todo/in-progress/done keep
      // their meaning; in-review and blocked added in Phase 4. "done" is
      // the terminal-complete value everywhere (progress, dependencies).
      enum: ["todo", "in-progress", "in-review", "blocked", "done"],
      default: "todo",
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    startDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    estimatedHours: { type: Number, default: null, min: 0, max: 10000 },
    // Task IDs this task depends on. Same-project/same-org membership and
    // acyclicity are enforced in services/taskService.js.
    dependencies: [{ type: mongoose.Schema.Types.ObjectId, ref: "Task" }],
    comments: { type: [commentSchema], default: [] },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  { timestamps: true }
);

taskSchema.index({ organization: 1, assignee: 1, status: 1 });
taskSchema.index({ organization: 1, dueDate: 1 });

module.exports = mongoose.models.Task || mongoose.model("Task", taskSchema);
