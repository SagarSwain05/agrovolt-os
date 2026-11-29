const mongoose = require("mongoose");

const Split = { cultivator: { type: Number, min: 0, max: 100 }, landowner: { type: Number, min: 0, max: 100 } };

// Dual-consent cultivation agreement: a tenant/sharecropper and the landowner
// agree how carbon credits, solar income and mandi sales are shared. Sharing
// income never transfers land ownership (clause recorded in both languages).
const TenancyAgreementSchema = new mongoose.Schema(
  {
    cultivatorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    landownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    landowner: { name: String, email: { type: String, lowercase: true, trim: true }, phone: String },
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm" },
    landRecordId: { type: mongoose.Schema.Types.ObjectId, ref: "LandRecord" },
    khasraNumbers: [String],
    village: String,
    district: String,
    state: String,
    areaAcres: Number,
    splits: { carbon: Split, solar: Split, mandi: Split },
    startDate: { type: Date, default: Date.now },
    endDate: Date,
    status: { type: String, enum: ["pending_cultivator", "pending_landowner", "active", "revoked", "expired"], default: "pending_cultivator" },
    inviteTokenHash: String,
    consents: [{
      party: { type: String, enum: ["cultivator", "landowner"] },
      method: { type: String, enum: ["otp_email", "otp_sms", "csc_witness", "in_app"] },
      otpHash: String,
      otpExpiresAt: Date,
      otpAttempts: { type: Number, default: 0 },
      verifiedAt: Date,
      voiceHash: String,
      voiceTranscript: String,
      witnessId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      ip: String,
    }],
    verifyCode: String,
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    revokedAt: Date,
    revokeReason: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("TenancyAgreement", TenancyAgreementSchema);
