const mongoose = require("mongoose");

// MSME / EPC / FPO hiring board post (full-time, contract or gig).
const HiringPostSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    organization: String,
    title: { type: String, required: true },
    skill: { type: String, required: true },
    type: { type: String, enum: ["full_time", "contract", "gig", "apprentice"], default: "full_time" },
    wageInr: Number,
    wagePeriod: { type: String, enum: ["month", "day", "job"], default: "month" },
    location: { latitude: Number, longitude: Number, district: String, state: String },
    description: String,
    requireVerified: { type: Boolean, default: true },
    status: { type: String, enum: ["open", "closed"], default: "open" },
    applicants: [{ technicianId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, at: { type: Date, default: Date.now }, status: { type: String, enum: ["applied", "shortlisted", "hired", "rejected"], default: "applied" }, note: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("HiringPost", HiringPostSchema);
