const mongoose = require("mongoose");
const { isOrgRole } = require("../utils/permissions");

const organizationMembershipSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    role: {
      type: String,
      enum: ["admin", "manager", "member"],
      default: "member",
      validate: {
        validator: (v) => isOrgRole(v),
        message: "Invalid organization role",
      },
    },
    status: { type: String, enum: ["active", "invited", "suspended"], default: "active" },
  },
  { timestamps: true }
);

organizationMembershipSchema.index({ user: 1, organization: 1 }, { unique: true });
organizationMembershipSchema.index({ organization: 1, role: 1 });

const Membership = mongoose.model("OrganizationMembership", organizationMembershipSchema);

Membership.countActiveAdmins = function countActiveAdmins(organizationId) {
  return this.countDocuments({ organization: organizationId, role: "admin", status: "active" });
};

Membership.findActive = function findActive(userId, organizationId) {
  return this.findOne({ user: userId, organization: organizationId, status: "active" });
};

module.exports = Membership;
