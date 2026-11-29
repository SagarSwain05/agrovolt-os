'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — KaushalVerify: vision-verified micro-skilling + local gig loop
// • Micro-labs come from data/kaushal_labs.json (voice-guided step cards).
// • AI practical exam: a ≤ 60 s video is scored step-by-step by Gemini
//   (done / partial / missed / not visible + safety violations). The score is
//   computed here: safety steps weigh double, any safety violation fails.
// • Green-Tech Skill Passport: one verifiable record listing every passed
//   track; re-issued (previous one superseded) when a new skill is earned.
// • Dispatch: a job goes to the nearest available technicians verified for
//   that skill inside their service radius.
// ═══════════════════════════════════════════════════════════════════════════
const labs = require('../data/kaushal_labs.json');
const llm = require('./llm');
const packs = require('./packs');

const TRACKS = Object.fromEntries(labs.tracks.map((t) => [t.id, t]));
const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
const VIDEO_MIME = /^video\/(mp4|webm|quicktime|3gpp|x-matroska)$/;

function tracksFor(lang = 'en') {
    return labs.tracks.map((t) => ({
        id: t.id, jobSkill: t.jobSkill, level: t.level, minutes: t.minutes, passScore: t.passScore,
        title: t.title[lang] || t.title.en, tools: t.tools,
        steps: t.steps.map((s) => ({ id: s.id, safety: s.safety, text: s[lang] || s.en })),
    }));
}
function jobSkills(lang = 'en') {
    return Object.entries(labs.jobSkills).map(([id, s]) => ({ id, label: s[lang] || s.en, tracks: s.tracks }));
}

/** Weighted score from step statuses. */
function score(track, steps, safetyViolations = []) {
    const t = TRACKS[track];
    const W = { done: 1, partial: 0.5, missed: 0, not_visible: 0 };
    let got = 0, max = 0;
    const merged = t.steps.map((s) => {
        const r = steps.find((x) => x.id === s.id) || { id: s.id, status: 'not_visible' };
        const w = s.safety ? 2 : 1;
        max += w;
        got += w * (W[r.status] ?? 0);
        return { id: s.id, status: W[r.status] != null ? r.status : 'not_visible', note: r.note || '', safety: s.safety };
    });
    const pct = Math.round((got / Math.max(1, max)) * 100);
    const safetyMissed = merged.some((s) => s.safety && s.status === 'missed');
    const passed = pct >= t.passScore && !safetyViolations.length && !safetyMissed;
    return { steps: merged, score: pct, passed };
}

async function evaluate(trackId, video, lang = 'en') {
    const t = TRACKS[trackId];
    if (!t) throw Object.assign(new Error('Unknown skill track'), { status: 400 });
    if (!video?.data || !VIDEO_MIME.test(String(video.mimeType || '').split(';')[0])) throw Object.assign(new Error('Record a video (mp4/webm)'), { status: 400 });
    if (Buffer.byteLength(video.data, 'base64') > MAX_VIDEO_BYTES) throw Object.assign(new Error('Video too large — keep it under 60 seconds'), { status: 413 });
    if (!llm.isConfigured()) throw Object.assign(new Error('AI examiner is not configured'), { status: 503 });
    const LANG = { en: 'English', hi: 'simple Hindi (Devanagari)', or: 'simple Odia' }[lang] || 'English';
    const schema = {
        type: 'OBJECT',
        properties: {
            matchesTask: { type: 'BOOLEAN', description: `true only if the video really shows a person doing: ${t.title.en}` },
            personVisible: { type: 'BOOLEAN' },
            steps: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, status: { type: 'STRING', description: 'done | partial | missed | not_visible' }, note: { type: 'STRING' } }, required: ['id', 'status'] } },
            safetyViolations: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Unsafe acts actually seen (e.g. touching live DC without gloves, gloves near a rotating chuck). Empty if none.' },
            feedback: { type: 'STRING', description: `2–3 short sentences of coaching for the trainee in ${LANG}` },
            confidence: { type: 'NUMBER', description: '0–1' },
        },
        required: ['matchesTask', 'personVisible', 'steps', 'safetyViolations', 'feedback', 'confidence'],
    };
    const rubric = t.steps.map((s) => `- ${s.id}${s.safety ? ' [SAFETY]' : ''}: ${s.en}`).join('\n');
    const r = await llm.generate({
        system: 'You are a strict but fair ITI practical examiner for solar, electrical and machining trades in India. Judge only what is visible or audible in the video. A step the trainee only talks about counts as partial; a step not shown is not_visible.',
        text: `Task: ${t.title.en}. The trainee recorded a short practical (≤ 60 s) and may narrate in Hindi, Malwi or English. Assess each rubric step by id:\n${rubric}`,
        media: [{ mimeType: String(video.mimeType).split(';')[0], data: video.data }],
        schema, temperature: 0, maxTokens: 1200, timeout: 90000, budgetMs: 120000,
    });
    if (!r?.json) throw Object.assign(new Error('The examiner could not read the video. Try again with better light.'), { status: 502 });
    const j = r.json;
    const s = score(trackId, j.steps || [], j.safetyViolations || []);
    const needsRetake = !j.matchesTask || !j.personVisible || (Number(j.confidence) || 0) < 0.4;
    return { model: r.model, matchesTask: !!j.matchesTask, safetyViolations: j.safetyViolations || [], feedback: j.feedback, needsRetake, ...s, passed: s.passed && !needsRetake };
}

/** (Re)issue the Skill Passport after a pass; supersede the previous record. */
async function issuePassport(user, profile) {
    const verify = require('./verify');
    const Verifiable = require('../models/Verifiable');
    const skills = profile.verifiedTracks.map((v) => ({ track: v.track, title: TRACKS[v.track]?.title.en || v.track, score: v.score, passedAt: v.passedAt }));
    const v = await verify.issue({
        kind: 'skill', userId: user._id, refId: profile._id, title: 'Green-Tech Skill Passport', subject: user.name,
        payload: { userId: String(user._id), skills, itiTrade: profile.itiTrade, attempts: profile.verifiedTracks.map((x) => String(x.attemptId)) },
        public: {
            skills: skills.map((s) => `${s.title} (${s.score}%)`), itiTrade: profile.itiTrade, jobsDone: profile.jobsDone,
            rating: profile.ratingCount ? `${profile.ratingAvg.toFixed(1)} / 5 (${profile.ratingCount})` : null, method: 'AI-scored practical video + safety rubric',
        },
    });
    if (profile.passportCode) await Verifiable.updateOne({ code: profile.passportCode }, { revoked: true, revokedReason: `Superseded by ${v.code}` });
    profile.passportCode = v.code;
    await profile.save();
    return v;
}

/** Verified technicians for a job skill near a point, nearest first. */
async function techniciansNear({ skill, lat, lon, limit = 5, maxKm }) {
    const TechnicianProfile = require('../models/TechnicianProfile');
    const Farm = require('../models/Farm');
    const tracks = labs.jobSkills[skill]?.tracks || [];
    const profiles = await TechnicianProfile.find({ available: true, 'verifiedTracks.track': { $in: tracks } }).lean();
    if (!profiles.length) return [];
    const sites = await Farm.find({ userId: { $in: profiles.map((p) => p.userId) } }).select('userId location').lean();
    const at = Object.fromEntries(sites.map((s) => [String(s.userId), s.location]));
    return profiles
        .map((p) => {
            const loc = at[String(p.userId)];
            const km = loc && lat != null ? packs.haversineKm(lat, lon, loc.latitude, loc.longitude) : null;
            return { ...p, distanceKm: km == null ? null : Math.round(km * 10) / 10, district: loc?.district };
        })
        .filter((p) => p.distanceKm != null && p.distanceKm <= Math.min(maxKm || 9999, p.serviceRadiusKm || 30))
        .sort((a, b) => a.distanceKm - b.distanceKm || b.ratingAvg - a.ratingAvg)
        .slice(0, limit);
}

module.exports = { tracksFor, jobSkills, score, evaluate, issuePassport, techniciansNear, TRACKS, labs };
