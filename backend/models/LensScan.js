const mongoose = require("mongoose");

// One AgroVolt Lens analysis (panel / dual / grain / qc). Images are not stored —
// only their SHA-256 — plus the structured result.
const LensScanSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    mode: { type: String, enum: ["panel", "dual", "grain", "qc"], required: true },
    imageHashes: [String],
    source: { type: String, enum: ["phone", "drone"], default: "phone" },
    drone: { operatorName: String, droneUin: String, rptoCertificate: String, altitudeM: Number },
    location: { latitude: Number, longitude: Number },
    model: String,
    result: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);
LensScanSchema.index({ createdAt: 1 }, { expireAfterSeconds: 400 * 86400 });

module.exports = mongoose.model("LensScan", LensScanSchema);
