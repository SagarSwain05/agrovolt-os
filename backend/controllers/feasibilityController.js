const Farm = require("../models/Farm");
const User = require("../models/User");
const LandRecord = require("../models/LandRecord");
const Dpr = require("../models/Dpr");
const feasibility = require("../services/feasibility");
const verify = require("../services/verify");
const dprPdf = require("../services/dpr");

function overridesFrom(body = {}) {
  const o = {};
  if (Number(body.areaAcres) > 0) o.areaAcres = Math.min(5000, Number(body.areaAcres));
  if (body.pump && typeof body.pump === "object") {
    o.pump = { source: ["none", "diesel", "grid", "solar"].includes(body.pump.source) ? body.pump.source : "none" };
    if (Number(body.pump.hp) > 0) o.pump.hp = Math.min(10, Number(body.pump.hp));
    if (Number(body.pump.headM) > 0) o.pump.headM = Math.min(150, Number(body.pump.headM));
  }
  if (["small", "marginal", "scst", "other"].includes(body.category)) o.category = body.category;
  if (["cultivated", "fallow", "barren"].includes(body.landType)) o.landType = body.landType;
  if (Number(body.agrivoltaicKw) > 0) o.agrivoltaicKw = Number(body.agrivoltaicKw);
  if (Array.isArray(body.crops)) o.crops = body.crops.slice(0, 6).map(String);
  return o;
}

// @route POST /api/feasibility   (signed in: uses the farm; body overrides)
exports.assess = async (req, res) => {
  try {
    const farm = await Farm.findOne({ userId: req.user._id });
    if (!farm) return res.status(404).json({ success: false, message: "Farm not found" });
    const o = overridesFrom(req.body);
    if (o.pump && req.body.savePump) { farm.pump = o.pump; await farm.save(); }
    const data = await feasibility.assessFarm(farm, req.user, o);
    res.json({ success: true, data });
  } catch (e) {
    console.error("[feasibility]", e.message);
    res.status(500).json({ success: false, message: "Could not compute feasibility" });
  }
};

// @route POST /api/feasibility/quick  (public: lat/lon/state/acres — used by CSC kiosks & WhatsApp)
exports.quick = async (req, res) => {
  const b = req.body || {};
  const lat = Number(b.lat), lon = Number(b.lon);
  if (!(lat >= 6 && lat <= 37.5 && lon >= 68 && lon <= 97.5)) return res.status(400).json({ success: false, message: "lat/lon inside India required" });
  const data = await feasibility.assess({ lat, lon, state: b.state, district: b.district, lang: b.lang, ...overridesFrom(b) });
  res.json({ success: true, data });
};

// @route POST /api/feasibility/dpr  { optionId?, ...overrides }
exports.createDpr = async (req, res) => {
  try {
    const farm = await Farm.findOne({ userId: req.user._id });
    if (!farm) return res.status(404).json({ success: false, message: "Farm not found" });
    // DPRs go to agencies and banks: always English
    const assessment = await feasibility.assessFarm(farm, req.user, { ...overridesFrom(req.body), lang: "en" });
    const optionId = assessment.options.some((o) => o.id === req.body?.optionId) ? req.body.optionId : assessment.recommended;
    const opt = assessment.options.find((o) => o.id === optionId);
    const lands = await LandRecord.find({ _id: { $in: farm.landRecordIds || [] } }).lean();
    const user = await User.findById(req.user._id).lean();
    const applicant = { name: user.name, phone: user.phone, email: user.email, agristackId: user.agristackId, agristackVerified: user.agristackVerified, category: assessment.input.category };
    const land = lands.map((l) => ({ khasraNumbers: l.khasraNumbers, ownerNames: l.ownerNames, village: l.village, tehsil: l.tehsil, district: l.district, areaAcres: l.areaAcres, landType: l.landType }));
    const v = await verify.issue({
      kind: "dpr", userId: user._id, title: `DPR — ${opt?.title || "Solar project"}`, subject: user.name,
      payload: { applicant, land, optionId, option: opt, input: assessment.input, solar: assessment.solar, generatedAt: assessment.generatedAt },
      public: {
        option: opt?.title, component: opt?.component, sizing: opt?.sizing, district: assessment.input.district, state: assessment.input.state,
        areaAcres: assessment.input.areaAcres, capexInr: opt?.capexInr, subsidyInr: opt?.subsidyInr, farmerShareInr: opt?.farmerShareInr,
        paybackYears: opt?.paybackYears, landRecords: land.length, agristack: !!applicant.agristackId,
      },
    });
    const dpr = await Dpr.create({ userId: user._id, farmId: farm._id, optionId, applicant, land, assessment, verifyCode: v.code, hash: v.hash });
    await require("../models/Verifiable").updateOne({ code: v.code }, { refId: dpr._id });
    res.status(201).json({ success: true, data: { id: dpr._id, code: v.code, url: v.url, optionId, option: opt?.title } });
  } catch (e) {
    console.error("[dpr]", e);
    res.status(500).json({ success: false, message: "Could not create the DPR" });
  }
};

// @route GET /api/feasibility/dpr
exports.listDpr = async (req, res) => {
  const rows = await Dpr.find({ userId: req.user._id }).sort({ createdAt: -1 }).select("optionId verifyCode createdAt assessment.options.id assessment.options.title assessment.options.farmerShareInr").lean();
  res.json({ success: true, data: rows.map((d) => { const o = d.assessment.options.find((x) => x.id === d.optionId) || {}; return { id: d._id, code: d.verifyCode, createdAt: d.createdAt, option: o.title, farmerShareInr: o.farmerShareInr }; }) });
};

// @route GET /api/feasibility/dpr/:id/pdf
exports.dprPdf = async (req, res) => {
  const dpr = await Dpr.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!dpr) return res.status(404).json({ success: false, message: "DPR not found" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="AgroVolt-DPR-${dpr.verifyCode}.pdf"`);
  await dprPdf.render(dpr, res);
};
