'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Regional Packs (plug-and-play agro-climatic zones)
// Each pack is a JSON file in data/packs/. `_base.json` holds national defaults;
// a pack overrides scalars and merges lists by id/name. Adding a region means
// adding a JSON file — no code changes.
// ═══════════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data', 'packs');
let cache = null;

function mergeList(base = [], own = [], key) {
    const out = new Map();
    for (const x of base) out.set(x[key], x);
    for (const x of own) out.set(x[key], { ...(out.get(x[key]) || {}), ...x });
    return [...out.values()];
}

function build(base, raw) {
    const p = { ...base, ...raw };
    p.crops = mergeList(base.crops, [...(raw.crops || []), ...(raw.crops_extra || [])], 'name');
    delete p.crops_extra;
    p.schemes = mergeList(base.schemes, raw.schemes || [], 'id');
    p.parametric = mergeList(base.parametric, raw.parametric || [], 'id');
    p.grainSpecs = { ...base.grainSpecs, ...(raw.grainSpecs || {}) };
    p.emissions = { ...base.emissions, ...(raw.emissions || {}) };
    p.solarCapex = { ...base.solarCapex, ...(raw.solarCapex || {}) };
    p.msme = {
        clusters: raw.msme?.clusters || [],
        odop: raw.msme?.odop || {},
        schemes: mergeList(base.msme?.schemes, raw.msme?.schemes || [], 'id'),
    };
    return p;
}

function load() {
    if (cache) return cache;
    const base = JSON.parse(fs.readFileSync(path.join(DIR, '_base.json'), 'utf8'));
    const packs = fs.readdirSync(DIR)
        .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
        .map((f) => build(base, JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))))
        .sort((a, b) => (a.order || 99) - (b.order || 99));
    cache = { base, packs, byId: Object.fromEntries(packs.map((p) => [p.id, p])) };
    return cache;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371, rad = Math.PI / 180;
    const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

/** Pack for a state name; falls back to the nearest pack centroid. */
function resolve({ state, lat, lon } = {}) {
    const { packs } = load();
    const s = norm(state);
    if (s) {
        const hit = packs.find((p) => p.states.some((x) => norm(x) === s));
        if (hit) return hit;
    }
    if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
        return packs.reduce((best, p) => {
            const d = haversineKm(Number(lat), Number(lon), p.centroid.lat, p.centroid.lon);
            return !best || d < best.d ? { p, d } : best;
        }, null).p;
    }
    return packs[0];
}

/** Pack for a farm/site document. */
function forFarm(farm) {
    if (farm?.packId && load().byId[farm.packId]) return load().byId[farm.packId];
    return resolve({ state: farm?.location?.state, lat: farm?.location?.latitude, lon: farm?.location?.longitude });
}

function get(id) {
    return load().byId[id] || null;
}

function list() {
    return load().packs.map((p) => ({ id: p.id, name: p.name, states: p.states, defaultLanguage: p.defaultLanguage, agroClimate: p.agroClimate }));
}

/** Localised label helper for {en,hi,or} objects. */
function L(obj, lang = 'en') {
    if (!obj || typeof obj === 'string') return obj || '';
    return obj[lang] || obj.en || '';
}

module.exports = { resolve, forFarm, get, list, L, haversineKm, _reload: () => { cache = null; } };
