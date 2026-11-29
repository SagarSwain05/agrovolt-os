const Farm = require("../models/Farm");
const User = require("../models/User");
const GradeReport = require("../models/GradeReport");
const StorageFacility = require("../models/StorageFacility");
const StorageBooking = require("../models/StorageBooking");
const SaleLot = require("../models/SaleLot");
const PriceReport = require("../models/PriceReport");
const mandi = require("../services/mandiLens");
const verify = require("../services/verify");
const notify = require("../services/notify");
const packs = require("../services/packs");
const weather = require("../services/weatherService");
const qualityCert = require("../services/qualityCert");

const OPERATORS = ["fpo", "csc", "epc", "admin", "msme"];
const cropOf = (q) => String(q || "Wheat").replace(/[^A-Za-z ]/g, "").trim().replace(/^\w/, (c) => c.toUpperCase()) || "Wheat";

// @route GET /api/mandi/prices?crop=
exports.prices = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  res.json({ success: true, data: await mandi.prices(cropOf(req.query.crop), farm) });
};

// @route GET /api/mandi/hold-sell?crop=&qty=&grade=
exports.holdSell = async (req, res) => {
  try {
    const farm = await Farm.findOne({ userId: req.user._id }).lean();
    let forecast7 = [];
    try { forecast7 = (await weather.getForecast(farm.location.latitude, farm.location.longitude)).forecast.slice(0, 7); } catch { /* weather down */ }
    const grade = ["A", "FAQ", "B", "C"].includes(req.query.grade) ? req.query.grade : undefined;
    const data = await mandi.holdSell({ crop: cropOf(req.query.crop), quantityQtl: Math.max(0.1, Math.min(10000, Number(req.query.qty) || 10)), grade, farm, forecast7 });
    res.json({ success: true, data });
  } catch (e) {
    console.error("[hold-sell]", e);
    res.status(500).json({ success: false, message: "Could not compute advice" });
  }
};

// @route POST /api/mandi/report { crop, mandi, price, arrivals? }  (crowd price + arrival level)
exports.report = async (req, res) => {
  const { crop, mandi: m, price, arrivals, soldQty } = req.body || {};
  if (!crop || !m || !(Number(price) > 0)) return res.status(400).json({ success: false, message: "crop, mandi and price are required" });
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  const doc = await PriceReport.create({ userId: req.user._id, role: req.user.role, crop: cropOf(crop), mandi: String(m).slice(0, 80), district: farm?.location?.district, state: farm?.location?.state, price: Number(price), soldQty: Number(soldQty) || undefined, arrivals: ["light", "normal", "heavy"].includes(arrivals) ? arrivals : undefined });
  res.status(201).json({ success: true, data: doc });
};

// ── Quality certificates ────────────────────────────────────────────────────
// @route GET /api/mandi/grades
exports.grades = async (req, res) => {
  const rows = await GradeReport.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).lean();
  res.json({ success: true, data: rows });
};

// @route POST /api/mandi/grades/:id/certify { quantityQtl, lotName? }
exports.certify = async (req, res) => {
  const g = await GradeReport.findOne({ _id: req.params.id, userId: req.user._id });
  if (!g) return res.status(404).json({ success: false, message: "Grade report not found" });
  if (g.verifyCode) return res.json({ success: true, data: { code: g.verifyCode, url: verify.urlFor(g.verifyCode), id: g._id } });
  const qty = Number(req.body?.quantityQtl);
  if (!(qty > 0 && qty <= 10000)) return res.status(400).json({ success: false, message: "Enter the lot quantity in quintals" });
  g.quantityQtl = qty;
  g.lotName = String(req.body?.lotName || "").slice(0, 60) || undefined;
  const v = await verify.issue({
    kind: "quality", userId: req.user._id, refId: g._id, title: `${g.commodity} — Grade ${g.grade}`, subject: req.user.name,
    payload: { commodity: g.commodity, grade: g.grade, metrics: g.metrics, checks: g.checks, imageHashes: g.imageHashes, location: g.location, model: g.model, quantityQtl: qty, gradedAt: g.createdAt },
    public: {
      commodity: g.commodity, grade: g.grade, quantityQtl: qty, district: g.location?.district, state: g.location?.state,
      foreignMatterPct: g.metrics?.foreignMatterPct, damagedPct: g.metrics?.damagedPct, brokenShriveledPct: g.metrics?.brokenShriveledPct, weeviledPct: g.metrics?.weeviledPct,
      moisture: g.metrics?.moistureIndicator, gradedAt: g.createdAt, photoHash: g.imageHashes?.[0]?.slice(0, 16), spec: g.specSource,
    },
    expiresAt: new Date(Date.now() + 30 * 86400e3),
  });
  g.verifyCode = v.code;
  g.certifiedAt = new Date();
  await g.save();
  res.status(201).json({ success: true, data: { code: v.code, url: v.url, id: g._id } });
};

// @route GET /api/mandi/grades/:id/pdf
exports.certPdf = async (req, res) => {
  const g = await GradeReport.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!g?.verifyCode) return res.status(404).json({ success: false, message: "Certificate not issued" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="AgroVolt-Quality-${g.verifyCode}.pdf"`);
  await qualityCert.render(g, req.user, res);
};

// ── Storage ─────────────────────────────────────────────────────────────────
// @route GET /api/mandi/storage?crop=
exports.storage = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  res.json({ success: true, data: await mandi.storageNear(cropOf(req.query.crop), farm, { limit: 10 }) });
};

// @route POST /api/mandi/storage  (operators list a facility)
exports.listFacility = async (req, res) => {
  if (!OPERATORS.includes(req.user.role)) return res.status(403).json({ success: false, message: "Only FPO / CSC / storage operators can list storage" });
  const b = req.body || {};
  const types = ["solar_cold_room", "cold_storage", "warehouse_wdra", "warehouse", "ventilated_store"];
  if (!b.name || !types.includes(b.type) || !(Number(b.capacityT) > 0) || !(Number(b.ratePerQtlPerMonth) >= 0)) return res.status(400).json({ success: false, message: "name, type, capacityT and ratePerQtlPerMonth are required" });
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  const lat = Number(b.latitude) || farm?.location?.latitude, lon = Number(b.longitude) || farm?.location?.longitude;
  const f = await StorageFacility.create({
    operatorId: req.user._id, name: String(b.name).slice(0, 80), type: b.type, district: b.district || farm?.location?.district, state: b.state || farm?.location?.state,
    location: { latitude: lat, longitude: lon }, capacityT: Number(b.capacityT), availableT: Number(b.availableT ?? b.capacityT), ratePerQtlPerMonth: Number(b.ratePerQtlPerMonth),
    commodities: Array.isArray(b.commodities) ? b.commodities.map(cropOf).slice(0, 20) : [], wdraRegistered: !!b.wdraRegistered, solarPowered: !!b.solarPowered, contactPhone: b.contactPhone,
  });
  res.status(201).json({ success: true, data: f });
};

// @route POST /api/mandi/storage/:id/book { commodity, quantityQtl, months, qualityCode? }
exports.book = async (req, res) => {
  const b = req.body || {};
  const qty = Number(b.quantityQtl), months = Math.max(0.25, Math.min(12, Number(b.months) || 1));
  if (!(qty > 0)) return res.status(400).json({ success: false, message: "quantityQtl is required" });
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  let facility = null, packFacility = null;
  if (/^[a-f0-9]{24}$/i.test(req.params.id)) facility = await StorageFacility.findOne({ _id: req.params.id, isActive: true }).lean();
  if (!facility) packFacility = (packs.forFarm(farm).storage || []).find((s) => s.id === req.params.id);
  if (!facility && !packFacility) return res.status(404).json({ success: false, message: "Facility not found" });
  const rate = facility?.ratePerQtlPerMonth ?? packFacility.ratePerQtlPerMonth;
  if (facility && facility.availableT != null && qty / 10 > facility.availableT) return res.status(409).json({ success: false, message: "Not enough space available" });
  const booking = await StorageBooking.create({
    userId: req.user._id, facilityId: facility?._id, packFacilityId: packFacility?.id, facilityName: facility?.name || packFacility.name, operatorId: facility?.operatorId,
    commodity: cropOf(b.commodity), quantityQtl: qty, months, estCostInr: Math.round(rate * qty * months), qualityCode: b.qualityCode ? String(b.qualityCode).slice(0, 20) : undefined,
    status: "requested", note: packFacility ? "Sample facility from the regional pack — request recorded; operator onboarding pending" : undefined,
  });
  if (facility?.operatorId) {
    await notify.send(facility.operatorId, { type: "storage", level: "medium", title: "New storage request", body: `${req.user.name}: ${qty} qtl ${booking.commodity} for ${months} month(s) at ${booking.facilityName}.`, data: { url: "/mandi?tab=storage", bookingId: String(booking._id) }, dedupeKey: `book|${booking._id}` }).catch(() => {});
  }
  res.status(201).json({ success: true, data: booking });
};

// @route GET /api/mandi/bookings  (mine + requests for my facilities)
exports.bookings = async (req, res) => {
  const [mine, incoming] = await Promise.all([
    StorageBooking.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).lean(),
    StorageBooking.find({ operatorId: req.user._id }).sort({ createdAt: -1 }).limit(50).populate("userId", "name phone").lean(),
  ]);
  res.json({ success: true, data: { mine, incoming } });
};

// @route PUT /api/mandi/bookings/:id { status }
exports.updateBooking = async (req, res) => {
  const b = await StorageBooking.findById(req.params.id);
  if (!b) return res.status(404).json({ success: false, message: "Booking not found" });
  const isOwner = String(b.userId) === String(req.user._id), isOperator = String(b.operatorId) === String(req.user._id);
  const next = String(req.body?.status || "");
  const allowed = isOperator ? ["accepted", "rejected", "stored", "released"] : isOwner ? ["cancelled"] : [];
  if (!allowed.includes(next)) return res.status(403).json({ success: false, message: "Not allowed" });
  if (isOperator && next === "accepted" && b.facilityId) {
    const f = await StorageFacility.findById(b.facilityId);
    if (f) { f.availableT = Math.max(0, (f.availableT ?? f.capacityT) - b.quantityQtl / 10); await f.save(); }
  }
  b.status = next;
  await b.save();
  if (isOperator) await notify.send(b.userId, { type: "storage", level: "medium", title: `Storage ${next}`, body: `${b.facilityName}: ${b.quantityQtl} qtl ${b.commodity} — ${next}.`, data: { url: "/mandi?tab=storage" }, dedupeKey: `book|${b._id}|${next}` }).catch(() => {});
  res.json({ success: true, data: b });
};

// ── Sale lots (e-NAM prep) ──────────────────────────────────────────────────
// @route POST /api/mandi/lots { commodity, quantityQtl, qualityCode?, mandi?, enam? }
exports.createLot = async (req, res) => {
  const b = req.body || {};
  const qty = Number(b.quantityQtl);
  if (!b.commodity || !(qty > 0)) return res.status(400).json({ success: false, message: "commodity and quantityQtl are required" });
  let grade;
  if (b.qualityCode) {
    const g = await GradeReport.findOne({ userId: req.user._id, verifyCode: String(b.qualityCode) }).lean();
    if (!g) return res.status(400).json({ success: false, message: "Quality certificate not found" });
    grade = g.grade;
  }
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  const lot = await SaleLot.create({ userId: req.user._id, farmId: farm?._id, commodity: cropOf(b.commodity), quantityQtl: qty, qualityCode: b.qualityCode, grade, mandi: b.mandi ? String(b.mandi).slice(0, 80) : undefined, enam: !!b.enam, expectedPrice: Number(b.expectedPrice) || undefined, status: b.enam ? "listed" : "draft" });
  res.status(201).json({ success: true, data: { ...lot.toObject(), enamUrl: "https://enam.gov.in/web/" } });
};

// @route GET /api/mandi/lots
exports.lots = async (req, res) => {
  res.json({ success: true, data: await SaleLot.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).lean() });
};

// @route PUT /api/mandi/lots/:id/sold { pricePerQtl, buyer? }
exports.soldLot = async (req, res) => {
  const lot = await SaleLot.findOne({ _id: req.params.id, userId: req.user._id });
  if (!lot) return res.status(404).json({ success: false, message: "Lot not found" });
  const price = Number(req.body?.pricePerQtl);
  if (!(price > 0)) return res.status(400).json({ success: false, message: "pricePerQtl is required" });
  lot.status = "sold"; lot.soldPricePerQtl = price; lot.soldAt = new Date(); lot.buyer = String(req.body?.buyer || "").slice(0, 80) || undefined;
  lot.payoutInr = Math.round(price * lot.quantityQtl);
  // Revenue split with a landowner when a dual-consent tenancy agreement covers this farm
  try { lot.splits = await require("../services/tenancy").splitFor(req.user._id, "mandi", lot.payoutInr); } catch { lot.splits = []; }
  await lot.save();
  // The sale price is also a crowd price report for neighbours
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  if (lot.mandi) await PriceReport.create({ userId: req.user._id, role: req.user.role, crop: lot.commodity, mandi: lot.mandi, district: farm?.location?.district, state: farm?.location?.state, price, soldQty: lot.quantityQtl }).catch(() => {});
  res.json({ success: true, data: lot });
};
