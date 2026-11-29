const mongoose = require("mongoose");

function normalizeLang(v) {
  const s = String(v || "").toLowerCase();
  if (s.startsWith("hi")) return "hi";
  if (s.startsWith("or") || s.startsWith("od")) return "or";
  return "en";
}

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    password: {
      type: String,
      required: true
    },
    phone: {
      type: String,
      trim: true
    },
    role: {
      type: String,
      enum: ["farmer", "epc", "fpo", "msme", "technician", "csc", "insurer", "admin"],
      default: "farmer"
    },
    partnerCode: {
      type: String, // for EPC / FPO accounts — farmers link their farm with this code
      unique: true,
      sparse: true
    },
    organization: {
      type: String,
      trim: true
    },
    farmId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Farm"
    },
    // AgriStack Farmer ID (self-declared until the AgriStack registry API is available)
    agristackId: {
      type: String,
      trim: true
    },
    agristackVerified: {
      type: String,
      enum: ["self_declared", "document", "registry"],
      default: undefined
    },
    // Set when a CSC / FPO operator registered this account on the user's behalf (with consent)
    assistedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    carbonBalance: {
      type: Number,
      default: 0
    },
    subscriptionPlan: {
      type: String,
      enum: ["free", "basic", "premium"],
      default: "free"
    },
    language: {
      // 'en' | 'hi' | 'or' — older accounts may hold 'hindi'/'english'; normalise with normalizeLang()
      type: String,
      default: "en",
      set: (v) => normalizeLang(v)
    },
    // undefined = account created before verification existed (treated as verified)
    emailVerified: {
      type: Boolean
    },
    emailOtp: {
      hash: String,
      purpose: { type: String, enum: ["verify", "reset"] },
      expiresAt: Date,
      attempts: { type: Number, default: 0 },
      sentAt: Date
    },
    notificationPrefs: {
      email: { type: Boolean, default: true },
      push: { type: Boolean, default: true },
      sms: { type: Boolean, default: false },
      whatsapp: { type: Boolean, default: false },
      minLevel: { type: String, enum: ["info", "medium", "high"], default: "medium" }
    },
    pushSubscriptions: [
      {
        endpoint: String,
        keys: { p256dh: String, auth: String },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    // Consent recorded when a CSC / FPO operator registered this farmer
    assistedConsent: {
      voiceHash: String,
      at: Date,
      by: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
    },
    // Daily-habit streak (days in a row the user opened their daily feed)
    habit: {
      lastDay: String,
      streak: { type: Number, default: 0 },
      best: { type: Number, default: 0 }
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("User", UserSchema);
module.exports.normalizeLang = normalizeLang;
