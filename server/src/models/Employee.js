const mongoose = require("mongoose");

const employeeSchema = new mongoose.Schema(
  {
    // Business identifier supplied by an administrator. Unique per
    // organization through the compound index below (not globally).
    employeeId: {
      type: String,
      required: [true, "Employee ID is required"],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9][A-Z0-9-]{2,19}$/, "Employee ID must be 3-20 characters: letters, digits, or hyphens"],
    },
    // The existing WorkSphere user account. The profile never creates,
    // replaces, or elevates an authentication identity.
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },
    fullName: { type: String, required: [true, "Full name is required"], trim: true, maxlength: 160 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    designation: { type: String, trim: true, maxlength: 120, default: "" },
    // Department is a first-class Organization-scoped record. It is
    // nullable so an employee can exist before department assignment.
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      default: null,
      index: true,
    },
    // Reporting hierarchy. This is workforce data only and never an
    // authorization grant.
    reportingManagerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
      index: true,
    },
    employmentType: {
      type: String,
      enum: ["full-time", "part-time", "intern", "contract"],
      default: "full-time",
    },
    // Administrative employment state, deliberately separate from the
    // OrganizationMembership status and authentication session state.
    employmentStatus: {
      type: String,
      enum: ["active", "on-leave", "inactive"],
      default: "active",
      index: true,
    },
    joiningDate: { type: Date, default: null },
    phoneNumber: { type: String, trim: true, maxlength: 40, default: "" },
    profileInfo: { type: String, trim: true, maxlength: 2000, default: "" },
    skills: {
      type: [{ type: String, trim: true, maxlength: 80 }],
      default: [],
    },
  },
  { timestamps: true }
);

// One employee profile per user per organization, and one business
// employee ID per organization. The same user and same employee ID can
// legitimately exist in different organizations.
employeeSchema.index({ organization: 1, user: 1 }, { unique: true, name: "unique_employee_profile_per_user_org" });
employeeSchema.index({ organization: 1, employeeId: 1 }, { unique: true, name: "unique_employee_id_per_org" });
employeeSchema.index({ organization: 1, employmentStatus: 1, fullName: 1 });

module.exports = mongoose.models.Employee || mongoose.model("Employee", employeeSchema);
