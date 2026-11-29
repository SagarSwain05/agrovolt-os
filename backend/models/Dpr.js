const mongoose = require("mongoose");

// A generated Detailed Project Report: the full feasibility snapshot it was built
// from is stored so the PDF can be re-rendered identically and audited.
const DprSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    optionId: String,
    applicant: { name: String, phone: String, email: String, agristackId: String, category: String },
    land: { type: mongoose.Schema.Types.Mixed },
    assessment: { type: mongoose.Schema.Types.Mixed, required: true },
    verifyCode: String,
    hash: String,
    preparedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, // CSC/FPO operator when assisted
  },
  { timestamps: true }
);

module.exports = mongoose.model("Dpr", DprSchema);
