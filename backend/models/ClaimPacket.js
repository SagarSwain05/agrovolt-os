const mongoose = require("mongoose");
const ClaimPacketSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    schemeId: String,
    snapshot: { type: mongoose.Schema.Types.Mixed }, // unit, scheme computation, document list at issue time
    code: String,
  },
  { timestamps: true }
);
module.exports = mongoose.model("ClaimPacket", ClaimPacketSchema);
