const mongoose = require("mongoose");

// One publicly verifiable record (DPR, quality certificate, skill passport,
// tenancy consent, climate trigger, green passport, claim packet). Only the
// `public` block is shown on the verification page; `hash` is SHA-256 over the
// canonical payload and the previous record of the same kind (hash chain).
const VerifiableSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true }, // e.g. AV-QC-7F3K9P
    kind: { type: String, required: true, enum: ["dpr", "quality", "skill", "consent", "trigger", "passport", "claim", "ccc"] },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    refId: { type: mongoose.Schema.Types.ObjectId }, // the source document (LandRecord, GradeReport, …)
    title: String,
    subject: String, // public name shown on the page (e.g. farmer name, unit name)
    public: { type: mongoose.Schema.Types.Mixed, default: {} },
    hash: { type: String, required: true },
    prevHash: String,
    revoked: { type: Boolean, default: false },
    revokedReason: String,
    expiresAt: Date,
  },
  { timestamps: true }
);

VerifiableSchema.index({ kind: 1, createdAt: -1 });

module.exports = mongoose.model("Verifiable", VerifiableSchema);
