'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — zero-paperwork parametric climate triggers
// Rules live in the regional pack (e.g. wheat: Tmax > 35 °C for 3 days during
// flowering; any crop: Tmax > 44 °C for 4 days; ≥ 65 mm rain in a day;
// soybean dry spell; insolation < 35 % of clear-sky for 3 days = hail / dust /
// extreme cloud). Only OBSERVED days count (never forecasts). A run of days
// meeting the rule inside the last 10 days creates one hash-chained trigger
// record with the day-by-day evidence, notifies the farmer and emits a signed
// webhook to the linked FPO / insurer — no claim form, no field inspection.
// ═══════════════════════════════════════════════════════════════════════════
const packs = require('./packs');
const shadow = require('./shadow');

const LOSS = { high: 30, medium: 15 }; // indicative yield-loss % for relief sizing

function clearSkyMJ(lat, dateStr) {
    const doy = Math.floor((new Date(dateStr + 'T12:00:00Z') - new Date(dateStr.slice(0, 4) + '-01-01T00:00:00Z')) / 86400e3) + 1;
    let wh = 0;
    for (let h = 5; h <= 19; h += 0.25) {
        const { altitude } = shadow.sunPosition(lat, doy, h);
        if (altitude > 0) wh += shadow.dniClear(altitude) * Math.sin(altitude * Math.PI / 180) * 1.12 * 0.25; // + diffuse
    }
    return wh * 3600 / 1e6;
}

const OPS = { '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b };

/** Observed daily series for the last `days` days (excludes today). */
async function observed(farm, days = 14) {
    const om = await require('./weatherService').getOpenMeteo(farm.location.latitude, farm.location.longitude, days);
    const today = om.current.time.slice(0, 10);
    const d = om.daily;
    const out = [];
    d.time.forEach((day, i) => {
        if (day >= today) return;
        const rad = d.shortwave_radiation_sum?.[i];
        out.push({ day, tmax: d.temperature_2m_max?.[i], rain: d.precipitation_sum?.[i], radiationRatio: rad != null ? rad / clearSkyMJ(farm.location.latitude, day) : null });
    });
    return out;
}

/** Longest run of consecutive days meeting the rule that ends within the last `recent` days. */
function runFor(series, rule, recent = 10) {
    const test = OPS[rule.op];
    let best = null, cur = [];
    const lastDay = series[series.length - 1]?.day;
    for (const s of series) {
        const v = s[rule.metric];
        if (v != null && test(v, rule.value)) cur.push(s); else cur = [];
        if (cur.length >= rule.consecutiveDays) best = [...cur];
    }
    if (!best || !lastDay) return null;
    const end = best[best.length - 1].day;
    const ageDays = (new Date(lastDay) - new Date(end)) / 86400e3;
    return ageDays <= recent ? best : null;
}

/**
 * Evaluate the pack's rules for a farm. Returns created triggers (deduplicated).
 * @param {object} opts.series  optional pre-fetched observed series (tests)
 */
async function evaluate(farm, user, { series } = {}) {
    const ClimateTrigger = require('../models/ClimateTrigger');
    const Crop = require('../models/Crop');
    const pack = packs.forFarm(farm);
    const s = series || await observed(farm);
    const crops = await Crop.find({ farmId: farm._id, status: { $ne: 'harvested' } }).lean();
    const created = [];
    for (const rule of pack.parametric || []) {
        let crop = null, stageDay = null;
        if (rule.crop !== '*') {
            const c = crops.find((x) => String(x.cropName).toLowerCase() === rule.crop.toLowerCase());
            if (!c?.sowingDate) continue;
            stageDay = Math.floor((Date.now() - new Date(c.sowingDate)) / 86400e3);
            if (rule.stageDays && (stageDay < rule.stageDays[0] || stageDay > rule.stageDays[1])) continue;
            crop = c.cropName;
        }
        const run = runFor(s, rule);
        if (!run) continue;
        const exists = await ClimateTrigger.findOne({ farmId: farm._id, ruleId: rule.id, windowStart: run[0].day }).lean();
        if (exists) continue;
        const cropRef = pack.crops.find((c) => c.name === (crop || farm.cropUnderPanels)) || pack.crops[0];
        const lossPct = LOSS[rule.severity] || 15;
        const relief = Math.round((farm.farmSize || 1) * cropRef.yieldQtlPerAcre * cropRef.priceInrPerQtl * lossPct / 100);
        const doc = new ClimateTrigger({
            farmId: farm._id, userId: farm.userId, ruleId: rule.id, crop: crop || undefined, cropStageDay: stageDay ?? undefined,
            windowStart: run[0].day, windowEnd: run[run.length - 1].day, days: run.length, metric: rule.metric, threshold: `${rule.metric} ${rule.op} ${rule.value} for ${rule.consecutiveDays}+ days`,
            observed: run.map((r) => ({ day: r.day, value: Math.round(r[rule.metric] * 100) / 100 })), severity: rule.severity,
            evidence: { source: 'Open-Meteo observed (ERA5-Land / IMD-assimilated reanalysis) at farm coordinates', lat: farm.location.latitude, lon: farm.location.longitude },
            estimatedLossPct: lossPct, indicativeReliefInr: relief,
        });
        const v = await require('./verify').issue({
            kind: 'trigger', userId: farm.userId, refId: doc._id, title: `Climate trigger — ${rule.id.replace(/_/g, ' ')}`, subject: user?.name,
            payload: { rule, farmId: String(farm._id), observed: doc.observed, window: [doc.windowStart, doc.windowEnd], crop, stageDay, evidence: doc.evidence },
            public: { rule: rule.id, threshold: doc.threshold, window: `${doc.windowStart} → ${doc.windowEnd}`, days: doc.days, crop: crop || 'any', cropStageDay: stageDay, district: farm.location.district, state: farm.location.state, peakValue: Math.max(...doc.observed.map((o) => o.value)), severity: rule.severity, dataSource: doc.evidence.source },
        });
        doc.verifyCode = v.code;
        try { await doc.save(); } catch (e) { if (e.code === 11000) continue; throw e; }
        created.push(doc);
        await require('./notify').send(farm.userId, { type: 'climate_trigger', level: 'high', title: 'Climate relief trigger recorded', body: `${doc.threshold} (${doc.windowStart} → ${doc.windowEnd}). Evidence ${v.code} has been shared with your FPO / insurer — no claim form needed.`, data: { url: '/climate' }, dedupeKey: `ct|${doc._id}` }).catch(() => {});
        await require('./webhooks').emitForFarm(farm._id, 'climate.trigger', { code: v.code, rule: rule.id, window: [doc.windowStart, doc.windowEnd], observed: doc.observed, severity: rule.severity, crop, indicativeReliefInr: relief });
        await emitToInsurers(farm, doc, v.code);
    }
    return created;
}

/** Insurer partners (role "insurer") with a matching webhook receive every trigger in their states. */
async function emitToInsurers(farm, doc, code) {
    try {
        const User = require('../models/User');
        const PartnerKey = require('../models/PartnerKey');
        const insurers = await User.find({ role: 'insurer' }).select('_id').lean();
        if (!insurers.length) return;
        const keys = await PartnerKey.find({ ownerId: { $in: insurers.map((i) => i._id) }, isActive: true, webhookUrl: { $exists: true, $ne: '' }, webhookEvents: 'climate.trigger' });
        const { deliver } = require('./webhooks');
        await Promise.all(keys.map((k) => deliver(k, 'climate.trigger', { code, farmCode: `AV-${String(farm._id).slice(-6).toUpperCase()}`, district: farm.location.district, state: farm.location.state, rule: doc.ruleId, window: [doc.windowStart, doc.windowEnd], observed: doc.observed, severity: doc.severity })));
    } catch (e) { console.error('[parametric] insurers:', e.message); }
}

module.exports = { evaluate, observed, runFor, clearSkyMJ };
