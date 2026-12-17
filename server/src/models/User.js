const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Name is required"], trim: true },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    // Optional for Google-authenticated users until they choose to set a local password.
    password: { type: String, select: false, default: null },
    hasLocalPassword: { type: Boolean, default: null },
    // Google OIDC stable subject identifier (`sub`), kept separate from email
    // so accounts are never hijacked solely by matching email strings.
    googleId: { type: String, unique: true, sparse: true, default: null },
    googleEmail: { type: String, lowercase: true, trim: true, default: null },
    // DEPRECATED (Phase 2): roles now live on OrganizationMembership.
    // Kept in the schema for one release so existing Atlas users remain
    // readable; ignored at runtime and stripped from API responses.
    role: {
      type: String,
      enum: ["admin", "manager", "member"],
      default: "member",
    },
    // Server-side "last active organization" pointer (Phase 2). The
    // client may also send X-Organization-Id, but membership is always
    // re-verified server-side before it is honoured.
    activeOrganizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      default: null,
    },
    // Phases 4-7: email ownership verification. null = unverified.
    // Verification is additive: unverified users are never locked out
    // of existing accounts or organizations.
    emailVerifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  if (!this.password) {
    this.hasLocalPassword = false;
    return next();
  }
  this.password = await bcrypt.hash(this.password, 10);
  this.hasLocalPassword = true;
  next();
});

userSchema.methods.matchPassword = async function (candidatePassword) {
  if (!this.password || !candidatePassword) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

// Safe public shape: never leak password hashes or internal fields.
userSchema.methods.toSafeJSON = function toSafeJSON() {
  const hasPassword =
    typeof this.hasLocalPassword === "boolean"
      ? this.hasLocalPassword
      : Boolean(this.password);

  return {
    _id: this._id,
    name: this.name,
    email: this.email,
    activeOrganizationId: this.activeOrganizationId || null,
    emailVerifiedAt: this.emailVerifiedAt || null,
    googleLinked: Boolean(this.googleId),
    googleEmail: this.googleEmail || null,
    hasPassword,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
