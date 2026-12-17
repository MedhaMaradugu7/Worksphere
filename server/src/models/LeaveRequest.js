const mongoose = require("mongoose");

const reviewHistorySchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    decision: { type: String, enum: ["approved", "rejected", "cancelled"], required: true },
    reviewerRemarks: { type: String, default: "" },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Phase 5 leave request. `user` is the requesting user's id (denormalized
// from the employee profile for fast "mine" queries); `employee` is the
// Employee profile ref. Overlap prevention (pending/approved ranges per
// employee) is enforced in services/leaveService.js.
const leaveRequestSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    leaveType: {
      type: String,
      enum: ["casual", "sick", "earned", "emergency", "other"],
      required: true,
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    // Server-computed business days (Mon-Fri) inclusive; no payroll math.
    totalDays: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "cancelled"],
      default: "pending",
      index: true,
    },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewerRemarks: { type: String, default: "" },
    reviewHistory: { type: [reviewHistorySchema], default: [] },
  },
  { timestamps: true }
);

leaveRequestSchema.index({ organization: 1, user: 1, status: 1 });
leaveRequestSchema.index({ organization: 1, startDate: 1, endDate: 1 });

module.exports = mongoose.models.LeaveRequest || mongoose.model("LeaveRequest", leaveRequestSchema);
