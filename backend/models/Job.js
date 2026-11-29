const mongoose = require("mongoose");

// A local service job (panel cleaning, pump repair…) dispatched to verified technicians.
const JobSchema = new mongoose.Schema(
  {
    requesterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    requesterRole: String,
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    skill: { type: String, required: true },
    title: String,
    note: String,
    source: { type: String, enum: ["manual", "soiling_alert", "lens_scan", "sahayak", "msme"], default: "manual" },
    location: { latitude: Number, longitude: Number, district: String, state: String },
    offeredInr: Number,
    status: { type: String, enum: ["open", "assigned", "onsite", "completed", "cancelled"], default: "open", index: true },
    notified: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    technicianId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    acceptedAt: Date,
    onsiteAt: Date,
    completedAt: Date,
    proof: { imageHash: String, soilingPctAfter: Number, note: String },
    paidInr: Number,
    rating: { type: Number, min: 1, max: 5 },
    review: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("Job", JobSchema);
