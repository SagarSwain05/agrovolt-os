const crypto = require("crypto");
const User = require("../models/User");
const Farm = require("../models/Farm");
const TechnicianProfile = require("../models/TechnicianProfile");
const SkillAttempt = require("../models/SkillAttempt");
const Job = require("../models/Job");
const HiringPost = require("../models/HiringPost");
const kaushal = require("../services/kaushal");
const notify = require("../services/notify");
const packs = require("../services/packs");
const i18n = require("../services/i18n");

const lang = (req) => i18n.normLang(req.query.lang || req.body?.lang || req.user?.language);
async function profileFor(user) {
  let p = await TechnicianProfile.findOne({ userId: user._id });
  if (!p) p = await TechnicianProfile.create({ userId: user._id, languages: [user.language || "hi"] });
  return p;
}
const verifiedSkills = (p) => {
  const tracks = new Set((p.verifiedTracks || []).map((v) => v.track));
  return Object.entries(kaushal.labs.jobSkills).filter(([, s]) => s.tracks.some((t) => tracks.has(t))).map(([id]) => id);
};

// ── Labs & exam ─────────────────────────────────────────────────────────────
exports.tracks = (req, res) => res.json({ success: true, data: { tracks: kaushal.tracksFor(lang(req)), jobSkills: kaushal.jobSkills(lang(req)), source: kaushal.labs.source } });

exports.getProfile = async (req, res) => {
  const p = await profileFor(req.user);
  res.json({ success: true, data: { ...p.toObject(), verifiedSkills: verifiedSkills(p) } });
};

exports.updateProfile = async (req, res) => {
  const p = await profileFor(req.user);
  const b = req.body || {};
  if (b.itiTrade !== undefined) p.itiTrade = String(b.itiTrade).slice(0, 60);
  if (b.itiYear !== undefined) p.itiYear = Number(b.itiYear) || undefined;
  if (Array.isArray(b.claimedSkills)) p.claimedSkills = b.claimedSkills.filter((s) => kaushal.labs.jobSkills[s]);
  if (Array.isArray(b.languages)) p.languages = b.languages.slice(0, 5).map(String);
  if (b.serviceRadiusKm !== undefined) p.serviceRadiusKm = Math.max(1, Math.min(300, Number(b.serviceRadiusKm) || 30));
  if (b.available !== undefined) p.available = !!b.available;
  if (b.bio !== undefined) p.bio = String(b.bio).slice(0, 300);
  await p.save();
  res.json({ success: true, data: { ...p.toObject(), verifiedSkills: verifiedSkills(p) } });
};

// @route POST /api/kaushal/attempts { track, video:{mimeType,data}, durationSec }
exports.attempt = async (req, res) => {
  try {
    const { track, video, durationSec } = req.body || {};
    if (Number(durationSec) > 75) return res.status(400).json({ success: false, message: "Keep the video under 60 seconds" });
    const data = String(video?.data || "").replace(/^data:[^;]+;base64,/, "");
    const out = await kaushal.evaluate(track, { mimeType: video?.mimeType, data }, lang(req));
    const a = await SkillAttempt.create({
      userId: req.user._id, track, videoHash: crypto.createHash("sha256").update(Buffer.from(data, "base64")).digest("hex"), durationSec: Number(durationSec) || undefined,
      model: out.model, matchesTask: out.matchesTask, steps: out.steps, safetyViolations: out.safetyViolations, score: out.score, passed: out.passed, needsRetake: out.needsRetake, feedback: out.feedback,
    });
    let passport = null;
    if (out.passed) {
      const p = await profileFor(req.user);
      p.verifiedTracks = [...p.verifiedTracks.filter((v) => v.track !== track), { track, score: out.score, attemptId: a._id, passedAt: new Date() }];
      passport = await kaushal.issuePassport(req.user, p);
    }
    res.status(201).json({ success: true, data: { ...a.toObject(), passportCode: passport?.code || null } });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ success: false, message: e.message });
    console.error("[kaushal]", e);
    res.status(500).json({ success: false, message: "Exam error" });
  }
};

exports.attempts = async (req, res) => {
  res.json({ success: true, data: await SkillAttempt.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(30).lean() });
};

// @route GET /api/kaushal/technicians?skill=&km=  (directory for farmers, MSMEs, EPCs)
exports.directory = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  const skill = kaushal.labs.jobSkills[req.query.skill] ? req.query.skill : "panel_cleaning";
  const rows = await kaushal.techniciansNear({ skill, lat: farm?.location?.latitude, lon: farm?.location?.longitude, limit: 20, maxKm: Number(req.query.km) || 100 });
  const users = await User.find({ _id: { $in: rows.map((r) => r.userId) } }).select("name").lean();
  const name = Object.fromEntries(users.map((u) => [String(u._id), u.name]));
  res.json({ success: true, data: rows.map((r) => ({ userId: r.userId, name: name[String(r.userId)], itiTrade: r.itiTrade, distanceKm: r.distanceKm, district: r.district, ratingAvg: r.ratingAvg, ratingCount: r.ratingCount, jobsDone: r.jobsDone, passportCode: r.passportCode, skills: verifiedSkills(r) })) });
};

// ── Jobs (dispatch) ─────────────────────────────────────────────────────────
// @route POST /api/jobs { skill, note?, offeredInr?, source? }
exports.createJob = async (req, res) => {
  const b = req.body || {};
  if (!kaushal.labs.jobSkills[b.skill]) return res.status(400).json({ success: false, message: "Choose a skill" });
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  if (!farm) return res.status(404).json({ success: false, message: "Location not set" });
  const open = await Job.countDocuments({ requesterId: req.user._id, status: { $in: ["open", "assigned", "onsite"] } });
  if (open >= 5) return res.status(429).json({ success: false, message: "You already have 5 open jobs" });
  const L = req.user.language;
  const label = kaushal.labs.jobSkills[b.skill][L] || kaushal.labs.jobSkills[b.skill].en;
  const job = new Job({
    requesterId: req.user._id, requesterRole: req.user.role, farmId: farm._id, skill: b.skill, title: label,
    note: String(b.note || "").slice(0, 300), source: ["manual", "soiling_alert", "lens_scan", "sahayak", "msme"].includes(b.source) ? b.source : "manual",
    offeredInr: Number(b.offeredInr) > 0 ? Math.round(Number(b.offeredInr)) : undefined,
    location: { latitude: farm.location.latitude, longitude: farm.location.longitude, district: farm.location.district, state: farm.location.state },
  });
  const techs = await kaushal.techniciansNear({ skill: b.skill, lat: farm.location.latitude, lon: farm.location.longitude, limit: 5 });
  job.notified = techs.map((t) => t.userId);
  await job.save();
  for (const t of techs) {
    await notify.send(t.userId, { type: "job", level: "high", title: `New job nearby: ${label}`, body: `${farm.location.district || ""} · ${t.distanceKm} km${job.offeredInr ? ` · ₹${job.offeredInr}` : ""}${job.note ? ` · ${job.note}` : ""}`, data: { url: "/kaushal?tab=jobs", jobId: String(job._id) }, dedupeKey: `job|${job._id}` }).catch(() => {});
  }
  res.status(201).json({ success: true, data: { ...job.toObject(), notifiedCount: techs.length } });
};

// @route GET /api/jobs/mine  — as requester and as technician
exports.myJobs = async (req, res) => {
  const [requested, assigned] = await Promise.all([
    Job.find({ requesterId: req.user._id }).sort({ createdAt: -1 }).limit(30).populate("technicianId", "name phone").lean(),
    Job.find({ technicianId: req.user._id }).sort({ createdAt: -1 }).limit(30).populate("requesterId", "name phone").lean(),
  ]);
  res.json({ success: true, data: { requested, assigned } });
};

// @route GET /api/jobs/open  — open jobs a verified technician can take
exports.openJobs = async (req, res) => {
  const p = await TechnicianProfile.findOne({ userId: req.user._id }).lean();
  if (!p) return res.json({ success: true, data: [] });
  const skills = verifiedSkills(p);
  const site = await Farm.findOne({ userId: req.user._id }).lean();
  const jobs = await Job.find({ status: "open", skill: { $in: skills }, requesterId: { $ne: req.user._id } }).sort({ createdAt: -1 }).limit(100).lean();
  const rows = jobs.map((j) => ({ ...j, distanceKm: site && j.location?.latitude != null ? Math.round(packs.haversineKm(site.location.latitude, site.location.longitude, j.location.latitude, j.location.longitude) * 10) / 10 : null }))
    .filter((j) => j.distanceKm == null || j.distanceKm <= (p.serviceRadiusKm || 30) * 2)
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
  res.json({ success: true, data: rows });
};

// @route POST /api/jobs/:id/accept  (first verified technician wins)
exports.accept = async (req, res) => {
  const p = await TechnicianProfile.findOne({ userId: req.user._id }).lean();
  if (!p) return res.status(403).json({ success: false, message: "Technician profile required" });
  const job0 = await Job.findById(req.params.id).lean();
  if (!job0) return res.status(404).json({ success: false, message: "Job not found" });
  if (!verifiedSkills(p).includes(job0.skill)) return res.status(403).json({ success: false, message: "Pass the matching KaushalVerify lab first" });
  const job = await Job.findOneAndUpdate({ _id: req.params.id, status: "open" }, { status: "assigned", technicianId: req.user._id, acceptedAt: new Date() }, { new: true });
  if (!job) return res.status(409).json({ success: false, message: "Someone else took this job" });
  await notify.send(job.requesterId, { type: "job", level: "high", title: "Technician on the way", body: `${req.user.name} accepted your ${job.title} request${req.user.phone ? ` · ${req.user.phone}` : ""}.`, data: { url: "/kaushal/book", jobId: String(job._id) }, dedupeKey: `job|${job._id}|accepted` }).catch(() => {});
  res.json({ success: true, data: job });
};

// @route PUT /api/jobs/:id/status { status: onsite|completed|cancelled, proofImage?, note? }
exports.status = async (req, res) => {
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ success: false, message: "Job not found" });
  const isTech = String(job.technicianId) === String(req.user._id), isReq = String(job.requesterId) === String(req.user._id);
  const next = String(req.body?.status || "");
  const ok = (isTech && ((next === "onsite" && job.status === "assigned") || (next === "completed" && ["assigned", "onsite"].includes(job.status))))
    || (isReq && next === "cancelled" && ["open", "assigned"].includes(job.status));
  if (!ok) return res.status(403).json({ success: false, message: "Not allowed" });
  job.status = next;
  if (next === "onsite") job.onsiteAt = new Date();
  if (next === "completed") {
    job.completedAt = new Date();
    const img = String(req.body?.proofImage || "").replace(/^data:[^;]+;base64,/, "");
    job.proof = { note: String(req.body?.note || "").slice(0, 200) };
    if (img) {
      job.proof.imageHash = crypto.createHash("sha256").update(Buffer.from(img, "base64")).digest("hex");
      // Panel-cleaning proof: re-check soiling with Lens (best effort)
      if (job.skill === "panel_cleaning") {
        try { const r = await require("../services/visionLens").run("panel", [{ mimeType: "image/jpeg", data: img }], {}); if (r?.panel?.isSolarPanel) job.proof.soilingPctAfter = r.panel.soilingPct; } catch { /* vision off */ }
      }
    }
  }
  await job.save();
  const target = isTech ? job.requesterId : job.technicianId;
  if (target) await notify.send(target, { type: "job", level: "medium", title: `Job ${next}`, body: `${job.title}: ${next}${job.proof?.soilingPctAfter != null ? ` · dust after cleaning ~${job.proof.soilingPctAfter}%` : ""}`, data: { url: isTech ? "/kaushal/book" : "/kaushal?tab=jobs" }, dedupeKey: `job|${job._id}|${next}` }).catch(() => {});
  res.json({ success: true, data: job });
};

// @route POST /api/jobs/:id/rate { rating 1-5, review?, paidInr? }
exports.rate = async (req, res) => {
  const job = await Job.findOne({ _id: req.params.id, requesterId: req.user._id, status: "completed" });
  if (!job) return res.status(404).json({ success: false, message: "Completed job not found" });
  if (job.rating) return res.status(409).json({ success: false, message: "Already rated" });
  const rating = Math.round(Number(req.body?.rating));
  if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ success: false, message: "Rating 1–5" });
  job.rating = rating; job.review = String(req.body?.review || "").slice(0, 300);
  job.paidInr = Number(req.body?.paidInr) > 0 ? Math.round(Number(req.body.paidInr)) : job.offeredInr;
  await job.save();
  const p = await TechnicianProfile.findOne({ userId: job.technicianId });
  if (p) {
    p.ratingAvg = (p.ratingAvg * p.ratingCount + rating) / (p.ratingCount + 1);
    p.ratingCount += 1; p.jobsDone += 1; p.earningsInr += job.paidInr || 0;
    await p.save();
  }
  res.json({ success: true, data: job });
};

// ── Hiring board ────────────────────────────────────────────────────────────
const HIRERS = ["msme", "epc", "fpo", "csc", "admin"];
exports.createPost = async (req, res) => {
  if (!HIRERS.includes(req.user.role)) return res.status(403).json({ success: false, message: "Only MSME / EPC / FPO accounts can post jobs" });
  const b = req.body || {};
  if (!b.title || !kaushal.labs.jobSkills[b.skill]) return res.status(400).json({ success: false, message: "title and skill are required" });
  const site = await Farm.findOne({ userId: req.user._id }).lean();
  const post = await HiringPost.create({
    ownerId: req.user._id, organization: req.user.organization || req.user.name, title: String(b.title).slice(0, 80), skill: b.skill,
    type: ["full_time", "contract", "gig", "apprentice"].includes(b.type) ? b.type : "full_time", wageInr: Number(b.wageInr) || undefined,
    wagePeriod: ["month", "day", "job"].includes(b.wagePeriod) ? b.wagePeriod : "month", description: String(b.description || "").slice(0, 600),
    requireVerified: b.requireVerified !== false,
    location: { latitude: site?.location?.latitude, longitude: site?.location?.longitude, district: site?.location?.district, state: site?.location?.state },
  });
  res.status(201).json({ success: true, data: post });
};

exports.listPosts = async (req, res) => {
  const mine = req.query.mine === "1";
  const q = mine ? { ownerId: req.user._id } : { status: "open" };
  let query = HiringPost.find(q).sort({ createdAt: -1 }).limit(50);
  if (mine) query = query.populate("applicants.technicianId", "name phone");
  const posts = await query.lean();
  const site = await Farm.findOne({ userId: req.user._id }).lean();
  res.json({ success: true, data: posts.map((p) => ({ ...p, distanceKm: site && p.location?.latitude != null ? Math.round(packs.haversineKm(site.location.latitude, site.location.longitude, p.location.latitude, p.location.longitude)) : null, applied: !mine && p.applicants.some((a) => String(a.technicianId) === String(req.user._id)), applicants: mine ? p.applicants : undefined, applicantCount: p.applicants.length })) });
};

exports.apply = async (req, res) => {
  const post = await HiringPost.findOne({ _id: req.params.id, status: "open" });
  if (!post) return res.status(404).json({ success: false, message: "Post not found" });
  const p = await TechnicianProfile.findOne({ userId: req.user._id }).lean();
  if (!p) return res.status(403).json({ success: false, message: "Create your technician profile first" });
  if (post.requireVerified && !verifiedSkills(p).includes(post.skill)) return res.status(403).json({ success: false, message: "This employer needs a verified skill passport for this skill" });
  if (post.applicants.some((a) => String(a.technicianId) === String(req.user._id))) return res.status(409).json({ success: false, message: "Already applied" });
  post.applicants.push({ technicianId: req.user._id, note: String(req.body?.note || "").slice(0, 200) });
  await post.save();
  await notify.send(post.ownerId, { type: "job", level: "medium", title: "New applicant", body: `${req.user.name} applied for ${post.title}${p.passportCode ? ` · passport ${p.passportCode}` : ""}.`, data: { url: "/hire" }, dedupeKey: `apply|${post._id}|${req.user._id}` }).catch(() => {});
  res.json({ success: true });
};

exports.updateApplicant = async (req, res) => {
  const post = await HiringPost.findOne({ _id: req.params.id, ownerId: req.user._id });
  if (!post) return res.status(404).json({ success: false, message: "Post not found" });
  const a = post.applicants.find((x) => String(x.technicianId) === String(req.params.techId));
  if (!a) return res.status(404).json({ success: false, message: "Applicant not found" });
  const next = String(req.body?.status || "");
  if (!["shortlisted", "hired", "rejected"].includes(next)) return res.status(400).json({ success: false, message: "Invalid status" });
  a.status = next;
  if (next === "hired" && post.type !== "gig") post.status = "closed";
  await post.save();
  await notify.send(a.technicianId, { type: "job", level: "high", title: `Application ${next}`, body: `${post.organization}: ${post.title}`, data: { url: "/kaushal?tab=hiring" }, dedupeKey: `apply|${post._id}|${a.technicianId}|${next}` }).catch(() => {});
  res.json({ success: true, data: post });
};
