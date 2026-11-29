'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Dual-consent tenant ledger
// • splitFor(): every payout (mandi sale, P2P kWh, carbon) of a cultivator
//   covered by an ACTIVE agreement is split by the agreed percentages.
// • Consent = OTP (email / SMS) or a CSC operator as witness, plus a short
//   recorded voice statement (hash stored, transcript checked when the LLM is
//   available). Both parties must consent before the agreement is active.
// • Bilingual agreement PDF with the non-transfer-of-ownership clause.
// ═══════════════════════════════════════════════════════════════════════════
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const CLAUSE = {
    en: 'Sharing carbon-credit, solar-energy and crop-sale income under this agreement does not transfer, create or imply any right, title or interest in the land. Ownership remains with the landowner as recorded in the record of rights (Khasra/Khatauni). Either party may end the agreement for future income; amounts already settled are not reversed.',
    hi: 'इस समझौते के तहत कार्बन-क्रेडिट, सौर-ऊर्जा और फसल-बिक्री की आय बाँटने से ज़मीन पर कोई अधिकार, स्वामित्व या हित न तो हस्तांतरित होता है, न बनता है और न ही माना जाएगा। स्वामित्व भू-अभिलेख (खसरा/खतौनी) के अनुसार भूमि-स्वामी का ही रहेगा। कोई भी पक्ष आगे की आय के लिए समझौता समाप्त कर सकता है; पहले से निपटाई गई राशि वापस नहीं होगी।',
};
const VOICE_STATEMENT = {
    en: 'I agree to share income from this land as written in the AgroVolt agreement. The land stays with its owner.',
    hi: 'मैं AgroVolt समझौते में लिखे अनुसार इस ज़मीन की आय बाँटने के लिए सहमत हूँ। ज़मीन उसके मालिक की ही रहेगी।',
};
const KINDS = ['carbon', 'solar', 'mandi'];
const OTP_TTL = 30 * 60e3;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(24).toString('base64url');
const newOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

function validSplits(sp = {}) {
    const out = {};
    for (const k of KINDS) {
        const c = Math.round(Number(sp?.[k]?.cultivator ?? 70));
        if (!(c >= 0 && c <= 100)) return null;
        out[k] = { cultivator: c, landowner: 100 - c };
    }
    return out;
}

/**
 * Splits for a payout earned by `userId` (as cultivator). Returns [] when no
 * active agreement applies. Amounts are rounded; the cultivator gets the remainder.
 */
async function splitFor(userId, kind, amountInr, at = new Date()) {
    const TenancyAgreement = require('../models/TenancyAgreement');
    const a = await TenancyAgreement.findOne({
        cultivatorId: userId, status: 'active', startDate: { $lte: at },
        $or: [{ endDate: null }, { endDate: { $exists: false } }, { endDate: { $gte: at } }],
    }).sort({ createdAt: -1 }).lean();
    if (!a || !a.splits?.[kind]) return [];
    const lo = Math.round(amountInr * a.splits[kind].landowner / 100);
    return [
        { party: 'cultivator', userId, pct: a.splits[kind].cultivator, amountInr: Math.round(amountInr) - lo, agreementCode: a.verifyCode },
        { party: 'landowner', userId: a.landownerId || null, name: a.landowner?.name, pct: a.splits[kind].landowner, amountInr: lo, agreementCode: a.verifyCode },
    ];
}

async function checkVoice(voice, lang) {
    if (!voice?.data) return { hash: null, transcript: null, ok: false };
    const data = String(voice.data).replace(/^data:[^;]+;base64,/, '');
    if (Buffer.byteLength(data, 'base64') > 2 * 1024 * 1024) throw Object.assign(new Error('Voice clip too long'), { status: 413 });
    const hash = sha(Buffer.from(data, 'base64'));
    const llm = require('./llm');
    if (!llm.isConfigured()) return { hash, transcript: null, ok: true };
    const r = await llm.generate({
        text: 'Transcribe this short consent statement exactly, then say whether the speaker clearly agrees to share income under an agreement (any Indian language).',
        audio: { mimeType: String(voice.mimeType || 'audio/webm').split(';')[0], data },
        schema: { type: 'OBJECT', properties: { transcript: { type: 'STRING' }, agrees: { type: 'BOOLEAN' } }, required: ['transcript', 'agrees'] },
        temperature: 0, maxTokens: 300,
    }).catch(() => null);
    return { hash, transcript: r?.json?.transcript || null, ok: r?.json ? !!r.json.agrees : true };
}

async function issueIfComplete(a, cultivatorName) {
    const both = ['cultivator', 'landowner'].every((p) => a.consents.some((c) => c.party === p && c.verifiedAt));
    if (!both) return false;
    const verify = require('./verify');
    const v = await verify.issue({
        kind: 'consent', userId: a.cultivatorId, refId: a._id, title: 'Dual-consent cultivation agreement', subject: `${cultivatorName} & ${a.landowner?.name || 'landowner'}`,
        payload: { agreementId: String(a._id), cultivatorId: String(a.cultivatorId), landowner: a.landowner, khasraNumbers: a.khasraNumbers, village: a.village, areaAcres: a.areaAcres, splits: a.splits, startDate: a.startDate, endDate: a.endDate, consents: a.consents.map((c) => ({ party: c.party, method: c.method, verifiedAt: c.verifiedAt, voiceHash: c.voiceHash })), clause: CLAUSE },
        public: {
            khasra: (a.khasraNumbers || []).join(', '), village: a.village, district: a.district, areaAcres: a.areaAcres,
            carbonSplit: `${a.splits.carbon.cultivator}/${a.splits.carbon.landowner}`, solarSplit: `${a.splits.solar.cultivator}/${a.splits.solar.landowner}`, mandiSplit: `${a.splits.mandi.cultivator}/${a.splits.mandi.landowner}`,
            consentMethods: a.consents.map((c) => `${c.party}: ${c.method}${c.voiceHash ? ' + voice' : ''}`), ownershipClause: CLAUSE.en, validFrom: a.startDate, validTo: a.endDate || null,
        },
        expiresAt: a.endDate || undefined,
    });
    a.status = 'active';
    a.verifyCode = v.code;
    return true;
}

async function renderPdf(a, cultivator, stream) {
    const P = require('../utils/pdf');
    const verify = require('./verify');
    const doc = P.create({ title: 'Cultivation income-sharing agreement', code: a.verifyCode });
    doc.pipe(stream);
    P.header(doc, { title: 'Dual-consent agreement / दोहरी-सहमति समझौता', subtitle: a.verifyCode || 'pending' });
    P.section(doc, 'Parties / पक्षकार');
    P.kv(doc, [['Cultivator / काश्तकार', cultivator?.name], ['Landowner / भूमि-स्वामी', a.landowner?.name], ['Khasra / खसरा', (a.khasraNumbers || []).join(', ')], ['Village / गाँव', [a.village, a.district, a.state].filter(Boolean).join(', ')], ['Area / रकबा', a.areaAcres ? `${a.areaAcres} acre / एकड़` : '—'], ['Period / अवधि', `${new Date(a.startDate).toISOString().slice(0, 10)} → ${a.endDate ? new Date(a.endDate).toISOString().slice(0, 10) : 'until ended / समाप्ति तक'}`]]);
    P.section(doc, 'Income shares (cultivator / landowner) — आय का बँटवारा (काश्तकार / भूमि-स्वामी)');
    P.table(doc, [{ label: 'Income / आय', width: 0.5 }, { label: 'Cultivator / काश्तकार', width: 0.25, align: 'right' }, { label: 'Landowner / भूमि-स्वामी', width: 0.25, align: 'right' }], [
        ['Carbon credits / कार्बन क्रेडिट', `${a.splits.carbon.cultivator} %`, `${a.splits.carbon.landowner} %`],
        ['Solar energy sales (P2P / DISCOM) / सौर ऊर्जा बिक्री', `${a.splits.solar.cultivator} %`, `${a.splits.solar.landowner} %`],
        ['Crop sales (mandi / e-NAM) / फसल बिक्री', `${a.splits.mandi.cultivator} %`, `${a.splits.mandi.landowner} %`],
    ]);
    P.section(doc, 'Land ownership is not transferred / भूमि का स्वामित्व हस्तांतरित नहीं होता');
    P.para(doc, CLAUSE.en, { size: 9 });
    doc.moveDown(0.3);
    P.para(doc, CLAUSE.hi, { size: 9.5 });
    P.section(doc, 'Consent record / सहमति रिकॉर्ड');
    P.table(doc, [{ label: 'Party / पक्ष', width: 0.2 }, { label: 'Method / तरीका', width: 0.25 }, { label: 'Confirmed at / समय', width: 0.25 }, { label: 'Voice fingerprint / आवाज़', width: 0.3 }],
        a.consents.map((c) => [c.party, c.method, c.verifiedAt ? new Date(c.verifiedAt).toISOString().slice(0, 16).replace('T', ' ') : 'pending', c.voiceHash ? c.voiceHash.slice(0, 20) + '…' : '—']));
    if (a.verifyCode) {
        const v = await verify.lookup(a.verifyCode);
        P.verification(doc, { code: a.verifyCode, url: verify.urlFor(a.verifyCode), hash: v?.hash || '', qrPng: await verify.qrPng(a.verifyCode) });
    }
    P.para(doc, 'This is a private income-sharing arrangement recorded with both parties\' consent. It is not a lease deed and is not registered under the Registration Act; for statutory lease recognition use the state\'s tenancy / land-leasing law.', { size: 7.5, color: P.MUTED });
    P.footer(doc);
    doc.end();
}

module.exports = { splitFor, validSplits, checkVoice, issueIfComplete, renderPdf, sha, newToken, newOtp, OTP_TTL, CLAUSE, VOICE_STATEMENT, KINDS, bcrypt };
