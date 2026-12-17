const mongoose = require("mongoose");

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Project name is required"], trim: true },
    description: { type: String, trim: true, default: "" },
    status: {
      type: String,
      // Phase 4 adds "cancelled"; all Phase 2 values preserved.
      enum: ["planning", "active", "on-hold", "completed", "archived", "cancelled"],
      default: "planning",
    },
    // Phase 4: project priority (additive; legacy documents default to medium on read).
    priority: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    // Phase 2: every project belongs to exactly one organization. Set
    // server-side at creation; not required in the schema yet so legacy
    // Atlas documents (pre-migration) remain readable until backfilled.
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      index: true,
      default: null,
    },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    startDate: { type: Date },
    endDate: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.models.Project || mongoose.model("Project", projectSchema);
