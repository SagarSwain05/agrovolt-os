const mongoose = require("mongoose");
const EnergySettlementSchema = new mongoose.Schema(
  {
    contractId: { type: mongoose.Schema.Types.ObjectId, ref: "EnergyContract", required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    day: { type: String, required: true },
    kwh: Number,
    pricePerKwh: Number,
    amountInr: Number,
    source: { type: String, enum: ["metered", "estimated"] },
    splits: [{ party: String, userId: mongoose.Schema.Types.ObjectId, name: String, pct: Number, amountInr: Number, agreementCode: String }],
    status: { type: String, enum: ["due", "paid"], default: "due" },
    upiRef: String,
    paidAt: Date,
  },
  { timestamps: true }
);
EnergySettlementSchema.index({ contractId: 1, day: 1 }, { unique: true });
module.exports = mongoose.model("EnergySettlement", EnergySettlementSchema);
