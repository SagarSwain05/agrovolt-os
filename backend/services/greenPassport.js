'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Farm-to-Export Green Passport (product carbon footprint)
// Gate-to-gate + upstream fertiliser + outbound transport for one batch:
//   scope 1  = diesel, LPG, furnace oil burned on site
//   scope 2  = grid kWh × grid EF; own / P2P solar at life-cycle EF
//   upstream = nitrogen fertiliser (production + field N₂O), plastic packaging
//   transport= t·km × mode factor
// Reported per kg and per tonne (the CBAM reporting unit) against an indicative
// sector benchmark. Factors are listed in the passport so a buyer can audit.
// ═══════════════════════════════════════════════════════════════════════════
const packs = require('./packs');

const FACTORS = {
    solarLifecycleKgPerKwh: 0.041,   // IPCC AR5 WGIII Annex III median, rooftop PV
    dieselKgPerL: 2.68,              // IPCC 2006, 0.84 kg/L × 3.19
    lpgKgPerKg: 2.98,
    furnaceOilKgPerL: 3.11,
    nitrogenKgPerKgN: 8.3,           // ≈ 4 kg (urea manufacture) + ≈ 4.3 kg (IPCC field N₂O, EF1 1 %, GWP 273)
    plasticKgPerKg: 3.1,             // virgin PE/PP film incl. production
    transportKgPerTkm: { road: 0.09, rail: 0.028, sea: 0.015 },
    source: 'IPCC 2006/2019, IPCC AR5 WGIII Annex III, CEA grid EF via regional pack; transport from GHG Protocol / India GHG Program road-freight averages (indicative)',
};
// Indicative sector intensities, kg CO₂e per kg product (typical published LCA ranges, mid-points)
const BENCHMARK = {
    wheat: 0.65, soybean: 0.55, chickpea: 0.6, maize: 0.5, rice: 1.6, garlic: 0.45, onion: 0.25, tomato: 0.35, turmeric: 0.9, spices: 1.2,
    namkeen: 2.6, textile: 12, handloom: 9, auto_part: 3.5, pharma_pack: 4, other: 1,
};
const UNIT_KG = { kg: 1, qtl: 100, t: 1000 };

function compute(b, pack) {
    const i = b.inputs || {};
    const gridEf = pack?.emissions?.gridKgPerKwh || 0.82;
    const scope1 = (i.dieselL || 0) * FACTORS.dieselKgPerL + (i.lpgKg || 0) * FACTORS.lpgKgPerKg + (i.furnaceOilL || 0) * FACTORS.furnaceOilKgPerL;
    const solarKwh = (i.solarOwnKwh || 0) + (i.solarP2pKwh || 0);
    const scope2 = (i.gridKwh || 0) * gridEf + solarKwh * FACTORS.solarLifecycleKgPerKwh;
    const upstream = (i.nitrogenKg || 0) * FACTORS.nitrogenKgPerKgN + (i.packagingPlasticKg || 0) * FACTORS.plasticKgPerKg;
    const transport = (i.transport || []).reduce((s, t) => s + (t.km || 0) * (t.tonnes || 0) * (FACTORS.transportKgPerTkm[t.mode] || FACTORS.transportKgPerTkm.road), 0);
    const total = scope1 + scope2 + upstream + transport;
    const massKg = b.massKg || (UNIT_KG[b.unit] ? b.quantity * UNIT_KG[b.unit] : null);
    const perKg = massKg ? total / massKg : null;
    const bench = BENCHMARK[b.productType] ?? BENCHMARK.other;
    const totalKwh = (i.gridKwh || 0) + solarKwh;
    const r = (v, d = 3) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
    return {
        massKg,
        emissions: {
            scope1Kg: r(scope1, 1), scope2Kg: r(scope2, 1), upstreamKg: r(upstream, 1), transportKg: r(transport, 1), totalKg: r(total, 1),
            perKg: r(perKg), perTonne: perKg == null ? null : r(perKg * 1000, 1), benchmarkPerKg: bench,
            reductionPct: perKg == null ? null : Math.round((1 - perKg / bench) * 100), renewableSharePct: totalKwh ? Math.round(solarKwh / totalKwh * 100) : null,
        },
        factors: { ...FACTORS, gridKgPerKwh: gridEf, benchmarkSource: 'Indicative sector mid-points from published LCAs (FAO GLEAM, Ecoinvent-based studies); replace with the buyer\'s product category rule when available' },
    };
}

/** Solar kWh the owner bought peer-to-peer in a period (from G4 settlements). */
async function p2pKwh(ownerId, from, to) {
    try {
        const EnergySettlement = require('../models/EnergySettlement');
        const q = { buyerId: ownerId };
        if (from || to) q.day = { ...(from ? { $gte: new Date(from).toISOString().slice(0, 10) } : {}), ...(to ? { $lte: new Date(to).toISOString().slice(0, 10) } : {}) };
        const rows = await EnergySettlement.find(q).select('kwh').lean();
        return Math.round(rows.reduce((s, r) => s + (r.kwh || 0), 0) * 10) / 10;
    } catch { return 0; }
}

async function renderPdf(b, owner, stream) {
    const P = require('../utils/pdf');
    const verify = require('./verify');
    const e = b.emissions;
    const doc = P.create({ title: 'Low-Carbon Green Passport', code: b.verifyCode });
    doc.pipe(stream);
    P.header(doc, { title: 'Low-Carbon Green Passport', subtitle: `${b.productName} · ${b.verifyCode}` });
    doc.font('Helvetica-Bold').fontSize(28).fillColor(P.GREEN).text(`${e.perKg} kg CO2e / kg`, 48, doc.y, { align: 'center', width: doc.page.width - 96 });
    P.para(doc, `${e.reductionPct >= 0 ? e.reductionPct + ' % below' : Math.abs(e.reductionPct) + ' % above'} the indicative sector benchmark of ${e.benchmarkPerKg} kg CO2e/kg · ${e.perTonne} kg CO2e per tonne`, { align: 'center', color: P.MUTED });
    P.section(doc, 'Product & producer');
    P.kv(doc, [['Product', b.productName], ['Type', b.productType], ['HS code', b.hsCode || '—'], ['Batch quantity', `${b.quantity} ${b.unit}`], ['Producer', owner?.organization || owner?.name], ['Period', [b.period?.from, b.period?.to].filter(Boolean).map((d) => new Date(d).toISOString().slice(0, 10)).join(' → ') || '—'], ['Quality certificate', b.links?.qualityCode || '—'], ['Renewable electricity share', e.renewableSharePct != null ? `${e.renewableSharePct} %` : '—']], { cols: 2 });
    P.section(doc, 'Embedded emissions (CBAM-style reporting)');
    P.table(doc, [{ label: 'Category', width: 0.5 }, { label: 'kg CO2e (batch)', width: 0.25, align: 'right' }, { label: 'kg CO2e / tonne', width: 0.25, align: 'right' }], [
        ['Direct (scope 1): diesel, LPG, furnace oil', e.scope1Kg, b.massKg ? Math.round(e.scope1Kg / b.massKg * 1000) : '—'],
        ['Indirect (scope 2): electricity (grid + solar)', e.scope2Kg, b.massKg ? Math.round(e.scope2Kg / b.massKg * 1000) : '—'],
        ['Upstream: fertiliser N, packaging', e.upstreamKg, b.massKg ? Math.round(e.upstreamKg / b.massKg * 1000) : '—'],
        ['Transport to dispatch point', e.transportKg, b.massKg ? Math.round(e.transportKg / b.massKg * 1000) : '—'],
        ['Total', e.totalKg, e.perTonne],
    ]);
    P.section(doc, 'Activity data');
    const i = b.inputs || {};
    P.kv(doc, [['Grid electricity', `${i.gridKwh || 0} kWh`], ['Own solar', `${i.solarOwnKwh || 0} kWh`], ['P2P solar (AgroVolt)', `${i.solarP2pKwh || 0} kWh`], ['Diesel', `${i.dieselL || 0} L`], ['LPG', `${i.lpgKg || 0} kg`], ['Nitrogen fertiliser', `${i.nitrogenKg || 0} kg N`], ['Plastic packaging', `${i.packagingPlasticKg || 0} kg`], ['Transport legs', (i.transport || []).map((t) => `${t.mode} ${t.km} km × ${t.tonnes} t`).join('; ') || '—']], { cols: 2 });
    P.section(doc, 'Factors & scope');
    P.para(doc, `Grid ${b.factors?.gridKgPerKwh} kg/kWh; solar ${b.factors?.solarLifecycleKgPerKwh} kg/kWh (life cycle); diesel ${b.factors?.dieselKgPerL} kg/L; N ${b.factors?.nitrogenKgPerKgN} kg/kg N. ${b.factors?.source}. Benchmark: ${b.factors?.benchmarkSource}.`, { size: 7.5, color: P.MUTED });
    P.para(doc, 'Scope note: the EU CBAM currently covers cement, iron & steel, aluminium, fertilisers, electricity and hydrogen. This passport reports embedded emissions in the same direct / indirect per-tonne format so buyers in any market can use it; it is self-declared activity data, hash-chained by AgroVolt, and not a third-party verification.', { size: 7.5, color: P.MUTED });
    const v = await verify.lookup(b.verifyCode);
    P.verification(doc, { code: b.verifyCode, url: verify.urlFor(b.verifyCode), hash: v?.hash || '', qrPng: await verify.qrPng(b.verifyCode) });
    P.footer(doc);
    doc.end();
}

module.exports = { compute, p2pKwh, renderPdf, FACTORS, BENCHMARK };
