const mongoose = require("mongoose");
const EnergyDemandSchema = new mongoose.Schema(
  {
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    buyerType: { type: String, enum: ["cold_storage", "atta_chakki", "dairy_chiller", "ev_charging", "msme", "household", "other"], default: "other" },
    kwhPerDay: { type: Number, required: true, min: 0.5 },
    maxPricePerKwh: Number,
    currentTariffPerKwh: Number, // what they pay today (commercial tariff or diesel genset cost)
    location: { latitude: Number, longitude: Number, district: String, state: String },
    status: { type: String, enum: ["open", "closed"], default: "open" },
  },
  { timestamps: true }
);
module.exports = mongoose.model("EnergyDemand", EnergyDemandSchema);
