'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let farmer, fpo;
before(async () => { await h.start(); farmer = await h.user('farmer'); fpo = await h.user('fpo', { organization: 'Dewas Kisan FPO' }); });
after(h.stop);

test('grading: A / FAQ / B / C against the FCI wheat spec', () => {
    const { gradeSample } = require('../services/visionLens');
    const spec = require('../services/packs').get('malwa').grainSpecs.Wheat;
    const clean = { foreignMatterPct: 0.2, damagedPct: 0.5, brokenShriveledPct: 2, weeviledPct: 0, otherGrainsPct: 0.5, sizeUniformityPct: 90, moistureIndicator: 'dry' };
    assert.equal(gradeSample(clean, spec).grade, 'A');
    assert.equal(gradeSample({ ...clean, brokenShriveledPct: 5.5, sizeUniformityPct: 70 }, spec).grade, 'FAQ');
    assert.equal(gradeSample({ ...clean, damagedPct: 2.8 }, spec).grade, 'B');
    const bad = gradeSample({ ...clean, foreignMatterPct: 3, moistureIndicator: 'damp' }, spec);
    assert.equal(bad.grade, 'C');
    assert.equal(bad.worstMetric, 'foreignMatterPct');
    assert.equal(bad.priceImpactPct, -15);
});

test('panel soiling → energy loss and ₹/day', () => {
    const { panelEconomics, soilingLossPct } = require('../services/visionLens');
    assert.equal(soilingLossPct(0), 0);
    assert.ok(soilingLossPct(20) > 5 && soilingLossPct(20) < 15);
    const e = panelEconomics({ soilingPct: 20 }, { solarCapacityKW: 5, tariffPerKwh: 4 });
    assert.equal(e.action, 'clean');
    assert.ok(e.inrPerDay > 0);
    assert.equal(panelEconomics({ soilingPct: 2, hotspotSigns: true }, {}).action, 'inspect');
});

test('Lens validates input and reports when the vision engine is off', async () => {
    const none = await h.call('POST', '/api/lens/grain', { token: farmer.token, body: { images: [] } });
    assert.equal(none.status, 400);
    const bad = await h.call('POST', '/api/lens/xray', { token: farmer.token, body: { images: [{ mimeType: 'image/png', data: h.PNG }] } });
    assert.equal(bad.status, 400);
    const off = await h.call('POST', '/api/lens/grain', { token: farmer.token, body: { images: [{ mimeType: 'image/png', data: h.PNG }] } });
    assert.equal(off.status, 503);
});

test('MandiLens prices use the Malwa mandis with distance & source', async () => {
    const r = await h.call('GET', '/api/mandi/prices?crop=Garlic', { token: farmer.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.pack, 'malwa');
    const rows = r.body.data.rows;
    assert.ok(rows.length >= 3);
    assert.ok(rows.some((x) => /Mandsaur|Neemuch|Ratlam|Indore/.test(x.mandi)));
    assert.ok(rows.every((x) => x.source && x.distanceKm != null && x.netInrPerQtl <= x.price));
});

test('crowd report with arrival level feeds the price (farmer_reports source)', async () => {
    const rep = await h.call('POST', '/api/mandi/report', { token: farmer.token, body: { crop: 'Garlic', mandi: 'Mandsaur', price: 7200, arrivals: 'heavy' } });
    assert.equal(rep.status, 201);
    const r = await h.call('GET', '/api/mandi/prices?crop=Garlic', { token: farmer.token });
    const m = r.body.data.rows.find((x) => x.mandi === 'Mandsaur');
    assert.equal(m.source, 'farmer_reports');
    assert.equal(m.price, 7200);
    assert.equal(m.arrivals, 'heavy');
});

test('Hold-vs-Sell returns a decision with options, storage and reasons', async () => {
    const r = await h.call('GET', '/api/mandi/hold-sell?crop=Garlic&qty=20&grade=A', { token: farmer.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const d = r.body.data;
    assert.ok(['hold', 'sell_now'].includes(d.decision));
    assert.ok(d.sellNow.totalInr > 0);
    assert.ok(d.options.length > 2);
    assert.ok(d.storage.length >= 1);
    assert.ok(d.reasons.some((x) => x.code === 'grade'));
    if (d.decision === 'hold') assert.ok(d.hold.gainTotalInr > 0);
    const tomato = await h.call('GET', '/api/mandi/hold-sell?crop=Tomato&qty=10', { token: farmer.token });
    assert.ok(tomato.body.data.options.every((o) => o.days <= 21), 'perishables are never held long');
});

test('Digital Quality Certificate: certify a grade report → public verify, PDF, expiry', async () => {
    const GradeReport = require('../models/GradeReport');
    const me = await h.call('GET', '/api/auth/me', { token: farmer.token });
    const g = await GradeReport.create({ userId: me.body.data._id, commodity: 'Wheat', grade: 'FAQ', priceImpactPct: 0, metrics: { foreignMatterPct: 0.5, damagedPct: 1, brokenShriveledPct: 4, weeviledPct: 0, moistureIndicator: 'dry' }, checks: [{ metric: 'damagedPct', value: 1, limit: 2, ok: true }], imageHashes: ['a'.repeat(64)], location: { district: 'Indore', state: 'Madhya Pradesh' } });
    const noQty = await h.call('POST', `/api/mandi/grades/${g._id}/certify`, { token: farmer.token, body: {} });
    assert.equal(noQty.status, 400);
    const c = await h.call('POST', `/api/mandi/grades/${g._id}/certify`, { token: farmer.token, body: { quantityQtl: 25, lotName: 'Lot-1' } });
    assert.equal(c.status, 201);
    assert.match(c.body.data.code, /^AV-QC-/);
    const v = await h.call('GET', `/api/verify/${c.body.data.code}`);
    assert.equal(v.body.data.status, 'valid');
    assert.equal(v.body.data.public.grade, 'FAQ');
    assert.equal(v.body.data.public.quantityQtl, 25);
    const pdf = await h.call('GET', `/api/mandi/grades/${g._id}/pdf`, { token: farmer.token, raw: true });
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    // Another user cannot fetch it
    const other = await h.user('farmer');
    const nope = await h.call('GET', `/api/mandi/grades/${g._id}/pdf`, { token: other.token });
    assert.equal(nope.status, 404);
});

test('Storage: FPO lists → farmer books → FPO accepts (capacity drops) → farmer notified', async () => {
    const denied = await h.call('POST', '/api/mandi/storage', { token: farmer.token, body: { name: 'x', type: 'warehouse', capacityT: 10, ratePerQtlPerMonth: 10 } });
    assert.equal(denied.status, 403);
    const f = await h.call('POST', '/api/mandi/storage', { token: fpo.token, body: { name: 'Dewas FPO solar cold room', type: 'solar_cold_room', capacityT: 20, ratePerQtlPerMonth: 40, commodities: ['Garlic', 'Onion'], solarPowered: true } });
    assert.equal(f.status, 201);
    const near = await h.call('GET', '/api/mandi/storage?crop=Garlic', { token: farmer.token });
    assert.ok(near.body.data.some((s) => s.id === f.body.data._id && s.listed));
    const b = await h.call('POST', `/api/mandi/storage/${f.body.data._id}/book`, { token: farmer.token, body: { commodity: 'Garlic', quantityQtl: 30, months: 2 } });
    assert.equal(b.status, 201);
    assert.equal(b.body.data.estCostInr, 2400);
    const inbox = await h.call('GET', '/api/mandi/bookings', { token: fpo.token });
    assert.equal(inbox.body.data.incoming.length, 1);
    const farmerCannot = await h.call('PUT', `/api/mandi/bookings/${b.body.data._id}`, { token: farmer.token, body: { status: 'accepted' } });
    assert.equal(farmerCannot.status, 403);
    const acc = await h.call('PUT', `/api/mandi/bookings/${b.body.data._id}`, { token: fpo.token, body: { status: 'accepted' } });
    assert.equal(acc.body.data.status, 'accepted');
    const fac = await require('../models/StorageFacility').findById(f.body.data._id).lean();
    assert.equal(fac.availableT, 17);
    const notes = await h.call('GET', '/api/notifications', { token: farmer.token });
    assert.ok(JSON.stringify(notes.body).includes('Storage accepted'));
    const sample = await h.call('POST', '/api/mandi/storage/mlw-st-2/book', { token: farmer.token, body: { commodity: 'Wheat', quantityQtl: 50 } });
    assert.equal(sample.status, 201);
    assert.match(sample.body.data.note, /Sample facility/);
});

test('Sale lot: create for e-NAM, mark sold → payout & crowd price', async () => {
    const l = await h.call('POST', '/api/mandi/lots', { token: farmer.token, body: { commodity: 'Wheat', quantityQtl: 40, mandi: 'Dewas', enam: true } });
    assert.equal(l.status, 201);
    assert.equal(l.body.data.status, 'listed');
    assert.match(l.body.data.enamUrl, /enam\.gov\.in/);
    const s = await h.call('PUT', `/api/mandi/lots/${l.body.data._id}/sold`, { token: farmer.token, body: { pricePerQtl: 2640, buyer: 'e-NAM trader' } });
    assert.equal(s.body.data.payoutInr, 105600);
    const p = await h.call('GET', '/api/mandi/prices?crop=Wheat', { token: farmer.token });
    assert.equal(p.body.data.rows.find((r) => r.mandi === 'Dewas').price, 2640);
});

test('Sahayak answers "bechu ya rukun?" with the Hold-vs-Sell engine', async () => {
    const r = await h.call('POST', '/api/assistant/chat', { token: farmer.token, body: { message: '20 quintal lahsun bechu ya rukun?', lang: 'hi', speak: false } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.intent, 'hold_sell');
    assert.match(r.body.data.reply, /₹/);
    assert.match(r.body.data.actions[0].href, /^\/mandi\?crop=Garlic&tab=hold/);
});
