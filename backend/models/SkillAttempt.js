const mongoose = require("mongoose");

// One recorded practical exam (≤ 60 s video). The video is not stored — only its hash.
const SkillAttemptSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    track: { type: String, required: true },
    videoHash: String,
    durationSec: Number,
    model: String,
    matchesTask: Boolean,
    steps: [{ id: String, status: { type: String, enum: ["done", "partial", "missed", "not_visible"] }, note: String, safety: Boolean }],
    safetyViolations: [String],
    score: Number,
    passed: Boolean,
    needsRetake: Boolean,
    feedback: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("SkillAttempt", SkillAttemptSchema);
