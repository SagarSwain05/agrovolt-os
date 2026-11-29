const mongoose = require("mongoose");

// UdyogSetu: an MSME / FPO processing unit profile (auto-filled from documents).
const MsmeUnitSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    name: String,
    udyamNumber: String,
    enterpriseType: { type: String, enum: ["micro", "small", "medium"] },
    sector: { type: String, enum: ["namkeen_food", "garments", "handloom", "auto_components", "pharma", "engineering", "plastics", "packaging", "dal_mill", "spice_processing", "cold_storage", "food_processing", "other"], default: "other" },
    cluster: String,
    district: String,
    state: String,
    address: String,
    gstin: String,
    iec: String,
    newUnit: { type: Boolean, default: false },
    exporter: { type: Boolean, default: false },
    employees: Number,
    sanctionedLoadKw: Number,
    monthlyKwh: Number,
    tariffPerKwh: Number,
    solarKw: Number,
    annualExportFreightInr: Number,
    brandingBudgetInr: Number,
    projectCostInr: Number,
    efciInr: Number,          // Eligible Fixed Capital Investment (plant & machinery, building) — excludes land & working capital
    termLoanInr: Number,
    infraCostInr: Number,
    ownerCategory: { type: String, enum: ["general", "women", "scst"], default: "general" },
    autoFilledFrom: [String],
  },
  { timestamps: true }
);

module.exports = mongoose.model("MsmeUnit", MsmeUnitSchema);
