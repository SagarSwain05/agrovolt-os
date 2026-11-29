const mongoose = require("mongoose");

// A verified parametric climate event at a farm (heat during flowering, extreme
// rain, dry spell, irradiance collapse) — evidence for micro-insurance / FPO relief.
const ClimateTriggerSchema = new mongoose.Schema(
  {
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    ruleId: { type: String, required: true },
    crop: String,
    cropStageDay: Number,
    windowStart: { type: String, required: true },
    windowEnd: String,
    days: Number,
    metric: String,
    threshold: String,
    observed: [{ day: String, value: Number }],
    severity: { type: String, enum: ["medium", "high"] },
    evidence: { source: String, lat: Number, lon: Number, deviceHumidity: Boolean },
    estimatedLossPct: Number,
    indicativeReliefInr: Number,
    verifyCode: String,
    payout: { status: { type: String, enum: ["notified", "under_review", "paid", "rejected"], default: "notified" }, amountInr: Number, ref: String, by: mongoose.Schema.Types.ObjectId, at: Date },
  },
  { timestamps: true }
);
ClimateTriggerSchema.index({ farmId: 1, ruleId: 1, windowStart: 1 }, { unique: true });

module.exports = mongoose.model("ClimateTrigger", ClimateTriggerSchema);
