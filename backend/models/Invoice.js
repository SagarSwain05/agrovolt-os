const mongoose = require("mongoose");

// Simple GST tax invoice (CGST+SGST intra-state, IGST inter-state).
const InvoiceSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    number: { type: String, required: true },
    date: { type: Date, default: Date.now },
    seller: { name: String, gstin: String, state: String, stateCode: String, address: String },
    buyer: { name: { type: String, required: true }, gstin: String, state: String, stateCode: String, address: String },
    placeOfSupply: String,
    interState: Boolean,
    items: [{ description: String, hsn: String, qty: Number, unit: String, rate: Number, gstPct: Number, taxable: Number, tax: Number }],
    totals: { taxable: Number, cgst: Number, sgst: Number, igst: Number, total: Number },
    passportCode: String, // optional Green Passport for the goods
    status: { type: String, enum: ["issued", "paid", "cancelled"], default: "issued" },
  },
  { timestamps: true }
);
InvoiceSchema.index({ userId: 1, number: 1 }, { unique: true });

module.exports = mongoose.model("Invoice", InvoiceSchema);
