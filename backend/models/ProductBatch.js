const mongoose = require("mongoose");

// A production batch (grain lot, spice, namkeen, textile, auto part …) with its
// carbon footprint → Low-Carbon Green Passport (Verifiable kind "passport").
const ProductBatchSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    ownerRole: String,
    productType: { type: String, required: true },
    productName: { type: String, required: true },
    hsCode: String,
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, enum: ["kg", "qtl", "t", "pcs", "m"], default: "kg" },
    massKg: Number, // total product mass used for per-kg / per-tonne intensity
    period: { from: Date, to: Date },
    inputs: {
      gridKwh: Number, solarOwnKwh: Number, solarP2pKwh: Number, dieselL: Number, lpgKg: Number, furnaceOilL: Number,
      nitrogenKg: Number, packagingPlasticKg: Number,
      transport: [{ mode: { type: String, enum: ["road", "rail", "sea"] }, km: Number, tonnes: Number }],
    },
    links: { qualityCode: String, farmId: mongoose.Schema.Types.ObjectId, tenancyCode: String },
    emissions: { scope1Kg: Number, scope2Kg: Number, upstreamKg: Number, transportKg: Number, totalKg: Number, perKg: Number, perTonne: Number, benchmarkPerKg: Number, reductionPct: Number, renewableSharePct: Number },
    factors: { type: mongoose.Schema.Types.Mixed },
    verifyCode: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("ProductBatch", ProductBatchSchema);
