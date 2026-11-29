const mongoose = require("mongoose");

const TechnicianProfileSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    itiTrade: String,               // e.g. Electrician, Fitter, Machinist, Solar Technician
    itiYear: Number,
    claimedSkills: [String],        // jobSkill ids the person says they can do
    verifiedTracks: [{ track: String, score: Number, attemptId: mongoose.Schema.Types.ObjectId, passedAt: Date }],
    languages: [String],
    serviceRadiusKm: { type: Number, default: 30, min: 1, max: 300 },
    available: { type: Boolean, default: true },
    bio: String,
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    jobsDone: { type: Number, default: 0 },
    earningsInr: { type: Number, default: 0 },
    passportCode: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("TechnicianProfile", TechnicianProfileSchema);
