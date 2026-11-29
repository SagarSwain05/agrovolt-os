const mongoose = require("mongoose");

// One farmer's transparent payout line from a carbon batch.
const CarbonPayoutSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "CarbonBatch" },
    batchCode: String,
    tco2e: Number,
    pricePerTInr: Number,
    grossInr: Number,
    feeInr: Number,
    netInr: Number,
    splits: [{ party: String, userId: mongoose.Schema.Types.ObjectId, name: String, pct: Number, amountInr: Number, agreementCode: String }],
    status: { type: String, enum: ["pending", "paid"], default: "pending" },
    upiRef: String,
    paidAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("CarbonPayout", CarbonPayoutSchema);
