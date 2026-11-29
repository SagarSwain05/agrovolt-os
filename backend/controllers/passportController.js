const ProductBatch = require("../models/ProductBatch");
const Farm = require("../models/Farm");
const GradeReport = require("../models/GradeReport");
const gp = require("../services/greenPassport");
const packs = require("../services/packs");
const verify = require("../services/verify");

const num = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : undefined);

// @route GET /api/passport/factors
exports.factors = (req, res) => res.json({ success: true, data: { factors: gp.FACTORS, benchmarks: gp.BENCHMARK } });

// @route POST /api/passport  { productType, productName, quantity, unit, inputs, period, qualityCode?, autoP2P? }
exports.create = async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.productName || !gp.BENCHMARK[b.productType] || !(Number(b.quantity) > 0)) return res.status(400).json({ success: false, message: "productType, productName and quantity are required" });
    const farm = await Farm.findOne({ userId: req.user._id }).lean();
    const pack = packs.forFarm(farm);
    const i = b.inputs || {};
    const inputs = {
      gridKwh: num(i.gridKwh), solarOwnKwh: num(i.solarOwnKwh), solarP2pKwh: num(i.solarP2pKwh), dieselL: num(i.dieselL), lpgKg: num(i.lpgKg), furnaceOilL: num(i.furnaceOilL),
      nitrogenKg: num(i.nitrogenKg), packagingPlasticKg: num(i.packagingPlasticKg),
      transport: (Array.isArray(i.transport) ? i.transport : []).slice(0, 5).map((t) => ({ mode: ["road", "rail", "sea"].includes(t.mode) ? t.mode : "road", km: num(t.km) || 0, tonnes: num(t.tonnes) || 0 })),
    };
    const period = { from: b.period?.from ? new Date(b.period.from) : undefined, to: b.period?.to ? new Date(b.period.to) : undefined };
    if (b.autoP2P) inputs.solarP2pKwh = await gp.p2pKwh(req.user._id, period.from, period.to);
    let qualityCode;
    if (b.qualityCode) {
      const g = await GradeReport.findOne({ userId: req.user._id, verifyCode: String(b.qualityCode) }).lean();
      if (!g) return res.status(400).json({ success: false, message: "Quality certificate not found" });
      qualityCode = g.verifyCode;
    }
    const doc = new ProductBatch({
      ownerId: req.user._id, ownerRole: req.user.role, productType: b.productType, productName: String(b.productName).slice(0, 80), hsCode: b.hsCode ? String(b.hsCode).slice(0, 12) : undefined,
      quantity: Number(b.quantity), unit: ["kg", "qtl", "t", "pcs", "m"].includes(b.unit) ? b.unit : "kg", massKg: num(b.massKg), period, inputs,
      links: { qualityCode, farmId: farm?._id },
    });
    const c = gp.compute(doc.toObject(), pack);
    if (!c.massKg) return res.status(400).json({ success: false, message: "Enter the batch mass in kg for pieces / metres" });
    doc.massKg = c.massKg; doc.emissions = c.emissions; doc.factors = c.factors;
    const v = await verify.issue({
      kind: "passport", userId: req.user._id, refId: doc._id, title: `Green Passport — ${doc.productName}`, subject: req.user.organization || req.user.name,
      payload: { product: { type: doc.productType, name: doc.productName, hs: doc.hsCode, quantity: doc.quantity, unit: doc.unit, massKg: doc.massKg }, inputs, emissions: c.emissions, factors: c.factors, period, links: doc.links },
      public: {
        product: doc.productName, productType: doc.productType, quantity: `${doc.quantity} ${doc.unit}`, kgCo2ePerKg: c.emissions.perKg, kgCo2ePerTonne: c.emissions.perTonne,
        benchmarkPerKg: c.emissions.benchmarkPerKg, vsBenchmarkPct: c.emissions.reductionPct != null ? -c.emissions.reductionPct : null, renewableSharePct: c.emissions.renewableSharePct,
        direct: c.emissions.scope1Kg, indirect: c.emissions.scope2Kg, qualityCertificate: qualityCode || null, district: farm?.location?.district, state: farm?.location?.state,
      },
    });
    doc.verifyCode = v.code;
    await doc.save();
    res.status(201).json({ success: true, data: doc });
  } catch (e) {
    console.error("[passport]", e);
    res.status(500).json({ success: false, message: "Could not create the passport" });
  }
};

exports.list = async (req, res) => {
  res.json({ success: true, data: await ProductBatch.find({ ownerId: req.user._id }).sort({ createdAt: -1 }).limit(50).lean() });
};

exports.pdf = async (req, res) => {
  const b = await ProductBatch.findOne({ _id: req.params.id, ownerId: req.user._id }).lean();
  if (!b) return res.status(404).json({ success: false, message: "Passport not found" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="AgroVolt-GreenPassport-${b.verifyCode}.pdf"`);
  await gp.renderPdf(b, req.user, res);
};
