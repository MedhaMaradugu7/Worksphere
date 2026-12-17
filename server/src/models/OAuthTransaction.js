const mongoose = require("mongoose");

const oauthTransactionSchema = new mongoose.Schema(
  {
    stateHash: { type: String, required: true, unique: true, index: true },
    txSecretHash: { type: String, required: true },
    nonce: { type: String, required: true },
    codeVerifier: { type: String, required: true },
    intent: { type: String, enum: ["login", "link"], required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    nextPath: { type: String, default: null },
    usedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

oauthTransactionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports =
  mongoose.models.OAuthTransaction ||
  mongoose.model("OAuthTransaction", oauthTransactionSchema);
