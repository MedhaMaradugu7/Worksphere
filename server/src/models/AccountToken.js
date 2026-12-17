const mongoose = require("mongoose");

// Single-use, expiring account tokens (password reset + email
// verification). Only SHA-256 hashes of raw tokens are stored; the raw
// token exists solely in the emailed link. Consumption is atomic:
// findOneAndUpdate guarded by usedAt: null (see auth.controller.js).
const accountTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    purpose: { type: String, enum: ["password-reset", "email-verification"], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

accountTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.AccountToken || mongoose.model("AccountToken", accountTokenSchema);
