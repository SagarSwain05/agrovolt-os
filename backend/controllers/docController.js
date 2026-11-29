const DocRecord = require("../models/DocRecord");
const LandRecord = require("../models/LandRecord");
const Farm = require("../models/Farm");
const User = require("../models/User");
const engine = require("../services/docEngine");
const { geocode } = require("../services/geocodeText");

const MAX_BYTES = 12 * 1024 * 1024;

// @route POST /api/docs/extract  { type, file: { mimeType, data(base64) } }
exports.extract = async (req, res) => {
  try {
    const { type, file } = req.body || {};
    if (!engine.TYPES[type]) return res.status(400).json({ success: false, message: "Unknown document type" });
    if (!file?.data) return res.status(400).json({ success: false, message: "file is required" });
    const data = String(file.data).replace(/^data:[^;]+;base64,/, "");
    const size = Buffer.byteLength(data, "base64");
    if (size > MAX_BYTES) return res.status(413).json({ success: false, message: "File too large (max 12 MB)" });
    const fileHash = engine.hashOf(data);
    const out = await engine.extract(type, { mimeType: file.mimeType, data }, req.user.language);
    const doc = await DocRecord.create({
      userId: req.user._id, type, fileHash, mimeType: file.mimeType, sizeBytes: size,
      engine: out.engine, model: out.model, fields: out.fields, warnings: out.warnings, confidence: out.confidence,
    });
    res.status(201).json({ success: true, data: doc });
  } catch (e) {
    res.status(e.status || 500).json({ success: false, message: e.status ? e.message : "Could not read the document" });
  }
};

// @route POST /api/docs/manual  { type, fields }  — no file (manual entry)
exports.manual = async (req, res) => {
  const { type, fields } = req.body || {};
  if (!engine.TYPES[type]) return res.status(400).json({ success: false, message: "Unknown document type" });
  const n = engine.normalise(type, fields || {});
  const doc = await DocRecord.create({
    userId: req.user._id, type, fileHash: engine.hashOf(Buffer.from(JSON.stringify(fields || {})).toString("base64")),
    engine: "manual", fields: n.fields, warnings: n.warnings,
  });
  res.status(201).json({ success: true, data: doc });
};

async function applyKhasra(user, doc, { applyToFarm, relation }) {
  const f = doc.fields;
  const farm = await Farm.findOne({ userId: user._id });
  let land = await LandRecord.findOne({ docId: doc._id });
  const set = {
    userId: user._id, farmId: farm?._id, docId: doc._id,
    ownerNames: f.ownerNames || [], khasraNumbers: f.khasraNumbers || [], khataNumber: f.khataNumber || undefined,
    areaHectare: f.areaHectare || undefined, areaAcres: f.areaAcres || undefined,
    village: f.village || undefined, tehsil: f.tehsil || undefined, district: f.district || undefined, state: f.state || undefined,
    landType: f.landType || "unknown", recordYear: f.recordYear || undefined, encumbrance: f.encumbrance || undefined,
    relation: ["owner", "co_owner", "tenant", "family"].includes(relation) ? relation : "owner",
  };
  if (!land) land = new LandRecord(set); else land.set(set);
  if (!land.plot?.latitude) {
    const g = await geocode([f.village, f.tehsil, f.district, f.state || farm?.location?.state]);
    if (g) land.plot = { latitude: g.latitude, longitude: g.longitude, source: "geocode" };
  }
  await land.save();
  if (farm) {
    if (!farm.landRecordIds.some((id) => String(id) === String(land._id))) farm.landRecordIds.push(land._id);
    if (applyToFarm) {
      const all = await LandRecord.find({ _id: { $in: farm.landRecordIds } }).lean();
      const acres = all.reduce((s, l) => s + (l.areaAcres || 0), 0);
      if (acres > 0) farm.farmSize = Math.round(acres * 100) / 100;
      for (const k of ["village", "tehsil", "district", "state"]) if (f[k]) farm.location[k] = String(f[k]).slice(0, 120);
      if (land.plot?.latitude && farm.kind !== "site") { farm.location.latitude = land.plot.latitude; farm.location.longitude = land.plot.longitude; }
    }
    await farm.save();
  }
  return land;
}

// @route PUT /api/docs/:id  { fields, applyToFarm?, relation? }  — user confirms/edits
exports.confirm = async (req, res) => {
  const doc = await DocRecord.findOne({ _id: req.params.id, userId: req.user._id });
  if (!doc) return res.status(404).json({ success: false, message: "Document not found" });
  const n = engine.normalise(doc.type, { ...doc.fields, ...(req.body?.fields || {}) });
  doc.fields = n.fields;
  doc.warnings = n.warnings;
  doc.status = "confirmed";
  doc.confirmedAt = new Date();
  doc.markModified("fields");
  await doc.save();
  let land = null;
  if (doc.type === "khasra") land = await applyKhasra(req.user, doc, req.body || {});
  if (doc.type === "agristack" && doc.fields.farmerId) {
    await User.updateOne({ _id: req.user._id }, { agristackId: doc.fields.farmerId, agristackVerified: "document" });
  }
  res.json({ success: true, data: { doc, land } });
};

// @route GET /api/docs?type=
exports.list = async (req, res) => {
  const q = { userId: req.user._id };
  if (req.query.type) q.type = String(req.query.type);
  const docs = await DocRecord.find(q).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, data: docs });
};

// @route DELETE /api/docs/:id
exports.remove = async (req, res) => {
  const doc = await DocRecord.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (doc?.type === "khasra") {
    const land = await LandRecord.findOneAndDelete({ docId: doc._id });
    if (land) await Farm.updateOne({ userId: req.user._id }, { $pull: { landRecordIds: land._id } });
  }
  res.json({ success: true });
};

// @route GET /api/land
exports.lands = async (req, res) => {
  res.json({ success: true, data: await LandRecord.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean() });
};

// @route PUT /api/land/:id/plot  { latitude, longitude, source: 'gps'|'manual' }
exports.setPlot = async (req, res) => {
  const lat = Number(req.body?.latitude), lon = Number(req.body?.longitude);
  if (!(lat >= 6 && lat <= 37.5 && lon >= 68 && lon <= 97.5)) return res.status(400).json({ success: false, message: "Location must be inside India" });
  const land = await LandRecord.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { plot: { latitude: lat, longitude: lon, source: req.body?.source === "gps" ? "gps" : "manual" } },
    { new: true }
  );
  if (!land) return res.status(404).json({ success: false, message: "Land record not found" });
  if (req.body?.applyToFarm) await Farm.updateOne({ userId: req.user._id, kind: "farm" }, { "location.latitude": lat, "location.longitude": lon });
  res.json({ success: true, data: land });
};

exports.types = (req, res) => res.json({ success: true, data: Object.entries(engine.TYPES).map(([id, t]) => ({ id, label: t.label, fields: Object.keys(t.props) })) });
