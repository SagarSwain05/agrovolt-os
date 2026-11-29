const crypto = require("crypto");
const Farm = require("../models/Farm");
const MsmeUnit = require("../models/MsmeUnit");
const DocRecord = require("../models/DocRecord");
const ClaimPacket = require("../models/ClaimPacket");
const QcBatch = require("../models/QcBatch");
const Invoice = require("../models/Invoice");
const udyog = require("../services/udyog");
const packs = require("../services/packs");
const verify = require("../services/verify");
const lens = require("../services/visionLens");

async function unitFor(user, { refresh = false } = {}) {
  let unit = await MsmeUnit.findOne({ userId: user._id });
  if (!unit) {
    const site = await Farm.findOne({ userId: user._id }).lean();
    unit = new MsmeUnit({ userId: user._id, name: user.organization || user.name, district: site?.location?.district, state: site?.location?.state });
    refresh = true;
  }
  if (refresh) await udyog.autofill(unit, user._id);
  await unit.save();
  return unit;
}
const packFor = async (user) => packs.forFarm(await Farm.findOne({ userId: user._id }).lean());

// ── Unit ────────────────────────────────────────────────────────────────────
exports.getUnit = async (req, res) => {
  const unit = await unitFor(req.user);
  const pack = await packFor(req.user);
  res.json({ success: true, data: { unit, clusters: pack.msme?.clusters || [], odop: pack.msme?.odop?.[unit.district] || null } });
};
exports.autofill = async (req, res) => res.json({ success: true, data: await unitFor(req.user, { refresh: true }) });
exports.updateUnit = async (req, res) => {
  const unit = await unitFor(req.user);
  const b = req.body || {};
  for (const k of ["name", "sector", "cluster", "district", "state", "address", "enterpriseType"]) if (b[k] !== undefined) unit[k] = String(b[k]).slice(0, 120) || undefined;
  for (const k of ["employees", "sanctionedLoadKw", "monthlyKwh", "tariffPerKwh", "solarKw", "annualExportFreightInr", "brandingBudgetInr", "projectCostInr", "efciInr", "termLoanInr", "infraCostInr"]) if (b[k] !== undefined) unit[k] = Number(b[k]) >= 0 ? Number(b[k]) : undefined;
  for (const k of ["newUnit", "exporter"]) if (b[k] !== undefined) unit[k] = !!b[k];
  if (["general", "women", "scst"].includes(b.ownerCategory)) unit.ownerCategory = b.ownerCategory;
  if (b.gstin !== undefined) {
    const g = String(b.gstin).toUpperCase().replace(/\s/g, "");
    if (g && !require("../services/docEngine").RE.gstin.test(g)) return res.status(400).json({ success: false, message: "GSTIN format looks wrong" });
    unit.gstin = g || undefined;
  }
  try { await unit.save(); } catch (e) { return res.status(400).json({ success: false, message: e.message }); }
  res.json({ success: true, data: unit });
};

// ── Subsidies & claims ──────────────────────────────────────────────────────
exports.subsidies = async (req, res) => {
  const unit = await unitFor(req.user);
  const docs = await DocRecord.find({ userId: req.user._id, status: "confirmed" }).lean();
  const m = udyog.match(unit.toObject(), docs, await packFor(req.user));
  res.json({ success: true, data: { ...m, unit: { name: unit.name, sector: unit.sector, district: unit.district, autoFilledFrom: unit.autoFilledFrom } } });
};

exports.explain = async (req, res) => {
  const llm = require("../services/llm");
  if (!llm.isConfigured()) return res.json({ success: true, data: { text: null } });
  const unit = await unitFor(req.user);
  const docs = await DocRecord.find({ userId: req.user._id, status: "confirmed" }).lean();
  const m = udyog.match(unit.toObject(), docs, await packFor(req.user));
  const lang = { en: "English", hi: "simple Hindi (Devanagari)", or: "simple Odia" }[req.user.language] || "simple Hindi (Devanagari)";
  const r = await llm.generate({ system: `You help small factory owners in India understand subsidies. Reply in ${lang}, 4–6 short sentences, no markdown, digits for numbers, never invent amounts beyond the data.`, text: `Unit: ${JSON.stringify({ name: unit.name, sector: unit.sector, district: unit.district })}. Matches: ${JSON.stringify(m.schemes.map((s) => ({ name: s.name.en || s.name, status: s.status, estimatedInr: s.estimatedInr, missingDocs: s.missingDocs, reasons: s.reasons })))}. Explain what they can claim first, what documents are missing, and the next step.`, maxTokens: 500 });
  res.json({ success: true, data: { text: r?.text || null } });
};

exports.createClaim = async (req, res) => {
  const unit = await unitFor(req.user);
  const docs = await DocRecord.find({ userId: req.user._id, status: "confirmed" }).lean();
  const m = udyog.match(unit.toObject(), docs, await packFor(req.user));
  const s = m.schemes.find((x) => x.id === req.params.schemeId);
  if (!s) return res.status(404).json({ success: false, message: "Scheme not found" });
  if (s.status === "not_eligible") return res.status(400).json({ success: false, message: "This unit is not eligible for this scheme" });
  const docList = docs.map((d) => ({ type: d.type, fileHash: d.fileHash, fields: d.fields }));
  const snapshot = { unit: unit.toObject(), scheme: s, docs: docList };
  const v = await verify.issue({
    kind: "claim", userId: req.user._id, title: `Claim packet — ${s.name.en || s.name}`, subject: unit.name,
    payload: snapshot,
    public: { scheme: s.name.en || s.name, agency: s.agency, unit: unit.name, udyam: unit.udyamNumber, district: unit.district, estimatedInr: s.estimatedInr, documents: docList.length, missingDocuments: s.missingDocs },
  });
  const c = await ClaimPacket.create({ userId: req.user._id, schemeId: s.id, snapshot, code: v.code });
  res.status(201).json({ success: true, data: { id: c._id, code: v.code } });
};

exports.claims = async (req, res) => {
  const rows = await ClaimPacket.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).lean();
  res.json({ success: true, data: rows.map((c) => ({ id: c._id, code: c.code, schemeId: c.schemeId, scheme: c.snapshot.scheme.name, estimatedInr: c.snapshot.scheme.estimatedInr, createdAt: c.createdAt })) });
};

exports.claimPdf = async (req, res) => {
  const c = await ClaimPacket.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!c) return res.status(404).json({ success: false, message: "Claim not found" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="AgroVolt-Claim-${c.code}.pdf"`);
  await udyog.claimPdf({ unit: c.snapshot.unit, user: req.user, scheme: c.snapshot.scheme, docs: c.snapshot.docs, code: c.code }, res);
};

// ── Visual QC station ───────────────────────────────────────────────────────
exports.startQc = async (req, res) => {
  const b = req.body || {};
  if (!b.product) return res.status(400).json({ success: false, message: "Product name is required" });
  await QcBatch.updateMany({ userId: req.user._id, status: "running", line: b.line || null }, { status: "closed", closedAt: new Date() });
  const q = await QcBatch.create({ userId: req.user._id, product: String(b.product).slice(0, 80), qcKind: ["fabric", "seal_label", "generic"].includes(b.qcKind) ? b.qcKind : "seal_label", line: b.line ? String(b.line).slice(0, 40) : undefined });
  res.status(201).json({ success: true, data: q });
};

exports.frame = async (req, res) => {
  try {
    const q = await QcBatch.findOne({ _id: req.params.id, userId: req.user._id, status: "running" });
    if (!q) return res.status(404).json({ success: false, message: "Batch not running" });
    const img = String(req.body?.image || "").replace(/^data:[^;]+;base64,/, "");
    if (!img || Buffer.byteLength(img, "base64") > 4 * 1024 * 1024) return res.status(400).json({ success: false, message: "Frame missing or too large" });
    const r = await lens.run("qc", [{ mimeType: "image/jpeg", data: img }], { qcKind: q.qcKind, product: q.product, lang: req.user.language });
    if (!r || !r.productVisible) {
      q.counts.unclear += 1; await q.save();
      return res.json({ success: true, data: { verdict: "unclear", counts: q.counts } });
    }
    q.counts.inspected += 1;
    if (r.pass) q.counts.passed += 1;
    else {
      q.counts.rejected += 1;
      for (const d of r.defects || []) q.defects.set(d.type.toLowerCase().slice(0, 40), (q.defects.get(d.type.toLowerCase().slice(0, 40)) || 0) + 1);
      q.rejects.push({ at: new Date(), imageHash: crypto.createHash("sha256").update(Buffer.from(img, "base64")).digest("hex"), defects: r.defects });
      if (q.rejects.length > 200) q.rejects.shift();
    }
    await q.save();
    res.json({ success: true, data: { verdict: r.pass ? "pass" : "reject", defects: r.defects, notes: r.notes, counts: q.counts } });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ success: false, message: e.message });
    console.error("[qc]", e);
    res.status(500).json({ success: false, message: "QC error" });
  }
};

exports.closeQc = async (req, res) => {
  const q = await QcBatch.findOneAndUpdate({ _id: req.params.id, userId: req.user._id }, { status: "closed", closedAt: new Date() }, { new: true });
  if (!q) return res.status(404).json({ success: false, message: "Batch not found" });
  res.json({ success: true, data: q });
};

exports.qcBatches = async (req, res) => {
  const rows = await QcBatch.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).select("-rejects").lean();
  res.json({ success: true, data: rows.map((r) => ({ ...r, rejectRatePct: r.counts.inspected ? Math.round((r.counts.rejected / r.counts.inspected) * 1000) / 10 : 0 })) });
};

// ── GST invoices ────────────────────────────────────────────────────────────
exports.createInvoice = async (req, res) => {
  const b = req.body || {};
  const items = (Array.isArray(b.items) ? b.items : []).filter((i) => i?.description && Number(i.qty) > 0 && Number(i.rate) >= 0).slice(0, 30);
  if (!b.buyer?.name || !items.length) return res.status(400).json({ success: false, message: "Buyer name and at least one item are required" });
  if (items.some((i) => ![0, 0.25, 3, 5, 12, 18, 28].includes(Number(i.gstPct)))) return res.status(400).json({ success: false, message: "GST rate must be 0, 0.25, 3, 5, 12, 18 or 28 %" });
  const re = require("../services/docEngine").RE.gstin;
  const buyerGstin = b.buyer.gstin ? String(b.buyer.gstin).toUpperCase() : undefined;
  if (buyerGstin && !re.test(buyerGstin)) return res.status(400).json({ success: false, message: "Buyer GSTIN format looks wrong" });
  const unit = await unitFor(req.user);
  const seller = { name: unit.name, gstin: unit.gstin, state: unit.state, address: unit.address, stateCode: unit.gstin?.slice(0, 2) || udyog.stateCode(unit.state) };
  const buyer = { name: String(b.buyer.name).slice(0, 100), gstin: buyerGstin, state: b.buyer.state, address: b.buyer.address ? String(b.buyer.address).slice(0, 160) : undefined };
  const built = udyog.buildInvoice({ seller, buyer, items });
  buyer.stateCode = built.buyerCode;
  const d = new Date();
  const fy = d.getMonth() >= 3 ? `${d.getFullYear()}-${String((d.getFullYear() + 1) % 100).padStart(2, "0")}` : `${d.getFullYear() - 1}-${String(d.getFullYear() % 100).padStart(2, "0")}`;
  const count = await Invoice.countDocuments({ userId: req.user._id, number: new RegExp(`^AV/${fy}/`) });
  const inv = await Invoice.create({
    userId: req.user._id, number: `AV/${fy}/${String(count + 1).padStart(4, "0")}`, seller, buyer, placeOfSupply: b.placeOfSupply || buyer.state,
    interState: built.interState, items: built.lines, totals: built.totals, passportCode: b.passportCode ? String(b.passportCode).slice(0, 20) : undefined,
  });
  res.status(201).json({ success: true, data: inv });
};

exports.invoices = async (req, res) => {
  const rows = await Invoice.find({ userId: req.user._id }).sort({ date: -1 }).limit(200).lean();
  const byMonth = {};
  for (const r of rows.filter((x) => x.status !== "cancelled")) {
    const m = new Date(r.date).toISOString().slice(0, 7);
    byMonth[m] ||= { month: m, invoices: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
    const t = byMonth[m]; t.invoices++; for (const k of ["taxable", "cgst", "sgst", "igst", "total"]) t[k] = Math.round((t[k] + r.totals[k]) * 100) / 100;
  }
  res.json({ success: true, data: { invoices: rows, monthly: Object.values(byMonth).sort((a, b) => b.month.localeCompare(a.month)) } });
};

exports.invoicePdf = async (req, res) => {
  const inv = await Invoice.findOne({ _id: req.params.id, userId: req.user._id }).lean();
  if (!inv) return res.status(404).json({ success: false, message: "Invoice not found" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${inv.number.replace(/\//g, "-")}.pdf"`);
  await udyog.invoicePdf(inv, res);
};

exports.invoiceStatus = async (req, res) => {
  if (!["paid", "cancelled", "issued"].includes(req.body?.status)) return res.status(400).json({ success: false, message: "Invalid status" });
  const inv = await Invoice.findOneAndUpdate({ _id: req.params.id, userId: req.user._id }, { status: req.body.status }, { new: true });
  if (!inv) return res.status(404).json({ success: false, message: "Invoice not found" });
  res.json({ success: true, data: inv });
};
