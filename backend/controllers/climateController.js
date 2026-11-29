const Farm = require("../models/Farm");
const ClimateTrigger = require("../models/ClimateTrigger");
const parametric = require("../services/parametric");
const packs = require("../services/packs");

// @route GET /api/climate/triggers
exports.mine = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  const pack = packs.forFarm(farm);
  const rows = await ClimateTrigger.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).lean();
  res.json({ success: true, data: { triggers: rows, rules: pack.parametric } });
};

// @route POST /api/climate/check  — evaluate now (also runs daily in the scheduler)
exports.check = async (req, res) => {
  try {
    const farm = await Farm.findOne({ userId: req.user._id });
    if (!farm || farm.kind === "site") return res.status(404).json({ success: false, message: "Farm not found" });
    const created = await parametric.evaluate(farm, req.user);
    res.json({ success: true, data: { created: created.length, triggers: created } });
  } catch (e) {
    console.error("[climate]", e.message);
    res.status(503).json({ success: false, message: "Weather data unavailable right now" });
  }
};

// @route GET /api/climate/partner  — triggers for my linked farms (FPO fund / insurer view)
exports.partner = async (req, res) => {
  if (!["fpo", "csc", "epc", "insurer", "admin"].includes(req.user.role)) return res.status(403).json({ success: false, message: "Partner account required" });
  const q = req.user.role === "insurer" || req.user.role === "admin" ? {} : { farmId: { $in: (await Farm.find({ epcPartnerId: req.user._id }).select("_id").lean()).map((f) => f._id) } };
  res.json({ success: true, data: await ClimateTrigger.find(q).sort({ createdAt: -1 }).limit(100).populate("userId", "name phone").lean() });
};

// @route PUT /api/climate/triggers/:id/payout { status, amountInr?, ref? }
exports.payout = async (req, res) => {
  const t = await ClimateTrigger.findById(req.params.id);
  if (!t) return res.status(404).json({ success: false, message: "Trigger not found" });
  const farm = await Farm.findById(t.farmId).select("epcPartnerId").lean();
  const allowed = req.user.role === "insurer" || req.user.role === "admin" || String(farm?.epcPartnerId) === String(req.user._id);
  if (!allowed) return res.status(403).json({ success: false, message: "Not allowed" });
  const next = String(req.body?.status || "");
  if (!["under_review", "paid", "rejected"].includes(next)) return res.status(400).json({ success: false, message: "Invalid status" });
  t.payout = { status: next, amountInr: Number(req.body?.amountInr) || undefined, ref: String(req.body?.ref || "").slice(0, 40) || undefined, by: req.user._id, at: new Date() };
  await t.save();
  await require("../services/notify").send(t.userId, { type: "climate_trigger", level: "high", title: next === "paid" ? "Climate relief paid" : `Climate relief ${next.replace("_", " ")}`, body: `${t.verifyCode}${t.payout.amountInr ? ` · ₹${t.payout.amountInr}` : ""}${t.payout.ref ? ` · ref ${t.payout.ref}` : ""}`, data: { url: "/climate" }, dedupeKey: `ctpay|${t._id}|${next}` }).catch(() => {});
  res.json({ success: true, data: t });
};
