const mongoose = require("mongoose");

const StorageBookingSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    facilityId: { type: mongoose.Schema.Types.ObjectId, ref: "StorageFacility" },
    packFacilityId: String, // sample facility from a regional pack (request only)
    facilityName: String,
    operatorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    commodity: { type: String, required: true },
    quantityQtl: { type: Number, required: true, min: 0.1 },
    months: { type: Number, default: 1, min: 0.25, max: 12 },
    fromDate: { type: Date, default: Date.now },
    estCostInr: Number,
    qualityCode: String, // Digital Quality Certificate attached
    status: { type: String, enum: ["requested", "accepted", "rejected", "cancelled", "stored", "released"], default: "requested" },
    note: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("StorageBooking", StorageBookingSchema);
