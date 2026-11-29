'use strict';
// Digital Quality Certificate PDF (A5-style single page on A4).
const P = require('../utils/pdf');
const verify = require('./verify');

const LABEL = {
    sizeUniformityPct: 'Size uniformity', brokenShriveledPct: 'Broken / shrivelled', damagedPct: 'Damaged', discoloredPct: 'Discoloured',
    foreignMatterPct: 'Foreign matter', weeviledPct: 'Weevilled / insect', otherGrainsPct: 'Other grains', sproutedPct: 'Sprouted', moistureIndicator: 'Moisture indicator', avgSizeMm: 'Average size (mm)',
};

async function render(g, owner, stream) {
    const doc = P.create({ title: 'Digital Quality Certificate', code: g.verifyCode });
    doc.pipe(stream);
    P.header(doc, { title: 'Digital Quality Certificate', subtitle: `${g.commodity} · Grade ${g.grade} · ${g.verifyCode}` });
    doc.font('Helvetica-Bold').fontSize(40).fillColor(g.grade === 'C' ? '#b91c1c' : P.GREEN).text(`Grade ${g.grade}`, 48, doc.y, { align: 'center', width: doc.page.width - 96 });
    P.para(doc, g.grade === 'A' ? 'Premium — every metric within half of the FAQ limit' : g.grade === 'FAQ' ? 'Fair Average Quality — within all FAQ limits' : g.grade === 'B' ? 'Slightly below FAQ' : 'Below FAQ', { align: 'center', color: P.MUTED });
    P.section(doc, 'Lot');
    P.kv(doc, [['Commodity', g.commodity], ['Quantity', g.quantityQtl ? `${g.quantityQtl} quintal` : '—'], ['Lot name', g.lotName || '—'], ['Grower', owner?.name], ['District / State', [g.location?.district, g.location?.state].filter(Boolean).join(', ')], ['Graded on', new Date(g.createdAt).toISOString().slice(0, 16).replace('T', ' ')]], { cols: 3 });
    P.section(doc, 'Measured from the sample photo');
    const m = g.metrics || {};
    const checks = Object.fromEntries((g.checks || []).map((c) => [c.metric, c]));
    P.table(doc, [{ label: 'Parameter', width: 0.4 }, { label: 'Measured', width: 0.2, align: 'right' }, { label: 'FAQ limit', width: 0.2, align: 'right' }, { label: 'Within limit', width: 0.2 }],
        Object.keys(LABEL).filter((k) => m[k] != null && m[k] !== 0 || checks[k]).map((k) => [LABEL[k], typeof m[k] === 'number' ? `${m[k]}${k.endsWith('Pct') ? ' %' : ''}` : String(m[k] ?? '—'), checks[k] ? String(checks[k].limit) : '—', checks[k] ? (checks[k].ok ? 'Yes' : 'No') : '—']));
    P.para(doc, `Specification: ${g.specSource || 'regional pack'}. Expected price effect vs FAQ: ${g.priceImpactPct > 0 ? '+' : ''}${g.priceImpactPct} %.`, { size: 8, color: P.MUTED });
    if (m.observations) P.para(doc, `Assessor note: ${m.observations}`, { size: 8.5 });
    P.section(doc, 'Method & integrity');
    P.para(doc, `Image-based assessment by the AgroVolt Lens grading model (${g.model || 'vision model'}) on a sample spread on a plain sheet; quantities are visual estimates, not laboratory moisture or weight tests. Photo fingerprint(s): ${(g.imageHashes || []).map((h) => h.slice(0, 16)).join(', ')}. Valid 30 days from grading.`, { size: 8, color: P.MUTED });
    const qr = await verify.qrPng(g.verifyCode);
    const v = await verify.lookup(g.verifyCode);
    P.verification(doc, { code: g.verifyCode, url: verify.urlFor(g.verifyCode), hash: v?.hash || '', qrPng: qr });
    P.footer(doc);
    doc.end();
}

module.exports = { render };
