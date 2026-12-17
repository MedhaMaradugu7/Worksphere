const mongoose = require("mongoose");

const departmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Department name is required"], trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    // Optional initially; assignment is separate from authorization.
    // When present, the controller/service requires an active profile
    // in the same organization and department.
    departmentHead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
      index: true,
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

// One department name per organization. Case-insensitive uniqueness is
// enforced in the service by checking the normalized name; this index
// provides the database backstop for exact concurrent writes.
departmentSchema.index({ organization: 1, name: 1 }, { unique: true, name: "unique_department_name_per_org" });

module.exports = mongoose.models.Department || mongoose.model("Department", departmentSchema);
