const User = require("../models/User");
const Farm = require("../models/Farm");
const LandRecord = require("../models/LandRecord");
const TenancyAgreement = require("../models/TenancyAgreement");
const SaleLot = require("../models/SaleLot");
const T = require("../services/tenancy");
const mailer = require("../services/email");
const notify = require("../services/notify");
const verify = require("../services/verify");

const FRONT = () => (process.env.FRONTEND_URL || "https://agrovolt-os.vercel.app").replace(/\/+$/, "");
const pub = (a) => ({
  _id: a._id, status: a.status, landowner: { name: a.landowner?.name }, khasraNumbers: a.khasraNumbers, village: a.village, district: a.district, areaAcres: a.areaAcres,
  splits: a.splits, startDate: a.startDate, endDate: a.endDate, verifyCode: a.verifyCode, consents: (a.consents || []).map((c) => ({ party: c.party, method: c.method, verifiedAt: c.verifiedAt, voice: !!c.voiceHash })),
  clause: T.CLAUSE, statement: T.VOICE_STATEMENT,
});

async function sendOtpTo(a, party, { email, name, lang, link }) {
  const code = T.newOtp();
  const c = a.consents.find((x) => x.party === party && !x.verifiedAt) || (a.consents.push({ party }), a.consents[a.consents.length - 1]);
  c.method = "otp_email"; c.otpHash = await T.bcrypt.hash(code, 8); c.otpExpiresAt = new Date(Date.now() + T.OTP_TTL); c.otpAttempts = 0;
  if (email) await mailer.sendOtp({ to: email, name, code, purpose: "consent", lang: lang || "hi", link }).catch((e) => console.error("[tenancy] otp email:", e.message));
  return Boolean(email);
}
async function checkOtp(a, party, code) {
  const c = a.consents.find((x) => x.party === party && !x.verifiedAt);
  if (!c?.otpHash) return "No code requested";
  if (c.otpExpiresAt < new Date()) return "Code expired — request a new one";
  if ((c.otpAttempts || 0) >= 5) return "Too many attempts — request a new code";
  if (!(await T.bcrypt.compare(String(code || "").trim(), c.otpHash))) { c.otpAttempts = (c.otpAttempts || 0) + 1; return "Incorrect code"; }
  return null;
}
async function recordConsent(a, party, voice, lang, extra = {}) {
  const v = await T.checkVoice(voice, lang);
  if (!v.hash) return "Record the short voice statement";
  if (!v.ok) return "The voice statement did not clearly say you agree — please record again";
  const c = a.consents.find((x) => x.party === party && !x.verifiedAt) || (a.consents.push({ party }), a.consents[a.consents.length - 1]);
  Object.assign(c, { verifiedAt: new Date(), voiceHash: v.hash, voiceTranscript: v.transcript, otpHash: undefined, ...extra });
  return null;
}

// @route POST /api/tenancy  (cultivator starts)
exports.create = async (req, res) => {
  const b = req.body || {};
  const splits = T.validSplits(b.splits);
  if (!splits) return res.status(400).json({ success: false, message: "Shares must be between 0 and 100" });
  if (!b.landowner?.name || !(b.landowner.email || b.landowner.phone)) return res.status(400).json({ success: false, message: "Landowner name and email or phone are required" });
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  let land = null;
  if (b.landRecordId) land = await LandRecord.findOne({ _id: b.landRecordId, userId: req.user._id }).lean();
  const email = b.landowner.email ? String(b.landowner.email).toLowerCase().trim() : undefined;
  if (email && email === req.user.email) return res.status(400).json({ success: false, message: "The landowner must be a different person" });
  const owner = email ? await User.findOne({ email }).select("_id").lean() : null;
  const a = new TenancyAgreement({
    cultivatorId: req.user._id, landownerId: owner?._id, landowner: { name: String(b.landowner.name).slice(0, 80), email, phone: b.landowner.phone ? String(b.landowner.phone).slice(0, 20) : undefined },
    farmId: farm?._id, landRecordId: land?._id, khasraNumbers: land?.khasraNumbers || (Array.isArray(b.khasraNumbers) ? b.khasraNumbers.map(String).slice(0, 10) : []),
    village: land?.village || b.village, district: land?.district || farm?.location?.district, state: land?.state || farm?.location?.state, areaAcres: land?.areaAcres || Number(b.areaAcres) || undefined,
    splits, startDate: b.startDate ? new Date(b.startDate) : new Date(), endDate: b.endDate ? new Date(b.endDate) : undefined,
  });
  await sendOtpTo(a, "cultivator", { email: req.user.email, name: req.user.name, lang: req.user.language });
  await a.save();
  res.status(201).json({ success: true, data: pub(a) });
};

// @route POST /api/tenancy/:id/consent { code, voice }  (cultivator)
exports.cultivatorConsent = async (req, res) => {
  const a = await TenancyAgreement.findOne({ _id: req.params.id, cultivatorId: req.user._id, status: "pending_cultivator" });
  if (!a) return res.status(404).json({ success: false, message: "Agreement not found" });
  const err = (await checkOtp(a, "cultivator", req.body?.code)) || (await recordConsent(a, "cultivator", req.body?.voice, req.user.language, { method: "otp_email", ip: req.ip }));
  if (err) { await a.save(); return res.status(400).json({ success: false, message: err }); }
  a.status = "pending_landowner";
  const token = T.newToken();
  a.inviteTokenHash = T.sha(token);
  const link = `${FRONT()}/tenancy/consent/${token}`;
  const emailed = await sendOtpTo(a, "landowner", { email: a.landowner.email, name: a.landowner.name, lang: req.user.language, link });
  await a.save();
  if (a.landownerId) await notify.send(a.landownerId, { type: "tenancy", level: "high", title: "Agreement waiting for your consent", body: `${req.user.name} named you as landowner (khasra ${(a.khasraNumbers || []).join(", ")}).`, data: { url: `/tenancy/consent/${token}` }, dedupeKey: `tenancy|${a._id}|invite` }).catch(() => {});
  res.json({ success: true, data: { ...pub(a), invite: { link, emailed, sms: false } } });
};

// @route POST /api/tenancy/:id/resend  (cultivator re-sends the landowner's code)
exports.resend = async (req, res) => {
  const a = await TenancyAgreement.findOne({ _id: req.params.id, cultivatorId: req.user._id, status: { $in: ["pending_cultivator", "pending_landowner"] } });
  if (!a) return res.status(404).json({ success: false, message: "Agreement not found" });
  if (a.status === "pending_cultivator") await sendOtpTo(a, "cultivator", { email: req.user.email, name: req.user.name, lang: req.user.language });
  else {
    const token = T.newToken(); a.inviteTokenHash = T.sha(token);
    await sendOtpTo(a, "landowner", { email: a.landowner.email, name: a.landowner.name, lang: req.user.language, link: `${FRONT()}/tenancy/consent/${token}` });
  }
  await a.save();
  res.json({ success: true });
};

// @route GET /api/tenancy/invite/:token  (public: landowner reads the agreement)
exports.invite = async (req, res) => {
  const a = await TenancyAgreement.findOne({ inviteTokenHash: T.sha(String(req.params.token)), status: "pending_landowner" }).populate("cultivatorId", "name").lean();
  if (!a) return res.status(404).json({ success: false, message: "Invite not found or already used" });
  res.json({ success: true, data: { ...pub(a), cultivator: { name: a.cultivatorId?.name } } });
};

// @route POST /api/tenancy/invite/:token/consent { code, voice }  (public: landowner)
exports.landownerConsent = async (req, res) => {
  const a = await TenancyAgreement.findOne({ inviteTokenHash: T.sha(String(req.params.token)), status: "pending_landowner" });
  if (!a) return res.status(404).json({ success: false, message: "Invite not found or already used" });
  const err = (await checkOtp(a, "landowner", req.body?.code)) || (await recordConsent(a, "landowner", req.body?.voice, "hi", { method: "otp_email", ip: req.ip }));
  if (err) { await a.save(); return res.status(400).json({ success: false, message: err }); }
  const cultivator = await User.findById(a.cultivatorId).select("name").lean();
  await T.issueIfComplete(a, cultivator?.name);
  a.inviteTokenHash = undefined;
  await a.save();
  await notify.send(a.cultivatorId, { type: "tenancy", level: "high", title: "Agreement active", body: `${a.landowner.name} gave consent. Code ${a.verifyCode}.`, data: { url: "/tenancy" }, dedupeKey: `tenancy|${a._id}|active` }).catch(() => {});
  res.json({ success: true, data: pub(a) });
};

// @route POST /api/tenancy/:id/witness { voice }  (CSC operator, landowner present in person)
exports.witness = async (req, res) => {
  if (!["csc", "fpo", "admin"].includes(req.user.role)) return res.status(403).json({ success: false, message: "Only a CSC / FPO operator can witness consent" });
  const a = await TenancyAgreement.findOne({ _id: req.params.id, status: "pending_landowner" });
  if (!a) return res.status(404).json({ success: false, message: "Agreement not found" });
  const err = await recordConsent(a, "landowner", req.body?.voice, "hi", { method: "csc_witness", witnessId: req.user._id, ip: req.ip });
  if (err) return res.status(400).json({ success: false, message: err });
  const cultivator = await User.findById(a.cultivatorId).select("name").lean();
  await T.issueIfComplete(a, cultivator?.name);
  a.inviteTokenHash = undefined;
  await a.save();
  res.json({ success: true, data: pub(a) });
};

// @route GET /api/tenancy  (as cultivator or landowner)
exports.list = async (req, res) => {
  const rows = await TenancyAgreement.find({ $or: [{ cultivatorId: req.user._id }, { landownerId: req.user._id }] }).sort({ createdAt: -1 }).populate("cultivatorId", "name").lean();
  res.json({ success: true, data: rows.map((a) => ({ ...pub(a), role: String(a.cultivatorId?._id || a.cultivatorId) === String(req.user._id) ? "cultivator" : "landowner", cultivator: { name: a.cultivatorId?.name } })) });
};

// @route POST /api/tenancy/:id/revoke { reason }
exports.revoke = async (req, res) => {
  const a = await TenancyAgreement.findOne({ _id: req.params.id, $or: [{ cultivatorId: req.user._id }, { landownerId: req.user._id }], status: { $in: ["pending_cultivator", "pending_landowner", "active"] } });
  if (!a) return res.status(404).json({ success: false, message: "Agreement not found" });
  a.status = "revoked"; a.revokedBy = req.user._id; a.revokedAt = new Date(); a.revokeReason = String(req.body?.reason || "").slice(0, 200);
  a.inviteTokenHash = undefined;
  await a.save();
  if (a.verifyCode) await require("../models/Verifiable").updateOne({ code: a.verifyCode }, { revoked: true, revokedReason: `Ended by ${req.user.name}${a.revokeReason ? `: ${a.revokeReason}` : ""}` });
  const other = String(a.cultivatorId) === String(req.user._id) ? a.landownerId : a.cultivatorId;
  if (other) await notify.send(other, { type: "tenancy", level: "high", title: "Agreement ended", body: `${req.user.name} ended the agreement for future income.`, data: { url: "/tenancy" }, dedupeKey: `tenancy|${a._id}|revoked` }).catch(() => {});
  res.json({ success: true, data: pub(a) });
};

// @route GET /api/tenancy/:id/pdf
exports.pdf = async (req, res) => {
  const a = await TenancyAgreement.findOne({ _id: req.params.id, $or: [{ cultivatorId: req.user._id }, { landownerId: req.user._id }] }).lean();
  if (!a) return res.status(404).json({ success: false, message: "Agreement not found" });
  const cultivator = await User.findById(a.cultivatorId).select("name").lean();
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="AgroVolt-Agreement-${a.verifyCode || a._id}.pdf"`);
  await T.renderPdf(a, cultivator, res);
};

// @route GET /api/tenancy/ledger  — every split payout I am part of
exports.ledger = async (req, res) => {
  const me = req.user._id;
  const lots = await SaleLot.find({ $or: [{ userId: me }, { "splits.userId": me }], status: "sold", "splits.0": { $exists: true } }).sort({ soldAt: -1 }).limit(100).lean();
  let energy = [], carbon = [];
  try { energy = await require("../models/EnergySettlement").find({ "splits.userId": me }).sort({ day: -1 }).limit(100).lean(); } catch { /* G4 */ }
  try { carbon = await require("../models/CarbonPayout").find({ "splits.userId": me }).sort({ createdAt: -1 }).limit(100).lean(); } catch { /* G1 */ }
  const rows = [
    ...lots.map((l) => ({ kind: "mandi", at: l.soldAt, ref: `${l.quantityQtl} qtl ${l.commodity}`, totalInr: l.payoutInr, splits: l.splits })),
    ...energy.map((e) => ({ kind: "solar", at: e.createdAt, ref: `${e.kwh} kWh · ${e.day}`, totalInr: e.amountInr, splits: e.splits })),
    ...carbon.map((c) => ({ kind: "carbon", at: c.createdAt, ref: `${c.tco2e} tCO₂e · ${c.batchCode}`, totalInr: c.netInr, splits: c.splits })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  const mineTotal = rows.reduce((s, r) => s + (r.splits.find((x) => String(x.userId) === String(me))?.amountInr || 0), 0);
  res.json({ success: true, data: { rows, myShareInr: mineTotal } });
};
