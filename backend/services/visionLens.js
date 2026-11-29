'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — AgroVolt Lens: one camera, many modes (Unified Vision Engine)
// Model registry with swappable back-ends. Roboflow detectors keep serving the
// classic crop/panel routes; these modes use Gemini multimodal with strict JSON
// schemas, and every number is post-processed deterministically here
// (₹ loss, grade against the pack's spec) so the model never decides money.
//   panel  — dust/soiling %, hotspot/crack/shading signs, ₹ lost per day
//   dual   — one phone or drone photo → panel soiling AND crop stress below
//   grain  — commodity grading (size uniformity, broken, damaged, discoloured,
//            foreign matter, insect damage, moisture indicators) → grade
//   qc     — MSME visual QC (fabric / seal & label) → pass / reject + defects
// ═══════════════════════════════════════════════════════════════════════════
const llm = require('./llm');

const S = (d) => ({ type: 'STRING', description: d });
const N = (d) => ({ type: 'NUMBER', description: d });
const B = (d) => ({ type: 'BOOLEAN', description: d });
const ARR = (d, items = { type: 'STRING' }) => ({ type: 'ARRAY', items, description: d });

const PANEL = {
    type: 'OBJECT',
    properties: {
        isSolarPanel: B('true if solar PV modules are clearly visible'),
        soilingPct: N('Estimated % of module area covered by dust/dirt/bird droppings (0–100)'),
        soilingType: S('dust | bird_droppings | leaves | mud | mixed | none'),
        hotspotSigns: B('Brown/burnt marks, discoloured cells or snail trails suggesting hotspots'),
        crackSigns: B('Visible cracks, broken glass or delamination'),
        shadingSigns: B('Shadows from trees/structures falling on modules'),
        vegetationOvergrowth: B('Plants touching or shading the lower edge'),
        notes: S('One short sentence describing what you see'),
        confidence: N('0–1'),
    },
    required: ['isSolarPanel', 'soilingPct', 'soilingType', 'hotspotSigns', 'crackSigns', 'shadingSigns', 'confidence'],
};
const CROP = {
    type: 'OBJECT',
    properties: {
        cropVisible: B('true if a crop/plants are visible'),
        cropName: S('Most likely crop (English common name) or "unknown"'),
        stressSigns: ARR('Visible stress: wilting, yellowing, leaf curl, scorching, nutrient deficiency …'),
        pestSigns: ARR('Visible pests or pest damage: holes, webbing, insects, frass …'),
        diseaseSuspected: S('Most likely disease, or "none"'),
        severity: S('none | low | medium | high'),
        confidence: N('0–1'),
    },
    required: ['cropVisible', 'cropName', 'stressSigns', 'pestSigns', 'diseaseSuspected', 'severity', 'confidence'],
};
const GRAIN = {
    type: 'OBJECT',
    properties: {
        commodity: S('Commodity in the photo: Wheat, Soybean, Chickpea, Maize, Garlic, Onion, Rice, other'),
        sampleOk: B('true if the sample is spread on a plain sheet, in focus and well lit'),
        sampleIssues: ARR('What to fix in the photo, if anything'),
        approxCount: N('Approximate number of grains / bulbs visible'),
        sizeUniformityPct: N('% of grains of similar size (higher = more uniform)'),
        brokenShriveledPct: N('% broken or shrivelled grains'),
        damagedPct: N('% damaged (mould, sprouted, heat-damaged) grains'),
        discoloredPct: N('% discoloured grains'),
        foreignMatterPct: N('% foreign matter by area (stones, chaff, soil, straw)'),
        weeviledPct: N('% grains with insect / weevil holes'),
        otherGrainsPct: N('% grains of other crops'),
        sproutedPct: N('% sprouted bulbs (garlic/onion), else 0'),
        avgSizeMm: N('Average grain/bulb diameter in mm if a coin or scale is visible, else 0'),
        moistureIndicator: S('dry | normal | damp — from lustre, clumping, mould'),
        observations: S('One short sentence'),
        confidence: N('0–1'),
    },
    required: ['commodity', 'sampleOk', 'sizeUniformityPct', 'brokenShriveledPct', 'damagedPct', 'discoloredPct', 'foreignMatterPct', 'weeviledPct', 'moistureIndicator', 'confidence'],
};
const QC = {
    type: 'OBJECT',
    properties: {
        productVisible: B('true if the product/line item is visible'),
        pass: B('true if no defect that should reject the item'),
        defects: ARR('Defects found', { type: 'OBJECT', properties: { type: S('defect type'), severity: S('minor | major | critical'), where: S('location on the item') }, required: ['type', 'severity'] }),
        notes: S('One short sentence'),
        confidence: N('0–1'),
    },
    required: ['productVisible', 'pass', 'defects', 'confidence'],
};
const QC_PROMPTS = {
    fabric: 'Inspect this fabric / garment / handloom saree for defects: holes, stains, oil spots, broken or missing yarn, weaving faults (floats, slubs), colour bleeding, uneven dye, misprints, loose threads, wrong stitching.',
    seal_label: 'Inspect this packed product (namkeen pouch, pharma strip/bottle, food pack) for defects: open or wrinkled seal, leak, torn pouch, missing/crooked/smudged label, missing batch/expiry print, wrong fill level, foreign object.',
    generic: 'Inspect this manufactured item for visible defects: cracks, dents, burrs, rust, missing parts, misalignment, surface damage.',
};

const MIN_GRADE_CONFIDENCE = 0.55;

function clamp(v, lo = 0, hi = 100) { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; }

/** Soiling % → energy loss %: transmission loss is ~proportional but saturates (Sarver et al. 2013). */
function soilingLossPct(soilingPct) {
    const s = clamp(soilingPct) || 0;
    return Math.round(Math.min(40, s * 0.55) * 10) / 10;
}

function panelEconomics(p, farm) {
    const kw = farm?.solarCapacityKW || farm?.pump?.solarKw || farm?.pump?.hp || 5;
    const tariff = farm?.tariffPerKwh || 4;
    const loss = soilingLossPct(p.soilingPct);
    const kwhDay = kw * 4.2;
    return {
        energyLossPct: loss, kwLossAtNoon: Math.round(kw * loss) / 100, inrPerDay: Math.round(kwhDay * loss / 100 * tariff),
        action: loss >= 3 || p.hotspotSigns || p.crackSigns ? (p.hotspotSigns || p.crackSigns ? 'inspect' : 'clean') : 'ok',
    };
}

/**
 * Grade a grain/produce sample against the pack spec.
 * A = all metrics ≤ 50 % of the FAQ limit; FAQ = within limits; B = ≤ 1.5× limits; C = below that.
 */
function gradeSample(m, spec = {}) {
    const checks = [
        ['foreignMatterPct', spec.foreignMatterPctMax],
        ['damagedPct', spec.damagedPctMax],
        ['brokenShriveledPct', spec.brokenShriveledPctMax],
        ['weeviledPct', spec.weeviledPctMax],
        ['otherGrainsPct', spec.otherGrainsPctMax],
        ['sproutedPct', spec.sproutedPctMax],
    ].filter(([k, lim]) => lim != null && m[k] != null);
    const ratios = checks.map(([k, lim]) => ({ metric: k, value: m[k], limit: lim, ratio: lim > 0 ? m[k] / lim : m[k] > 0 ? 9 : 0 }));
    if (m.moistureIndicator === 'damp') ratios.push({ metric: 'moisture', value: 'damp', limit: spec.moisturePctMax ? `≤ ${spec.moisturePctMax}%` : 'dry', ratio: 1.2 });
    if (spec.minBulbDiaMm && m.avgSizeMm > 0) ratios.push({ metric: 'avgSizeMm', value: m.avgSizeMm, limit: `≥ ${spec.minBulbDiaMm}`, ratio: m.avgSizeMm >= spec.minBulbDiaMm ? 0.5 : 1.4 });
    const worst = ratios.reduce((w, r) => Math.max(w, r.ratio), 0);
    const grade = worst <= 0.5 && (m.sizeUniformityPct ?? 0) >= 80 ? 'A' : worst <= 1 ? 'FAQ' : worst <= 1.5 ? 'B' : 'C';
    const priceImpactPct = { A: 4, FAQ: 0, B: -6, C: -15 }[grade];
    return { grade, priceImpactPct, checks: ratios.map((r) => ({ ...r, ok: r.ratio <= 1 })), worstMetric: ratios.sort((a, b) => b.ratio - a.ratio)[0]?.metric || null };
}

const SYSTEM = 'You are an agronomy and solar O&M inspector for Indian farms and small factories. Judge only what is visible in the photo(s); never invent. Percentages are your best visual estimate.';

async function run(mode, media, opts = {}) {
    if (!llm.isConfigured()) throw Object.assign(new Error('Vision engine is not configured'), { status: 503 });
    const lang = opts.lang || 'en';
    const langNote = lang === 'hi' ? ' Write notes/observations in simple Hindi (Devanagari).' : lang === 'or' ? ' Write notes/observations in simple Odia.' : '';
    if (mode === 'panel') {
        const r = await llm.generate({ system: SYSTEM, text: `Inspect the solar panels.${opts.drone ? ' This is an aerial drone image, possibly split into tiles — report the average over all tiles.' : ''}${langNote}`, media, schema: PANEL, temperature: 0, maxTokens: 700 });
        if (!r?.json) return null;
        const p = { ...r.json, soilingPct: clamp(r.json.soilingPct) };
        return { mode, model: r.model, panel: p, economics: panelEconomics(p, opts.farm) };
    }
    if (mode === 'dual') {
        const schema = { type: 'OBJECT', properties: { panel: PANEL, crop: CROP, summary: S('One or two sentences for the farmer') }, required: ['panel', 'crop', 'summary'] };
        const r = await llm.generate({ system: SYSTEM, text: `This photo shows an agrivoltaic field (solar panels above crops). Assess BOTH the panels (soiling, hotspots, cracks, shading) and the crop underneath (stress, pests, disease).${opts.drone ? ' Aerial drone image, possibly split into tiles.' : ''}${langNote}`, media, schema, temperature: 0, maxTokens: 1100 });
        if (!r?.json) return null;
        const p = { ...r.json.panel, soilingPct: clamp(r.json.panel?.soilingPct) };
        return { mode, model: r.model, panel: p, economics: panelEconomics(p, opts.farm), crop: r.json.crop, summary: r.json.summary };
    }
    if (mode === 'grain') {
        const hint = opts.commodity ? `Expected commodity: ${opts.commodity}.` : '';
        const r = await llm.generate({ system: SYSTEM, text: `Grade this grain / produce sample like a mandi quality assayer. ${hint} A coin (₹1 ≈ 21.9 mm, ₹2 ≈ 23 mm, ₹5 ≈ 23 mm, ₹10 ≈ 27 mm) may be in the photo for scale.${langNote}`, media, schema: GRAIN, temperature: 0, maxTokens: 900 });
        if (!r?.json) return null;
        const m = { ...r.json };
        for (const k of ['sizeUniformityPct', 'brokenShriveledPct', 'damagedPct', 'discoloredPct', 'foreignMatterPct', 'weeviledPct', 'otherGrainsPct', 'sproutedPct']) m[k] = clamp(m[k]);
        const commodity = opts.commodity || m.commodity;
        const spec = opts.pack?.grainSpecs?.[commodity] || {};
        // Never grade a bad sample: a certificate must come from a usable photo
        if (m.sampleOk === false || (Number(m.confidence) || 0) < MIN_GRADE_CONFIDENCE || (m.approxCount != null && m.approxCount > 0 && m.approxCount < 20)) {
            return { mode, model: r.model, commodity, metrics: m, spec, specSource: opts.pack?.grainSpecs?.source, needsRetake: true, grade: null, issues: m.sampleIssues?.length ? m.sampleIssues : ['low_confidence'] };
        }
        return { mode, model: r.model, commodity, metrics: m, spec, specSource: opts.pack?.grainSpecs?.source, needsRetake: false, ...gradeSample(m, spec) };
    }
    if (mode === 'qc') {
        const kind = QC_PROMPTS[opts.qcKind] ? opts.qcKind : 'generic';
        const r = await llm.generate({ system: SYSTEM, text: `${QC_PROMPTS[kind]} Decide pass/reject for this single item.${opts.product ? ` Product: ${opts.product}.` : ''}${langNote}`, media, schema: QC, temperature: 0, maxTokens: 600 });
        if (!r?.json) return null;
        const critical = (r.json.defects || []).some((d) => d.severity === 'critical' || d.severity === 'major');
        return { mode, model: r.model, qcKind: kind, ...r.json, pass: r.json.pass && !critical };
    }
    throw Object.assign(new Error('Unknown Lens mode'), { status: 400 });
}

module.exports = { run, gradeSample, soilingLossPct, panelEconomics, MODES: ['panel', 'dual', 'grain', 'qc'] };
