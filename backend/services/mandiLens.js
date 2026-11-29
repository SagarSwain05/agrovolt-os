'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — MandiLens: transparent prices, Hold-vs-Sell and storage
// • Prices for the pack's mandis: live Agmarknet record for that market if
//   present → farmer/FPO crowd median (7 days) → forecaster snapshot → pack
//   reference price. Every row says which source it used.
// • Hold-vs-Sell: for each horizon (0–90 days) and storage choice (home vs the
//   nearest suitable facility) compute the expected net ₹/quintal after price
//   outlook, glut signal, rain risk, spoilage, storage rent, grade premium and
//   cost of capital. The best option wins; reasons are returned in words.
// ═══════════════════════════════════════════════════════════════════════════
const packs = require('./packs');
const priceForecaster = require('../mlModels/priceForecaster');

const TRANSPORT_INR_PER_QTL_KM = 2.5;   // tractor-trolley / mini-truck, short haul (indicative)
const CAPITAL_COST_PER_MONTH = 0.0075;  // ≈ 9 %/yr — e-NWR pledge-loan rate band

// Spoilage % per month by storage type (indicative; ICAR-CIPHET post-harvest loss studies)
const LOSS = {
    grain: { home: 0.8, warehouse_wdra: 0.2, warehouse: 0.3, cold_storage: 0.2, solar_cold_room: 0.3, ventilated_store: 0.4, maxDays: 270 },
    garlic: { home: 3, ventilated_store: 1.5, cold_storage: 0.7, solar_cold_room: 0.8, warehouse: 2, warehouse_wdra: 2, maxDays: 240 },
    onion: { home: 6, ventilated_store: 3, cold_storage: 1, solar_cold_room: 1.2, warehouse: 4, warehouse_wdra: 4, maxDays: 180 },
    tomato: { home: 80, solar_cold_room: 12, cold_storage: 10, maxDays: 21 },
    leafy: { home: 200, solar_cold_room: 40, cold_storage: 35, maxDays: 5 },
    spice: { home: 0.6, warehouse_wdra: 0.2, warehouse: 0.3, ventilated_store: 0.3, cold_storage: 0.2, solar_cold_room: 0.3, maxDays: 365 },
};
const CLASS = {
    Wheat: 'grain', Soybean: 'grain', Chickpea: 'grain', Maize: 'grain', Rice: 'grain', Mustard: 'grain', Millet: 'grain', Groundnut: 'grain',
    Garlic: 'garlic', Onion: 'onion', Potato: 'onion', Tomato: 'tomato', Chili: 'tomato', Spinach: 'leafy', Coriander: 'leafy', Fenugreek: 'leafy',
    Turmeric: 'spice', Cumin: 'spice', Ginger: 'onion',
};
// Harvest (arrival peak) months — post-harvest prices usually recover after the glut
const HARVEST = {
    Wheat: [3, 4, 5], Chickpea: [3, 4], Garlic: [3, 4, 5], Onion: [4, 5, 11, 12], Soybean: [10, 11], Maize: [10, 11], Rice: [11, 12],
    Mustard: [3, 4], Cumin: [3, 4], Turmeric: [2, 3], Tomato: [], Spinach: [], Coriander: [2, 3], Groundnut: [10, 11],
};

const round = (v, d = 0) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const norm = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '');

async function crowd(crop, state, days = 7) {
    const PriceReport = require('../models/PriceReport');
    const since = new Date(Date.now() - days * 86400e3);
    return PriceReport.find({ crop, ...(state ? { state } : {}), date: { $gte: since } }).lean();
}
function median(a) { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; }

/** Mandi price rows for a crop near the farm. */
async function prices(crop, farm) {
    const pack = packs.forFarm(farm);
    const state = farm?.location?.state;
    let live = [];
    try { live = (await require('./agmarknetLive').getLive(crop, state)).records || []; } catch { /* feed down */ }
    const reports = await crowd(crop, state).catch(() => []);
    const snap = priceForecaster.forecast(crop, 1, { daily: [] });
    const ref = pack.crops.find((c) => c.name === crop)?.priceInrPerQtl;
    const lat = farm?.location?.latitude, lon = farm?.location?.longitude;
    const mandis = pack.mandis.filter((m) => !m.commodities || m.commodities.includes(crop));
    const list = (mandis.length ? mandis : pack.mandis).map((m) => {
        const key = norm(m.name.split('(')[0]);
        const lv = live.filter((r) => norm(r.market).includes(key) || key.includes(norm(r.market)) || norm(r.district) === norm(m.district));
        const cr = reports.filter((r) => norm(r.mandi).includes(key) || norm(r.district) === norm(m.district));
        let price = null, source = null, asOf = null, min = null, max = null;
        if (lv.length) {
            const latest = lv.sort((a, b) => String(b.arrival_date).split('/').reverse().join('').localeCompare(String(a.arrival_date).split('/').reverse().join('')))[0];
            price = Number(latest.modal_price); min = Number(latest.min_price); max = Number(latest.max_price); source = 'agmarknet_live'; asOf = latest.arrival_date;
        } else if (cr.length) {
            price = median(cr.map((r) => r.price)); source = 'farmer_reports'; asOf = cr.map((r) => r.date).sort().pop();
        } else if (!snap.error && snap.currentPrice) {
            price = snap.currentPrice; source = 'agmarknet_snapshot'; asOf = snap.asOf;
        } else if (ref) {
            price = ref; source = 'pack_reference';
        }
        const km = lat != null ? Math.round(packs.haversineKm(lat, lon, m.lat, m.lon) * 1.25) : null;
        const transport = km != null ? Math.round(km * TRANSPORT_INR_PER_QTL_KM) : null;
        const arrivals = cr.filter((r) => r.arrivals).map((r) => r.arrivals);
        return {
            mandi: m.name, hi: m.hi, district: m.district, enam: !!m.enam, lat: m.lat, lon: m.lon,
            price: round(price), minPrice: min, maxPrice: max, source, asOf,
            distanceKm: km, transportInrPerQtl: transport, netInrPerQtl: price != null ? round(price - (transport || 0)) : null,
            arrivals: arrivals.length ? arrivals.sort((a, b) => arrivals.filter((x) => x === b).length - arrivals.filter((x) => x === a).length)[0] : null,
            reports: cr.length,
        };
    }).filter((r) => r.price != null).sort((a, b) => b.netInrPerQtl - a.netInrPerQtl);
    return { crop, pack: pack.id, rows: list, live: live.length > 0, transportRate: TRANSPORT_INR_PER_QTL_KM };
}

/** Storage options near the farm suitable for the crop: DB facilities + pack samples. */
async function storageNear(crop, farm, { limit = 6 } = {}) {
    const pack = packs.forFarm(farm);
    const StorageFacility = require('../models/StorageFacility');
    const db = await StorageFacility.find({ isActive: true, $or: [{ commodities: crop }, { commodities: { $size: 0 } }] }).lean().catch(() => []);
    const lat = farm?.location?.latitude, lon = farm?.location?.longitude;
    const rows = [
        ...db.map((f) => ({ id: String(f._id), name: f.name, type: f.type, district: f.district, lat: f.location.latitude, lon: f.location.longitude, capacityT: f.capacityT, availableT: f.availableT ?? f.capacityT, ratePerQtlPerMonth: f.ratePerQtlPerMonth, wdra: f.wdraRegistered, solar: f.solarPowered, sample: false, listed: true })),
        ...(pack.storage || []).filter((s) => !s.commodities || s.commodities.includes(crop)).map((s) => ({ id: s.id, name: s.name, type: s.type, district: s.district, lat: s.lat, lon: s.lon, capacityT: s.capacityT, availableT: s.capacityT, ratePerQtlPerMonth: s.ratePerQtlPerMonth, wdra: s.type === 'warehouse_wdra', solar: s.type === 'solar_cold_room', sample: true, listed: false })),
    ];
    const cls = LOSS[CLASS[crop] || 'grain'];
    return rows
        .filter((r) => cls[r.type] != null)
        .map((r) => ({ ...r, distanceKm: lat != null ? round(packs.haversineKm(lat, lon, r.lat, r.lon) * 1.25) : null, lossPctPerMonth: cls[r.type] }))
        .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999))
        .slice(0, limit);
}

/** Expected price multiplier after `days`, from the forecaster or the post-harvest heuristic. */
function outlook(crop, days, fc, month) {
    if (fc && !fc.error && fc.forecast?.length && fc.currentPrice) {
        const i = Math.min(days, fc.forecast.length) - 1;
        if (days === 0) return { mult: 1, basis: 'forecast' };
        const p = fc.forecast[Math.max(0, i)].price;
        let mult = p / fc.currentPrice;
        if (days > fc.forecast.length) mult = 1 + (mult - 1) * Math.min(2, days / fc.forecast.length); // extend the trend, damped
        return { mult: Math.max(0.85, Math.min(1.2, mult)), basis: 'forecast' };
    }
    const inHarvest = (HARVEST[crop] || []).includes(month);
    // Post-harvest recovery ≈ 10 % over 60 days for storables when selling into the glut
    const mult = inHarvest ? 1 + Math.min(0.12, 0.1 * days / 60) : 1 + 0.01 * days / 30;
    return { mult, basis: inHarvest ? 'post_harvest_recovery' : 'flat' };
}

/**
 * @param {object} p { crop, quantityQtl, grade?, farm, weather? (forecast array) }
 */
async function holdSell({ crop, quantityQtl = 10, grade, farm, forecast7 = [] }) {
    const P = await prices(crop, farm);
    const best = P.rows[0];
    if (!best) return { crop, decision: 'no_price', reasons: ['no_price'] };
    const cls = CLASS[crop] || 'grain';
    const loss = LOSS[cls];
    const daily = await require('./agmarknetLive').getHistory(crop, farm?.location?.state).catch(() => []);
    const fc = priceForecaster.forecast(crop, 30, { daily: daily || [] });
    const month = new Date().getMonth() + 1;
    const store = await storageNear(crop, farm, { limit: 3 });
    const facility = store[0] || null;
    const gradeImpact = { A: 0.04, FAQ: 0, B: -0.06, C: -0.15 }[grade] ?? 0;
    const rain7 = forecast7.reduce((s, d) => s + (d.rain || 0), 0);
    const reports = await crowd(crop, farm?.location?.state).catch(() => []);
    const heavy = reports.filter((r) => r.arrivals === 'heavy').length, light = reports.filter((r) => r.arrivals === 'light').length;
    const glut = heavy >= 2 && heavy > light ? 'glut' : light >= 2 && light > heavy ? 'scarce' : 'normal';
    const glutAdj = { glut: 0.03, scarce: -0.02, normal: 0 }[glut]; // glut: today depressed, so holding gains

    const horizons = [0, 7, 14, 30, 60, 90].filter((d) => d <= loss.maxDays);
    const choices = [{ type: 'home', name: 'home', rate: 0, lossPct: loss.home }];
    if (facility) choices.push({ type: facility.type, name: facility.name, id: facility.id, rate: facility.ratePerQtlPerMonth, lossPct: facility.lossPctPerMonth, distanceKm: facility.distanceKm });
    const options = [];
    for (const d of horizons) {
        for (const c of choices) {
            if (d === 0 && c.type !== 'home') continue;
            if (c.lossPct == null) continue;
            const o = outlook(crop, d, fc, month);
            const rainLoss = c.type === 'home' && rain7 > 20 && d > 0 && cls !== 'tomato' ? 0.02 : 0;
            const price = best.price * (o.mult + (d > 0 ? glutAdj : 0)) * (1 + gradeImpact);
            const spoil = Math.min(0.95, (c.lossPct / 100) * (d / 30) + rainLoss);
            const rent = c.rate * d / 30;
            const capital = best.price * CAPITAL_COST_PER_MONTH * d / 30;
            const net = price * (1 - spoil) - rent - capital - (best.transportInrPerQtl || 0);
            options.push({ days: d, storage: c.type, storageName: c.name, storageId: c.id, expectedPrice: round(price), spoilagePct: round(spoil * 100, 1), rentInrPerQtl: round(rent), capitalInrPerQtl: round(capital), netInrPerQtl: round(net), basis: o.basis });
        }
    }
    options.sort((a, b) => b.netInrPerQtl - a.netInrPerQtl);
    const now = options.find((o) => o.days === 0);
    const top = options[0];
    const gainPerQtl = round(top.netInrPerQtl - now.netInrPerQtl);
    const hold = top.days > 0 && gainPerQtl >= Math.max(40, now.netInrPerQtl * 0.015);
    const reasons = [];
    if (fc && !fc.error) reasons.push({ code: fc.pctChange >= 0 ? 'trend_up' : 'trend_down', pct: round(fc.pctChange, 1) });
    else if ((HARVEST[crop] || []).includes(month)) reasons.push({ code: 'harvest_glut_season' });
    if (glut !== 'normal') reasons.push({ code: `arrivals_${glut}`, reports: heavy + light });
    if (rain7 > 20) reasons.push({ code: 'rain_risk', mm: round(rain7) });
    if (grade) reasons.push({ code: 'grade', grade, pct: round(gradeImpact * 100) });
    if (hold && facility?.wdra) reasons.push({ code: 'enwr_loan' });
    if (cls === 'tomato' || cls === 'leafy') reasons.push({ code: 'perishable' });
    return {
        crop, quantityQtl, decision: hold ? 'hold' : 'sell_now',
        sellNow: { mandi: best.mandi, enam: best.enam, price: best.price, netInrPerQtl: now.netInrPerQtl, totalInr: round(now.netInrPerQtl * quantityQtl), source: best.source },
        hold: hold ? { days: top.days, storage: top.storage, storageName: top.storageName, storageId: top.storageId, expectedPrice: top.expectedPrice, netInrPerQtl: top.netInrPerQtl, gainPerQtl, gainTotalInr: round(gainPerQtl * quantityQtl), spoilagePct: top.spoilagePct } : null,
        options: options.slice(0, 8), storage: store, prices: P.rows.slice(0, 6), glut, rain7mm: round(rain7), reasons,
        assumptions: { transportInrPerQtlKm: TRANSPORT_INR_PER_QTL_KM, capitalCostPerMonthPct: CAPITAL_COST_PER_MONTH * 100, spoilagePctPerMonth: loss, forecastBasis: fc && !fc.error ? fc.algorithm : 'seasonal heuristic' },
    };
}

module.exports = { prices, holdSell, storageNear, CLASS, LOSS, TRANSPORT_INR_PER_QTL_KM };
