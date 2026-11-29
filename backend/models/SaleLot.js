const mongoose = require("mongoose");

// A lot prepared for sale (e-NAM / mandi / trader). When sold, the payout is
// recorded here and split with a landowner if a tenancy agreement applies.
const SaleLotSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    commodity: { type: String, required: true },
    quantityQtl: { type: Number, required: true, min: 0.1 },
    qualityCode: String,
    grade: String,
    mandi: String,
    enam: { type: Boolean, default: false },
    expectedPrice: Number,
    status: { type: String, enum: ["draft", "listed", "sold", "cancelled"], default: "draft" },
    soldPricePerQtl: Number,
    soldAt: Date,
    buyer: String,
    payoutInr: Number,
    splits: [{ party: String, userId: mongoose.Schema.Types.ObjectId, name: String, pct: Number, amountInr: Number, agreementCode: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("SaleLot", SaleLotSchema);
