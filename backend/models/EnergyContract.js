const mongoose = require("mongoose");
const EnergyContractSchema = new mongoose.Schema(
  {
    offerId: { type: mongoose.Schema.Types.ObjectId, ref: "EnergyOffer", required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    buyerType: String,
    kwhPerDay: { type: Number, required: true },
    pricePerKwh: { type: Number, required: true },
    startDate: { type: String, required: true }, // YYYY-MM-DD
    endDate: { type: String, required: true },
    distanceKm: Number,
    status: { type: String, enum: ["proposed", "active", "ended", "cancelled", "rejected"], default: "proposed" },
  },
  { timestamps: true }
);
module.exports = mongoose.model("EnergyContract", EnergyContractSchema);
