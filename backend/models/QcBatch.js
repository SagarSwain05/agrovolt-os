const mongoose = require("mongoose");

// A Visual QC run on one production line (mounted phone camera).
const QcBatchSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    product: { type: String, required: true },
    qcKind: { type: String, enum: ["fabric", "seal_label", "generic"], default: "seal_label" },
    line: String,
    status: { type: String, enum: ["running", "closed"], default: "running" },
    counts: { inspected: { type: Number, default: 0 }, passed: { type: Number, default: 0 }, rejected: { type: Number, default: 0 }, unclear: { type: Number, default: 0 } },
    defects: { type: Map, of: Number, default: {} },
    rejects: [{ at: Date, imageHash: String, defects: [{ type: { type: String }, severity: String, where: String }] }],
    closedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("QcBatch", QcBatchSchema);
