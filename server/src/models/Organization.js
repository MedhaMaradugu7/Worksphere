const mongoose = require("mongoose");

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Organization name is required"], trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
  },
  { timestamps: true }
);

const slugify = (name) =>
  String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "organization";

// Generates a unique slug, suffixing -2, -3, ... on collision. The slug
// is derived once at creation and is NOT regenerated on rename, so
// external references stay stable.
organizationSchema.statics.generateUniqueSlug = async function generateUniqueSlug(name) {
  const base = slugify(name);
  let candidate = base;
  let suffix = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const exists = await this.exists({ slug: candidate });
    if (!exists) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
};

const Organization =
  mongoose.models.Organization || mongoose.model("Organization", organizationSchema);

module.exports = Organization;
