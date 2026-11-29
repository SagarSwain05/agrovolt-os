'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Auto-DPR (Detailed Project Report) PDF for PM-KUSUM / state
// solar schemes. Built from a stored feasibility snapshot so it is reproducible.
// ═══════════════════════════════════════════════════════════════════════════
const P = require('../utils/pdf');
const verify = require('./verify');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

async function render(dpr, stream) {
    const a = dpr.assessment;
    const opt = a.options.find((o) => o.id === dpr.optionId) || a.options.find((o) => o.id === a.recommended) || a.options[0];
    const doc = P.create({ title: 'Detailed Project Report', subtitle: opt?.title, code: dpr.verifyCode });
    doc.pipe(stream);
    P.header(doc, { title: 'Detailed Project Report (DPR)', subtitle: `${opt?.title || ''} · ${dpr.verifyCode}` });

    P.para(doc, 'Solar project feasibility and financial report prepared automatically by AgroVolt OS from the applicant\'s land record, site location, satellite solar-resource data (PVGIS), the regional pack tariffs and current scheme rules. Figures marked indicative must be confirmed with the implementing agency before sanction.', { color: P.MUTED, size: 8.5 });

    P.section(doc, '1. Applicant');
    const ap = dpr.applicant || {};
    P.kv(doc, [['Name', ap.name], ['Mobile', ap.phone], ['Email', ap.email], ['AgriStack Farmer ID', ap.agristackId ? `${ap.agristackId} (${ap.agristackVerified || 'self-declared'})` : 'Not provided'], ['Category', ap.category || '—'], ['Report date', new Date(dpr.createdAt || Date.now()).toISOString().slice(0, 10)]]);

    P.section(doc, '2. Land & site');
    const lands = dpr.land || [];
    if (lands.length) {
        P.table(doc, [{ label: 'Khasra / survey no.', width: 0.2 }, { label: 'Owner(s)', width: 0.26 }, { label: 'Village / Tehsil', width: 0.24 }, { label: 'Area (acre)', width: 0.12, align: 'right' }, { label: 'Land type', width: 0.18 }],
            lands.map((l) => [(l.khasraNumbers || []).join(', '), (l.ownerNames || []).join(', '), [l.village, l.tehsil].filter(Boolean).join(' / '), P.num(l.areaAcres, 2), l.landType]));
    } else {
        P.para(doc, 'No land record attached — area and location are as declared by the applicant.', { color: P.MUTED });
    }
    P.kv(doc, [['Location', `${a.input.lat.toFixed(4)}, ${a.input.lon.toFixed(4)}`], ['District / State', [a.input.district, a.input.state].filter(Boolean).join(', ')], ['Area considered', `${P.num(a.input.areaAcres, 2)} acre`], ['Soil', a.input.soilType], ['Agro-climatic pack', a.pack.name], ['Existing pump', a.input.pump?.source ? `${a.input.pump.source}${a.input.pump.hp ? `, ${a.input.pump.hp} HP` : ''}` : 'Not stated']], { cols: 3 });
    P.para(doc, a.pack.agroClimate, { color: P.MUTED, size: 8 });

    P.section(doc, '3. Solar resource');
    P.kv(doc, [['Specific yield', `${P.num(a.solar.kwhPerKwpYear)} kWh/kWp/year`], ['Panel tilt', `${a.solar.tiltDeg}° facing south`], ['Data source', a.solar.source]], { cols: 3 });
    P.bars(doc, a.solar.monthlyKwhPerKwp, MONTHS, { unit: 'kWh per kWp per month' });

    P.section(doc, '4. Design & shadow analysis (agrivoltaic layout)');
    const g = a.geometry;
    P.kv(doc, [['Row pitch', `${g.pitchM} m`], ['Panel row width', `${g.widthM} m`], ['Clearance height', `${g.heightM} m`], ['Ground coverage ratio', g.gcr], ['Light at crop level (annual)', `${Math.round(g.lightFractionAnnual * 100)} %`], ['Min. pitch, no row shading', `${g.minPitchNoShadingM} m (${g.rowShadingRisk === 'no' ? 'OK' : 'increase pitch'})`]], { cols: 3 });
    P.bars(doc, g.monthlyLight.map((x) => Math.round(x * 100)), MONTHS, { unit: '% of open-field sunlight reaching the crop', height: 80, color: '#f59e0b' });
    P.para(doc, `Method: ${g.method}.`, { color: P.MUTED, size: 7.5 });

    P.section(doc, '5. Options compared');
    P.table(doc, [{ label: 'Option', width: 0.27 }, { label: 'Size', width: 0.13 }, { label: 'Project cost', width: 0.14, align: 'right' }, { label: 'Subsidy', width: 0.14, align: 'right' }, { label: 'Farmer share', width: 0.13, align: 'right' }, { label: 'Payback', width: 0.11, align: 'right' }, { label: 'OK?', width: 0.08 }],
        a.options.map((o) => [o.title, o.sizing.pumpHp ? `${o.sizing.pumpHp} HP / ${o.sizing.pvKw} kWp` : `${P.num(o.sizing.capacityKw, 1)} kW`, P.inr(o.capexInr), `${P.inr(o.subsidyInr)} (${o.subsidyPct}%)`, P.inr(o.farmerShareInr), o.paybackYears ? `${o.paybackYears} y` : '—', o.eligible === false ? 'No' : o.eligible ? 'Yes' : 'Check']));
    for (const o of a.options) for (const r of (o.reasons || []).filter(Boolean)) P.para(doc, `• ${o.title}: ${r}`, { size: 8, color: P.MUTED });

    P.section(doc, `6. Recommended project — ${opt.title}`);
    const an = opt.annual || {};
    P.kv(doc, [
        ['Implementing agency', opt.agency], ['Scheme component', opt.component], ['Project cost', P.inr(opt.capexInr)],
        ['Subsidy', `${P.inr(opt.subsidyInr)} (${opt.subsidyPct} %)`], ['Applicant share', P.inr(opt.farmerShareInr)], ['Bank loan', P.inr(opt.loanInr)],
        ['Monthly EMI', P.inr(opt.emiInr)], ['Payback', opt.paybackYears ? `${opt.paybackYears} years` : '—'], ['Project IRR', opt.irrPct == null ? '—' : opt.irrPct > 100 ? '> 100 %' : `${opt.irrPct} %`],
        ['NPV @ 9 %', P.inr(opt.npvInr)], ['Energy / year', an.energyKwh ? `${P.num(an.energyKwh)} kWh` : null], ['Diesel avoided / year', an.dieselSavedL ? `${P.num(an.dieselSavedL)} litres` : null],
        ['Savings / sale per year', P.inr(an.savingsInr ?? an.saleInr)], ['Carbon value / year', P.inr(an.carbonInr)], ['CO2 avoided / year', `${P.num(an.co2AvoidedT, 2)} t`],
    ], { cols: 3 });
    const flows = opt.flows || [];
    P.bars(doc, flows.slice(1, 26).map((f) => Math.max(0, Math.round(f / 1000))), flows.slice(1, 26).map((_, i) => String(i + 1)), { unit: 'Net cash flow to applicant, Rs thousand per year (year 1–25)', height: 80 });

    P.section(doc, '7. Crop plan under the panels');
    const rows = [];
    for (const s of ['kharif', 'rabi', 'zaid']) for (const c of (a.crops.bySeason[s] || []).slice(0, 3)) rows.push([s, c.name, `${c.relYieldPct} %`, `${P.num(c.yieldQtlPerAcre, 1)} q`, P.inr(c.profitPerAcre), `${c.waterSavedPct} %`]);
    P.table(doc, [{ label: 'Season', width: 0.12 }, { label: 'Crop', width: 0.2 }, { label: 'Yield vs open', width: 0.15, align: 'right' }, { label: 'Yield/acre', width: 0.15, align: 'right' }, { label: 'Profit/acre', width: 0.2, align: 'right' }, { label: 'Water saved', width: 0.18, align: 'right' }], rows);

    P.section(doc, '8. Water: shade savings & panel wash-water recycling');
    const w = a.washWater;
    P.kv(doc, [['Panel area', `${P.num(w.panelAreaM2)} m²`], ['Washes per year', w.washesPerYear], ['Water per wash', `${P.num(w.litresPerWash)} L`], ['Recoverable for irrigation', `${P.num(w.recoverableLitresPerYear)} L/yr`], ['Equivalent irrigation', `${w.irrigationMmEquivalent} mm`], ['Output restored per wash', `≈ ${w.outputRestoredPerWashPct} %`]], { cols: 3 });
    P.para(doc, w.method, { size: 8, color: P.MUTED });

    P.section(doc, '9. Risks & mitigation');
    P.table(doc, [{ label: 'Risk', width: 0.35 }, { label: 'Mitigation', width: 0.65 }], [
        ['Dust / soiling in dry months', 'Wash every ~10 dry days; recycle wash water; AgroVolt soiling alerts and verified local technicians'],
        ['Crop yield under shade', 'Shade-tolerant crop plan (section 7); monitor with AgroVolt Lens; adjust row pitch'],
        ['Tariff / scheme changes', 'Figures are indicative; confirm subsidy share and tariff with the agency before sanction'],
        ['Equipment faults', 'MNRE-approved vendors, 5-year CMC, remote monitoring via AgroVolt sensors'],
        ['Extreme weather', 'Wind-rated structures; parametric climate-relief triggers through AgroVolt'],
    ]);

    P.section(doc, '10. Documents checklist');
    for (const d of opt.documents || []) P.para(doc, `☐ ${d}`.replace('☐', '[ ]'), { size: 9 });
    if (opt.url) P.para(doc, `Apply / verify: ${opt.url}`, { size: 8.5, color: P.GREEN });

    P.section(doc, '11. Assumptions');
    for (const s of a.assumptions || []) P.para(doc, `• ${s}`, { size: 8, color: P.MUTED });

    const qr = await verify.qrPng(dpr.verifyCode);
    P.verification(doc, { code: dpr.verifyCode, url: verify.urlFor(dpr.verifyCode), hash: dpr.hash, qrPng: qr });
    P.para(doc, 'Declaration: The applicant confirms the land and pump details are correct to the best of their knowledge. This report is a decision-support document and does not by itself guarantee sanction of any subsidy.', { size: 7.5, color: P.MUTED });
    P.footer(doc);
    doc.end();
}

module.exports = { render };
