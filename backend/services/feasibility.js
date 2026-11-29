'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Solar feasibility, dual-income ROI & crop-shade engine
// Used by the feasibility page, the Auto-DPR, Sahayak's "cost & subsidy"
// answers and partner APIs. All tariffs/costs/schemes come from the regional
// pack (indicative, cited there); solar resource from PVGIS (EU JRC, ERA5)
// with an Open-Meteo / latitude fallback.
// ═══════════════════════════════════════════════════════════════════════════
const axios = require('axios');
const packs = require('./packs');
const shadow = require('./shadow');

const ACRE_M2 = 4046.86;
const HP_KW = 0.746;
const round = (v, d = 0) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const mem = new Map();

// ── Solar resource ──────────────────────────────────────────────────────────
async function solarResource(lat, lon, tilt) {
    const key = `pvgis|${lat.toFixed(2)}|${lon.toFixed(2)}|${Math.round(tilt)}`;
    if (mem.has(key)) return mem.get(key);
    let WC = null;
    try { WC = require('../models/WeatherCache'); } catch { /* no db */ }
    const hit = WC ? await WC.findOne({ key }).lean().catch(() => null) : null;
    if (hit?.data) { mem.set(key, hit.data); return hit.data; }
    let out;
    try {
        const { data } = await axios.get('https://re.jrc.ec.europa.eu/api/v5_2/PVcalc', {
            params: { lat, lon, peakpower: 1, loss: 14, angle: Math.round(tilt), aspect: 0, outputformat: 'json' },
            timeout: 15000,
        });
        const monthly = data.outputs.monthly.fixed.map((m) => round(m.E_m, 1));
        out = { kwhPerKwpYear: round(data.outputs.totals.fixed.E_y), monthlyKwhPerKwp: monthly, source: 'PVGIS v5.2 (EU JRC, ERA5 2005–2020), 14 % system loss' };
    } catch {
        // Fallback: Indian plains ≈ 1,450–1,650 kWh/kWp; lower toward the humid east/north-east
        const est = Math.round(1700 - Math.abs(lat - 24) * 12 - (lon > 84 ? 120 : 0));
        const shape = [0.087, 0.085, 0.095, 0.092, 0.09, 0.075, 0.06, 0.06, 0.07, 0.085, 0.086, 0.085];
        out = { kwhPerKwpYear: est, monthlyKwhPerKwp: shape.map((s) => round(est * s, 1)), source: 'Estimate (PVGIS unreachable) — latitude/climate fallback', estimated: true };
    }
    mem.set(key, out);
    if (WC && !out.estimated) WC.updateOne({ key }, { data: out, fetchedAt: new Date() }, { upsert: true }).catch(() => { });
    return out;
}

// ── Pump benchmark cost: exact HP match first, then the next size up ───────
function pumpCost(table, hp) {
    const exact = Object.keys(table).find((k) => Number(k) === Number(hp));
    if (exact) return { hp: Number(exact), costInr: table[exact] };
    const sizes = Object.keys(table).map(Number).sort((a, b) => a - b);
    const next = sizes.find((k) => k >= hp) ?? sizes[sizes.length - 1];
    return { hp: next, costInr: table[String(next)] };
}

// ── Finance helpers ─────────────────────────────────────────────────────────
function emi(principal, ratePct, years) {
    if (!(principal > 0)) return 0;
    const r = ratePct / 1200, n = years * 12;
    return principal * r / (1 - Math.pow(1 + r, -n));
}
function npv(rate, flows) { return flows.reduce((s, f, t) => s + f / Math.pow(1 + rate, t), 0); }
function irr(flows) {
    let lo = -0.9, hi = 10;
    if (npv(lo, flows) * npv(hi, flows) > 0) return null;
    for (let i = 0; i < 80; i++) {
        const mid = (lo + hi) / 2;
        if (npv(mid, flows) > 0) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
}
/** 25-year cash flow: year 0 = −equity; annual = benefit(t) − O&M − EMI (while loan runs). */
function cashflow({ equity, loan, ratePct = 9, loanYears = 7, annualBenefit, omPerYear, degradationPct = 0.5, years = 25 }) {
    const yearly = emi(loan, ratePct, loanYears) * 12;
    const flows = [-equity];
    for (let t = 1; t <= years; t++) {
        const benefit = annualBenefit * Math.pow(1 - degradationPct / 100, t - 1);
        flows.push(benefit - omPerYear - (t <= loanYears ? yearly : 0));
    }
    let cum = -equity, payback = null;
    for (let t = 1; t < flows.length; t++) { cum += flows[t]; if (payback == null && cum >= 0) payback = t; }
    const i = irr(flows);
    return { flows: flows.map((f) => round(f)), paybackYears: payback, irrPct: i == null ? null : round(i * 100, 1), npvInr: round(npv(0.09, flows)), emiInr: round(yearly / 12), lifetimeNetInr: round(flows.reduce((s, f) => s + f, 0)) };
}

// ── Crop-shade model ────────────────────────────────────────────────────────
// Relative yield vs light fraction L (1 = open field), by shade class. Derived
// from the agrivoltaic yield meta-analysis of Laub et al. 2022 (Agron. Sustain.
// Dev. 42:51): leafy/tuber/spice crops tolerate ~30 % shade with little loss,
// most fruiting vegetables lose moderately, cereals/oilseeds lose most.
const SHADE_SENSITIVITY = { tolerant: 0.15, moderate: 0.55, intolerant: 0.9 };
function relativeYield(cls, L) {
    const s = SHADE_SENSITIVITY[cls] ?? 0.6;
    let ry = 1 - s * (1 - L);
    // Shade-tolerant crops in hot semi-arid summers gain from lower heat & water stress
    if (cls === 'tolerant' && L > 0.55) ry = Math.min(1.08, ry + 0.06);
    return Math.max(0.2, ry);
}
/** Water saving under panels: 30 % at light shade rising to ~55 % at heavy shade (MP agrivoltaic pilots). */
function waterSavingFraction(L) {
    return Math.max(0.15, Math.min(0.55, 0.3 + (0.75 - L) * 0.8));
}

function seasonNow(date = new Date()) {
    const m = date.getMonth() + 1;
    return m >= 6 && m <= 9 ? 'kharif' : m >= 10 || m <= 2 ? 'rabi' : 'zaid';
}

/**
 * Rank inter-row / under-panel crops by profit per acre under the array.
 * @returns [{ name, hi, season, relYield, yieldQtl, revenue, cost, profit, openFieldProfit, waterSavedPct, shade }]
 */
function cropPlan({ pack, soilType, lightFraction, season, acres = 1, irrigationCostPerMm = 18 }) {
    const L = lightFraction;
    const ws = waterSavingFraction(L);
    return pack.crops
        .filter((c) => !season || c.seasons.includes(season))
        .map((c) => {
            const soilFit = c.soils?.[soilType] ?? 0.7;
            const ry = relativeYield(c.shade, L) * soilFit;
            const yieldQtl = c.yieldQtlPerAcre * ry;
            const revenue = yieldQtl * c.priceInrPerQtl;
            const waterSavedMm = c.waterMm * ws;
            const cost = c.costInrPerAcre - waterSavedMm * irrigationCostPerMm * 0.4;
            const openProfit = c.yieldQtlPerAcre * soilFit * c.priceInrPerQtl - c.costInrPerAcre;
            return {
                name: c.name, hi: c.hi, seasons: c.seasons, shade: c.shade, soilFit: round(soilFit, 2),
                relYieldPct: round(ry * 100), yieldQtlPerAcre: round(yieldQtl, 1), priceInrPerQtl: c.priceInrPerQtl,
                revenuePerAcre: round(revenue), costPerAcre: round(cost), profitPerAcre: round(revenue - cost),
                openFieldProfitPerAcre: round(openProfit), waterSavedPct: round(ws * 100), waterSavedMm: round(waterSavedMm),
                profitTotal: round((revenue - cost) * acres),
            };
        })
        .sort((a, b) => b.profitPerAcre - a.profitPerAcre);
}

// ── Panel wash-water recycling ──────────────────────────────────────────────
function washWater({ capacityKw, croppedAcres, pack, litresPerM2 = 1.5, recoveryPct = 70 }) {
    const panelAreaM2 = capacityKw * 5; // ≈ 200 W/m² modules
    const dryMonths = pack.rainfallMm < 600 ? 9 : pack.rainfallMm < 1100 ? 8 : 7;
    const washesPerYear = dryMonths * 3 + (12 - dryMonths) * 1; // every ~10 days when dry
    const litresPerWash = panelAreaM2 * litresPerM2;
    const totalL = litresPerWash * washesPerYear;
    const recoveredL = totalL * recoveryPct / 100;
    const areaM2 = Math.max(1, croppedAcres * ACRE_M2);
    const soilingLossPctPerDryDay = pack.soilingPctPerDryDay || 0.25;
    const gainPerWashPct = Math.min(8, soilingLossPctPerDryDay * 10); // loss built up over ~10 dry days
    return {
        panelAreaM2: round(panelAreaM2), washesPerYear, litresPerWash: round(litresPerWash), totalLitresPerYear: round(totalL),
        recoverableLitresPerYear: round(recoveredL), recoveryPct, irrigationMmEquivalent: round(recoveredL / areaM2, 1),
        dripDaysEquivalent: round(recoveredL / Math.max(1, areaM2 * 4), 1), // at 4 mm/day drip
        outputRestoredPerWashPct: round(gainPerWashPct, 1),
        method: 'Gutter/channel under the low edge of each row → sump → drip line in the inter-row strip. Use plain water or a biodegradable, salt-free cleaner so the runoff is safe for crops.',
    };
}

// ── Solar pump hydraulics ───────────────────────────────────────────────────
function pumpFlowM3h(hp, headM, eta = 0.42) { return (hp * HP_KW * eta * 367) / Math.max(5, headM); }

/**
 * Gross annual irrigation (m³): rabi crops are ~90 % irrigated, kharif ~25 % (monsoon
 * supplies the rest), zaid ~100 %; divided by field application efficiency (flood ≈ 0.6).
 */
function cropWaterNeedM3({ pack, crops = [], acres, efficiency = 0.6 }) {
    const find = (n) => pack.crops.find((c) => c.name.toLowerCase() === String(n).toLowerCase());
    const mine = crops.map(find).filter(Boolean);
    const pick = (season) => mine.find((c) => c.seasons.includes(season)) || pack.crops.find((c) => c.seasons.includes(season));
    const share = { kharif: 0.25, rabi: 0.9, zaid: 1 };
    const seasons = mine.some((c) => c.seasons.includes('zaid') && !c.seasons.includes('rabi')) ? ['kharif', 'rabi', 'zaid'] : ['kharif', 'rabi'];
    const netMm = seasons.reduce((s, se) => s + (pick(se)?.waterMm || 400) * share[se], 0);
    const grossMm = netMm / efficiency;
    return { mm: Math.round(grossMm), m3: (grossMm * acres * ACRE_M2) / 1000 };
}

// ── Main entry ──────────────────────────────────────────────────────────────
/**
 * @param {object} i
 * @param {number} i.lat, i.lon
 * @param {string} i.state
 * @param {number} i.areaAcres
 * @param {string} [i.soilType]
 * @param {string} [i.landType]  cultivated | fallow | barren
 * @param {object} [i.pump]      { source: none|diesel|grid|solar, hp, headM }
 * @param {string} [i.category]  small | marginal | scst | other
 * @param {number} [i.agrivoltaicKw]  desired array size for the agrivoltaic option
 * @param {string[]} [i.crops]   current crops
 * @param {string} [i.lang]
 */
async function assess(i) {
    const pack = packs.resolve({ state: i.state, lat: i.lat, lon: i.lon });
    const T = pack.tariffs, C = pack.solarCapex, E = pack.emissions;
    const acres = Math.max(0.1, Number(i.areaAcres) || 2);
    const soilType = i.soilType || pack.soil?.default || 'loamy';
    const tilt = shadow.optimalTilt(i.lat);
    const geometry = { tiltDeg: Math.max(10, tilt - 5), widthM: 2.3, pitchM: 7, heightM: 3 };
    const sh = shadow.analyse({ lat: i.lat, ...geometry });
    const res = await solarResource(i.lat, i.lon, geometry.tiltDeg);
    const kwhPerKw = res.kwhPerKwpYear;
    const season = seasonNow();
    const lang = i.lang || 'en';
    const stateOk = (s) => !s.states || s.states.some((x) => x.toLowerCase() === String(i.state || '').toLowerCase());
    const L = (o) => packs.L(o, lang);

    const crops = cropPlan({ pack, soilType, lightFraction: sh.lightFractionAnnual, acres });
    const bestBySeason = Object.fromEntries(['kharif', 'rabi', 'zaid'].map((s) => [s, crops.filter((c) => c.seasons.includes(s)).slice(0, 4)]));
    const best = crops[0];

    const water = cropWaterNeedM3({ pack, crops: i.crops, acres });
    const pumpIn = i.pump || {};
    const options = [];

    // ── Option: solar pump (Component B / state scheme) ──
    const pumpSchemes = pack.schemes.filter((s) => s.type === 'pump' && stateOk(s)).sort((a, b) => b.subsidyPct - a.subsidyPct);
    if (pumpSchemes.length) {
        const s = pumpSchemes[0];
        let hp = Math.min(s.maxHp || 7.5, pumpIn.hp || (acres <= 2 ? 3 : acres <= 5 ? 5 : 7.5));
        // Scheme-approved sizes only (e.g. MP: 3 / 5 / 7.5 HP) — round up to the next approved size
        if (Array.isArray(s.allowedHp) && s.allowedHp.length) hp = [...s.allowedHp].sort((a, b) => a - b).find((x) => x >= hp) ?? Math.max(...s.allowedHp);
        const { hp: pricedHp, costInr: capex } = pumpCost(C.pumpByHp, hp);
        const subsidy = capex * s.subsidyPct / 100;
        const farmerShare = capex - subsidy;
        const loan = s.loanPct ? Math.min(farmerShare, capex * s.loanPct / 100) : 0;
        const head = pumpIn.headM || 30;
        const flow = pumpFlowM3h(hp, head);
        const runHours = water.m3 / Math.max(1, flow);
        // Diesel avoided: ~0.27 L per HP-hour for small diesel pumpsets
        const dieselL = pumpIn.source === 'grid' ? 0 : runHours * hp * 0.27;
        const gridKwh = pumpIn.source === 'grid' ? runHours * hp * HP_KW / 0.9 : 0;
        const benefit = dieselL * T.dieselPerLitre + gridKwh * (T.agriGridPerKwh || 1);
        const co2t = (dieselL * E.dieselKgPerLitre + gridKwh * E.gridKgPerKwh) / 1000;
        const carbon = co2t * 1500;
        const cf = cashflow({ equity: farmerShare - loan, loan, annualBenefit: benefit + carbon, omPerYear: capex * 0.005, years: 20 });
        options.push({
            id: 'solar_pump', schemeId: s.id, component: s.component, title: L(s.name), agency: s.agency,
            sizing: { pumpHp: hp, pricedAsHp: pricedHp, pvKw: round(hp * 1.0, 1), headM: head, flowM3PerHour: round(flow, 1), dailyWaterM3: round(flow * 6, 0) },
            capexInr: round(capex), subsidyPct: s.subsidyPct, subsidyInr: round(subsidy), farmerShareInr: round(farmerShare), loanInr: round(loan),
            annual: { dieselSavedL: round(dieselL), gridKwhSaved: round(gridKwh), savingsInr: round(benefit), carbonInr: round(carbon), co2AvoidedT: round(co2t, 2) },
            ...cf, eligible: true, reasons: [s.note, s.eligibility?.notes].filter(Boolean), documents: s.documents || [], url: s.url,
            registrationFeeInr: s.registrationFeeInr, registrationFeeRefundable: s.registrationFeeRefundable, warrantyYears: s.warrantyYears,
            fit: pumpIn.source === 'diesel' || pumpIn.source === 'none' || !pumpIn.source ? 'best_for_diesel_or_no_pump' : 'possible',
        });
    }

    // ── Option: solarise grid pump (Component C) ──
    const c = pack.schemes.find((s) => s.id === 'pmkusum_c' && stateOk(s));
    if (c) {
        const hp = pumpIn.hp || (acres <= 2 ? 3 : acres <= 5 ? 5 : 7.5);
        const pvKw = hp * HP_KW * (c.pvMultiplier || 2) / 0.746 * 0.746; // ≈ 2× pump kW → kWp
        const pv = round(hp * HP_KW * (c.pvMultiplier || 2) * 1.0, 1);
        const capex = pv * C.groundPerKw;
        const subsidy = capex * c.subsidyPct / 100;
        const farmerShare = capex - subsidy;
        const loan = Math.min(farmerShare, capex * (c.loanPct || 0) / 100);
        const gen = pv * kwhPerKw;
        const flow = pumpFlowM3h(hp, pumpIn.headM || 30);
        const pumpUse = Math.min(gen * 0.6, (water.m3 / Math.max(1, flow)) * hp * HP_KW);
        const surplus = Math.max(0, gen - pumpUse);
        const benefit = surplus * (T.kusumCFeedInPerKwh || T.kusumAFeedInPerKwh);
        const co2t = gen * E.gridKgPerKwh / 1000;
        const cf = cashflow({ equity: farmerShare - loan, loan, annualBenefit: benefit + co2t * 1500, omPerYear: capex * C.omPctPerYear / 100 });
        options.push({
            id: 'grid_pump_solarisation', schemeId: c.id, component: 'C', title: L(c.name), agency: c.agency,
            sizing: { pumpHp: hp, pvKw: pv },
            capexInr: round(capex), subsidyPct: c.subsidyPct, subsidyInr: round(subsidy), farmerShareInr: round(farmerShare), loanInr: round(loan),
            annual: { energyKwh: round(gen), pumpUseKwh: round(pumpUse), surplusKwh: round(surplus), saleInr: round(benefit), carbonInr: round(co2t * 1500), co2AvoidedT: round(co2t, 2) },
            ...cf, eligible: pumpIn.source === 'grid' ? true : null,
            reasons: pumpIn.source === 'grid' ? [c.note] : ['Needs an existing grid-connected agricultural pump'], documents: c.documents || [], url: c.url,
        });
        void pvKw;
    }

    // ── Option: agrivoltaic plant (Component A, crops continue under elevated panels) ──
    const a = pack.schemes.find((s) => s.id === 'pmkusum_a' && stateOk(s));
    if (a) {
        // Gross land per kW incl. access lanes, inverters & setbacks (pack value), never below the row geometry
        const groundPerKwM2 = Math.max(shadow.groundAreaPerKw(sh.gcr), ((a.agrivoltaicAcresPerMw || 7) * ACRE_M2) / 1000);
        const maxKw = (acres * ACRE_M2) / groundPerKwM2;
        const kw = Math.min(i.agrivoltaicKw || maxKw, maxKw);
        const capex = kw * C.agrivoltaicPerKw;
        const gen = kw * kwhPerKw;
        const sale = gen * T.kusumAFeedInPerKwh;
        const cropUnder = best ? best.profitPerAcre * acres : 0;
        const openCrop = Math.max(0, ...crops.map((x) => x.openFieldProfitPerAcre)) * acres;
        const cropDelta = cropUnder - openCrop;
        const co2t = gen * E.gridKgPerKwh / 1000;
        const equity = capex * 0.3, loan = capex * 0.7;
        const cf = cashflow({ equity, loan, ratePct: 9.5, loanYears: 10, annualBenefit: sale + cropDelta + co2t * 1500, omPerYear: capex * C.omPctPerYear / 100 });
        const minAcresForMin = (a.minKw * groundPerKwM2) / ACRE_M2;
        const individuallyEligible = kw >= (a.minKw || 0);
        options.push({
            id: 'agrivoltaic_plant', schemeId: a.id, component: 'A', title: L(a.name), agency: a.agency,
            sizing: { capacityKw: round(kw, 1), groundM2PerKw: round(groundPerKwM2, 1), gcr: sh.gcr, rowPitchM: geometry.pitchM, heightM: geometry.heightM, tiltDeg: geometry.tiltDeg },
            capexInr: round(capex), subsidyPct: 0, subsidyInr: 0, farmerShareInr: round(capex), loanInr: round(loan),
            annual: { energyKwh: round(gen), saleInr: round(sale), tariff: T.kusumAFeedInPerKwh, cropUnderPanelsInr: round(cropUnder), cropDeltaVsOpenInr: round(cropDelta), carbonInr: round(co2t * 1500), co2AvoidedT: round(co2t, 1) },
            ...cf, eligible: individuallyEligible ? true : false,
            reasons: individuallyEligible ? [a.note] : [`Component A needs at least ${a.minKw} kW (≈ ${round(minAcresForMin, 1)} acres for an agrivoltaic layout). Pool land with neighbours through an FPO, or lease to a developer.`],
            poolAcresNeeded: round(minAcresForMin, 1), documents: a.documents || [], url: a.url,
        });
    }

    // Recommendation: highest NPV among eligible options per rupee the farmer puts in
    const ranked = options.filter((o) => o.eligible !== false).sort((x, y) => (y.npvInr / Math.max(1, y.farmerShareInr)) - (x.npvInr / Math.max(1, x.farmerShareInr)));
    const recommended = ranked[0]?.id || null;
    const rec = options.find((o) => o.id === recommended);
    const avKw = rec?.sizing.pvKw || rec?.sizing.capacityKw || acres * 5;

    return {
        pack: { id: pack.id, name: L(pack.name), agroClimate: pack.agroClimate },
        input: { lat: i.lat, lon: i.lon, state: i.state, district: i.district, areaAcres: acres, soilType, landType: i.landType || 'cultivated', pump: pumpIn, category: i.category || null },
        solar: { ...res, tiltDeg: geometry.tiltDeg },
        geometry: { ...geometry, ...sh },
        tariffs: { kusumAFeedInPerKwh: T.kusumAFeedInPerKwh, kusumCFeedInPerKwh: T.kusumCFeedInPerKwh, dieselPerLitre: T.dieselPerLitre, source: T.source },
        options,
        recommended,
        crops: { season, lightFraction: sh.lightFractionAnnual, bySeason: bestBySeason, all: crops },
        washWater: washWater({ capacityKw: avKw, croppedAcres: acres, pack }),
        assumptions: [
            `Costs: ${C.source}`,
            `Tariffs: ${T.source}`,
            'Carbon valued at ₹1,500/tCO₂e (voluntary market mid-point)',
            'Loans: 9 % for 7 years (pumps), 9.5 % for 10 years (plants)',
            'Crop yields under panels: shade-response model (Laub et al. 2022 meta-analysis) × soil fit',
        ],
        generatedAt: new Date().toISOString(),
    };
}

/** Assess from a saved farm document. */
async function assessFarm(farm, user, overrides = {}) {
    return assess({
        lat: farm.location.latitude, lon: farm.location.longitude, state: farm.location.state, district: farm.location.district,
        areaAcres: farm.farmSize, soilType: farm.soilType, pump: farm.pump?.source ? farm.pump : undefined,
        crops: (farm.crops || []).map((c) => c.cropName).filter(Boolean), lang: user?.language, ...overrides,
    });
}

module.exports = { assess, assessFarm, pumpCost, cropWaterNeedM3, solarResource, cropPlan, washWater, relativeYield, waterSavingFraction, cashflow, pumpFlowM3h, seasonNow, emi };
