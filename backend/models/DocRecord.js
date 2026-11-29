const mongoose = require("mongoose");

// A document the user uploaded to the vault. The file itself is NOT stored —
// only its SHA-256, the extracted fields and who confirmed them.
const DocRecordSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true, enum: ["khasra", "agristack", "udyam", "electricity_bill", "invoice", "gst", "iec", "other"] },
    fileHash: { type: String, required: true },
    mimeType: String,
    sizeBytes: Number,
    engine: { type: String, enum: ["gemini", "manual"], default: "manual" },
    model: String,
    fields: { type: mongoose.Schema.Types.Mixed, default: {} },
    warnings: [String],
    confidence: Number, // 0–1, model self-reported
    status: { type: String, enum: ["extracted", "confirmed"], default: "extracted" },
    confirmedAt: Date,
  },
  { timestamps: true }
);

DocRecordSchema.index({ userId: 1, fileHash: 1 });

module.exports = mongoose.model("DocRecord", DocRecordSchema);
