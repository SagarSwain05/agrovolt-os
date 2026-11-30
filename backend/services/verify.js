'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Verifiable records (shared by every certificate-like output)
// issue(): canonical JSON → SHA-256 (chained to the previous record of the
// same kind) → short public code → QR pointing at /v/<code>.
// ═══════════════════════════════════════════════════════════════════════════
const crypto = require('crypto');
const QRCode = require('qrcode');
const Verifiable = require('../models/Verifiable');

const PREFIX = { dpr: 'DPR', quality: 'QC', skill: 'SK', consent: 'TL', trigger: 'CT', passport: 'GP', claim: 'CL', ccc: 'CC' };
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O/1/I

function canonical(v) {
    if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
        return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
    }
    return JSON.stringify(v instanceof Date ? v.toISOString() : v);
}
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function newCode(kind) {
    const b = crypto.randomBytes(6);
    let s = '';
    for (let i = 0; i < 6; i++) s += ALPHABET[b[i] % ALPHABET.length];
    return `AV-${PREFIX[kind] || 'XX'}-${s}`;
}

function frontend() {
    return (process.env.FRONTEND_URL || 'https://agrovolt-os.vercel.app').replace(/\/+$/, '');
}
const urlFor = (code) => `${frontend()}/v/${code}`;

/**
 * @param {object} p
 * @param {string} p.kind
 * @param {object} p.payload  full data that the hash covers (stored only as hash)
 * @param {object} p.public   fields shown on the verification page
 */
async function issue({ kind, userId, refId, title, subject, payload, public: pub = {}, expiresAt }) {
    // Plain JSON first: Mongoose documents/arrays carry circular internals
    payload = JSON.parse(JSON.stringify(payload ?? null));
    pub = JSON.parse(JSON.stringify(pub ?? {}));
    const prev = await Verifiable.findOne({ kind }).sort({ createdAt: -1 }).select('hash').lean();
    const prevHash = prev?.hash || null;
    const hash = sha256(canonical({ kind, payload, prevHash }));
    for (let attempt = 0; attempt < 5; attempt++) {
        try {
            const doc = await Verifiable.create({ code: newCode(kind), kind, userId, refId, title, subject, public: pub, hash, prevHash, expiresAt });
            return { ...doc.toObject(), url: urlFor(doc.code) };
        } catch (e) {
            if (e.code !== 11000) throw e; // retry on code collision
        }
    }
    throw new Error('Could not allocate a verification code');
}

/** Recompute the hash for a payload and compare (used by owners re-checking a record). */
function matches(doc, payload) {
    payload = JSON.parse(JSON.stringify(payload ?? null));
    return sha256(canonical({ kind: doc.kind, payload, prevHash: doc.prevHash || null })) === doc.hash;
}

async function qrPng(code, size = 220) {
    return QRCode.toBuffer(urlFor(code), { width: size, margin: 1, errorCorrectionLevel: 'M' });
}
async function qrDataUrl(code, size = 220) {
    return QRCode.toDataURL(urlFor(code), { width: size, margin: 1, errorCorrectionLevel: 'M' });
}

async function lookup(code) {
    const doc = await Verifiable.findOne({ code: String(code || '').toUpperCase().trim() }).lean();
    if (!doc) return null;
    const expired = doc.expiresAt && new Date(doc.expiresAt) < new Date();
    return {
        code: doc.code, kind: doc.kind, title: doc.title, subject: doc.subject, public: doc.public,
        hash: doc.hash, prevHash: doc.prevHash, issuedAt: doc.createdAt,
        status: doc.revoked ? 'revoked' : expired ? 'expired' : 'valid', revokedReason: doc.revokedReason, url: urlFor(doc.code),
    };
}

async function revoke(code, userId, reason) {
    const r = await Verifiable.updateOne({ code, userId }, { revoked: true, revokedReason: String(reason || '').slice(0, 200) });
    return r.modifiedCount > 0;
}

module.exports = { issue, lookup, revoke, matches, qrPng, qrDataUrl, urlFor, sha256, canonical };
