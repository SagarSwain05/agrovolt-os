const mongoose = require("mongoose");

// FPO/CSC-aggregated bundle of member farms' credits for one period (a
// Programme-of-Activities style batch) — issued as a Carbon Credit Certificate.
const CarbonBatchSchema = new mongoose.Schema(
  {
    aggregatorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    code: String,
    period: { from: String, to: String },
    pricePerTInr: { type: Number, required: true },
    feePct: { type: Number, default: 10, min: 0, max: 25 },
    buyer: String,
    methodology: [String],
    members: [{ farmId: mongoose.Schema.Types.ObjectId, userId: mongoose.Schema.Types.ObjectId, name: String, tco2e: Number, verifiableTco2e: Number, grossInr: Number, feeInr: Number, netInr: Number, payoutId: mongoose.Schema.Types.ObjectId }],
    totals: { tco2e: Number, verifiableTco2e: Number, grossInr: Number, feeInr: Number, netInr: Number, members: Number },
    status: { type: String, enum: ["issued", "paid"], default: "issued" },
    registryStatus: { type: String, default: "pending_registry" }, // CCTS / Verra / Gold Standard issuance pending
    paidAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("CarbonBatch", CarbonBatchSchema);
