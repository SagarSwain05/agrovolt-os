const mongoose = require("mongoose");

// Smartphone grain / produce grading result; becomes a Digital Quality
// Certificate (Verifiable kind "quality") when the farmer issues it for a lot.
const GradeReportSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    lensScanId: { type: mongoose.Schema.Types.ObjectId, ref: "LensScan" },
    commodity: { type: String, required: true },
    metrics: { type: mongoose.Schema.Types.Mixed },
    spec: { type: mongoose.Schema.Types.Mixed },
    specSource: String,
    grade: { type: String, enum: ["A", "FAQ", "B", "C"], required: true },
    priceImpactPct: Number,
    checks: [{ metric: String, value: mongoose.Schema.Types.Mixed, limit: mongoose.Schema.Types.Mixed, ok: Boolean }],
    imageHashes: [String],
    location: { latitude: Number, longitude: Number, district: String, state: String },
    model: String,
    quantityQtl: Number,
    lotName: String,
    verifyCode: String,
    certifiedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("GradeReport", GradeReportSchema);
