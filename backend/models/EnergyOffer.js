const mongoose = require("mongoose");
const EnergyOfferSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    kwhPerDay: { type: Number, required: true, min: 0.5 },
    pricePerKwh: { type: Number, required: true, min: 0 },
    window: { type: String, default: "10:00-16:00" },
    location: { latitude: Number, longitude: Number, district: String, state: String },
    status: { type: String, enum: ["active", "paused"], default: "active" },
  },
  { timestamps: true }
);
module.exports = mongoose.model("EnergyOffer", EnergyOfferSchema);
