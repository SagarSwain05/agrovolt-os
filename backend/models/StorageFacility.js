const mongoose = require("mongoose");

// Cold storage / warehouse / solar cold room listed by an operator (FPO, CSC,
// warehouse owner). Regional packs also ship sample facilities (not in the DB).
const StorageFacilitySchema = new mongoose.Schema(
  {
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ["solar_cold_room", "cold_storage", "warehouse_wdra", "warehouse", "ventilated_store"], required: true },
    district: String,
    state: String,
    location: { latitude: { type: Number, required: true }, longitude: { type: Number, required: true } },
    capacityT: { type: Number, required: true, min: 0 },
    availableT: { type: Number, min: 0 },
    ratePerQtlPerMonth: { type: Number, required: true, min: 0 },
    commodities: [String],
    wdraRegistered: { type: Boolean, default: false }, // eligible for e-NWR warehouse-receipt loans
    solarPowered: { type: Boolean, default: false },
    contactPhone: String,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("StorageFacility", StorageFacilitySchema);
