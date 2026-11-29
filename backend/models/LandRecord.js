const mongoose = require("mongoose");

// A confirmed Khasra/Khatauni (Record of Rights) plot linked to a farm.
const LandRecordSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", index: true },
    docId: { type: mongoose.Schema.Types.ObjectId, ref: "DocRecord" },
    ownerNames: [String],
    khasraNumbers: [String],
    khataNumber: String,
    areaHectare: Number,
    areaAcres: Number,
    village: String,
    tehsil: String,
    district: String,
    state: String,
    landType: { type: String, enum: ["irrigated", "unirrigated", "fallow", "barren", "other", "unknown"], default: "unknown" },
    recordYear: String,
    encumbrance: String,
    plot: { latitude: Number, longitude: Number, source: { type: String, enum: ["gps", "geocode", "manual"] } },
    // The person using the app may be the owner or a tenant cultivator
    relation: { type: String, enum: ["owner", "co_owner", "tenant", "family"], default: "owner" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("LandRecord", LandRecordSchema);
