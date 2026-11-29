const crypto = require("crypto");
const Farm = require("../models/Farm");
const LensScan = require("../models/LensScan");
const GradeReport = require("../models/GradeReport");
const DiseaseScan = require("../models/DiseaseScan");
const lens = require("../services/visionLens");
const packs = require("../services/packs");

const MAX_IMAGE = 6 * 1024 * 1024, MAX_TOTAL = 20 * 1024 * 1024;
const sha = (b64) => crypto.createHash("sha256").update(Buffer.from(b64, "base64")).digest("hex");

// @route POST /api/lens/:mode   { images:[{mimeType,data}], commodity?, qcKind?, product?, drone?, location?, lang? }
exports.analyse = async (req, res) => {
  try {
    const mode = req.params.mode;
    if (!lens.MODES.includes(mode)) return res.status(400).json({ success: false, message: "Unknown Lens mode" });
    const images = (Array.isArray(req.body?.images) ? req.body.images : req.body?.image ? [{ mimeType: "image/jpeg", data: req.body.image }] : [])
      .slice(0, 4).map((i) => ({ mimeType: /^image\/(jpeg|png|webp)$/.test(i?.mimeType) ? i.mimeType : "image/jpeg", data: String(i?.data || "").replace(/^data:[^;]+;base64,/, "") }))
      .filter((i) => i.data);
    if (!images.length) return res.status(400).json({ success: false, message: "Add a photo" });
    let total = 0;
    for (const i of images) { const n = Buffer.byteLength(i.data, "base64"); total += n; if (n > MAX_IMAGE) return res.status(413).json({ success: false, message: "Photo too large (max 6 MB)" }); }
    if (total > MAX_TOTAL) return res.status(413).json({ success: false, message: "Photos too large" });

    const farm = await Farm.findOne({ userId: req.user._id }).lean();
    const pack = packs.forFarm(farm);
    const drone = req.body?.drone && typeof req.body.drone === "object" ? {
      operatorName: String(req.body.drone.operatorName || "").slice(0, 80) || undefined,
      droneUin: String(req.body.drone.droneUin || "").slice(0, 40) || undefined,
      rptoCertificate: String(req.body.drone.rptoCertificate || "").slice(0, 40) || undefined,
      altitudeM: Number(req.body.drone.altitudeM) || undefined,
    } : null;
    const result = await lens.run(mode, images, {
      farm, pack, commodity: req.body?.commodity, qcKind: req.body?.qcKind, product: req.body?.product,
      drone: !!drone, lang: req.body?.lang || req.user.language,
    });
    if (!result) return res.status(502).json({ success: false, message: "Could not analyse the photo. Try again with better light." });

    const imageHashes = images.map((i) => sha(i.data));
    const loc = req.body?.location && Number.isFinite(Number(req.body.location.latitude)) ? { latitude: Number(req.body.location.latitude), longitude: Number(req.body.location.longitude) } : undefined;
    const scan = await LensScan.create({ userId: req.user._id, farmId: farm?._id, mode, imageHashes, source: drone ? "drone" : "phone", drone: drone || undefined, location: loc, model: result.model, result });

    let gradeReport = null;
    if (mode === "grain" && !result.needsRetake && result.grade) {
      gradeReport = await GradeReport.create({
        userId: req.user._id, farmId: farm?._id, lensScanId: scan._id, commodity: result.commodity || "Unknown", metrics: result.metrics, spec: result.spec, specSource: result.specSource,
        grade: result.grade, priceImpactPct: result.priceImpactPct, checks: result.checks, imageHashes, model: result.model,
        location: { ...(loc || { latitude: farm?.location?.latitude, longitude: farm?.location?.longitude }), district: farm?.location?.district, state: farm?.location?.state },
      });
    }
    // Crop problems seen in a dual scan feed the scan history and the district outbreak radar
    if (mode === "dual" && farm && result.crop?.cropVisible && result.crop.diseaseSuspected && !/^none$/i.test(result.crop.diseaseSuspected) && result.crop.severity !== "none") {
      await DiseaseScan.create({
        farmId: farm._id, cropName: result.crop.cropName || "Unknown", imageUrl: "not-stored", detectedDisease: result.crop.diseaseSuspected,
        confidenceScore: Math.round((result.crop.confidence || 0) * 100), treatment: "", severity: ["low", "medium", "high"].includes(result.crop.severity) ? result.crop.severity : "low", status: "pending",
      }).catch(() => {});
    }
    res.json({ success: true, data: { scanId: scan._id, gradeReportId: gradeReport?._id, ...result } });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ success: false, message: e.message });
    console.error("[lens]", e);
    res.status(500).json({ success: false, message: "Lens error" });
  }
};

// @route GET /api/lens/history?mode=
exports.history = async (req, res) => {
  const q = { userId: req.user._id };
  if (req.query.mode) q.mode = String(req.query.mode);
  const rows = await LensScan.find(q).sort({ createdAt: -1 }).limit(30).select("mode source createdAt result.economics result.grade result.commodity result.pass result.panel.soilingPct result.crop.diseaseSuspected result.summary").lean();
  res.json({ success: true, data: rows });
};
