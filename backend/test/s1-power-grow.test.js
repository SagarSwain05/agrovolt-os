'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let farmer;
before(async () => { await h.start(); farmer = await h.user('farmer'); });
after(h.stop);

test('document engine: manual Khasra entry → land record linked to farm (area converted)', async () => {
    const d = await h.call('POST', '/api/docs/manual', { token: farmer.token, body: { type: 'khasra', fields: { ownerNames: ['रामेश्वर'], khasraNumbers: ['112/3'], areaValue: 1.2, areaUnit: 'hectare', village: 'Bicholi Mardana', tehsil: 'Indore', district: 'Indore', state: 'Madhya Pradesh', landType: 'Irrigated' } } });
    assert.equal(d.status, 201);
    assert.equal(d.body.data.fields.areaHectare, 1.2);
    assert.equal(d.body.data.fields.areaAcres, 2.97);
    assert.equal(d.body.data.fields.landType, 'irrigated');
    const c = await h.call('PUT', `/api/docs/${d.body.data._id}`, { token: farmer.token, body: { applyToFarm: true } });
    assert.equal(c.status, 200);
    assert.equal(c.body.data.land.khasraNumbers[0], '112/3');
    const farm = await h.call('GET', '/api/farm', { token: farmer.token });
    assert.equal(farm.body.data.farmSize, 2.97);
    assert.equal(farm.body.data.landRecordIds.length, 1);
});

test('document engine: validation flags bad GSTIN / Udyam and unknown area units', () => {
    const e = require('../services/docEngine');
    assert.ok(e.normalise('gst', { gstin: '23ABCDE1234F1Z5' }).warnings.length === 0);
    assert.ok(e.normalise('gst', { gstin: 'BAD' }).warnings.includes('gstin_format'));
    assert.ok(e.normalise('udyam', { udyamNumber: 'udyam-mp-23-0012345' }).warnings.length === 0);
    assert.ok(e.normalise('khasra', { areaValue: 5, areaUnit: 'bigha' }).warnings[0].startsWith('area_unit_unknown'));
});

test('extract without LLM falls back to manual mode; rejects non-image', async () => {
    const bad = await h.call('POST', '/api/docs/extract', { token: farmer.token, body: { type: 'udyam', file: { mimeType: 'text/plain', data: 'aGk=' } } });
    assert.equal(bad.status, 400);
    const ok = await h.call('POST', '/api/docs/extract', { token: farmer.token, body: { type: 'udyam', file: { mimeType: 'image/png', data: h.PNG } } });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.data.engine, 'manual');
});

test('shadow model: more ground cover → less light; pitch check', () => {
    const s = require('../services/shadow');
    const open = s.analyse({ lat: 22.7, tiltDeg: 18, widthM: 2.3, pitchM: 9 });
    const dense = s.analyse({ lat: 22.7, tiltDeg: 18, widthM: 2.3, pitchM: 4 });
    assert.ok(open.lightFractionAnnual > dense.lightFractionAnnual);
    assert.ok(open.lightFractionAnnual > 0.6 && open.lightFractionAnnual < 0.9);
    assert.equal(s.analyse({ lat: 22.7, widthM: 2.3, pitchM: 2.5 }).rowShadingRisk, 'yes');
});

test('feasibility: 2-acre diesel farmer in MP → 90 % MP pump scheme recommended', async () => {
    const r = await h.call('POST', '/api/feasibility', { token: farmer.token, body: { areaAcres: 2, pump: { source: 'diesel', hp: 5, headM: 35 } } });
    assert.equal(r.status, 200);
    const d = r.body.data;
    assert.equal(d.pack.id, 'malwa');
    const pump = d.options.find((o) => o.id === 'solar_pump');
    assert.equal(pump.schemeId, 'mp_krishak_mitra_surya');
    assert.equal(pump.subsidyPct, 90);
    assert.equal(pump.farmerShareInr, Math.round(pump.capexInr * 0.1));
    assert.deepEqual([pump.registrationFeeInr, pump.warrantyYears], [5000, 5]);
    assert.ok([3, 5, 7.5].includes(pump.sizing.pumpHp), 'MP scheme sizes only');
    assert.ok(pump.annual.dieselSavedL > 300);
    assert.equal(d.recommended, 'solar_pump');
    const plant = d.options.find((o) => o.id === 'agrivoltaic_plant');
    assert.equal(plant.eligible, false, '2 acres is below the 500 kW Component A minimum');
    assert.ok(d.crops.bySeason.rabi.length > 0);
    assert.ok(d.washWater.recoverableLitresPerYear > 0);
});

test('quick feasibility is public and validates India bounds', async () => {
    const bad = await h.call('POST', '/api/feasibility/quick', { body: { lat: 51.5, lon: -0.1 } });
    assert.equal(bad.status, 400);
    const ok = await h.call('POST', '/api/feasibility/quick', { body: { lat: 26.29, lon: 73.02, state: 'Rajasthan', areaAcres: 10 } });
    assert.equal(ok.body.data.pack.id, 'western_arid');
});

test('DPR: create → PDF → public verification by code', async () => {
    const c = await h.call('POST', '/api/feasibility/dpr', { token: farmer.token, body: { areaAcres: 2.97, pump: { source: 'diesel', hp: 5 } } });
    assert.equal(c.status, 201);
    assert.match(c.body.data.code, /^AV-DPR-[A-Z2-9]{6}$/);
    const pdf = await h.call('GET', `/api/feasibility/dpr/${c.body.data.id}/pdf`, { token: farmer.token, raw: true });
    assert.equal(pdf.status, 200);
    const buf = Buffer.from(await pdf.arrayBuffer());
    assert.equal(buf.subarray(0, 4).toString(), '%PDF');
    if (process.env.SAVE_PDF) require('fs').writeFileSync(process.env.SAVE_PDF, buf);
    const v = await h.call('GET', `/api/verify/${c.body.data.code}`);
    assert.equal(v.status, 200);
    assert.equal(v.body.data.status, 'valid');
    assert.equal(v.body.data.kind, 'dpr');
    assert.equal(v.body.data.public.landRecords, 1);
    const qr = await h.call('GET', `/api/verify/${c.body.data.code}/qr.png`, { raw: true });
    assert.equal(qr.headers.get('content-type'), 'image/png');
    const nope = await h.call('GET', '/api/verify/AV-DPR-ZZZZZZ');
    assert.equal(nope.status, 404);
});

test('pump cost: exact HP price first, then next size up (1 HP no longer priced as 2 HP)', () => {
    const { pumpCost } = require('../services/feasibility');
    const odisha = require('../services/packs').get('eastern').solarCapex.pumpByHp;
    assert.deepEqual(pumpCost(odisha, 1), { hp: 1, costInr: 95000 });
    assert.deepEqual(pumpCost(odisha, 7.5), { hp: 7.5, costInr: 375000 });
    assert.deepEqual(pumpCost(odisha, 4), { hp: 5, costInr: 275000 });
    assert.deepEqual(pumpCost(odisha, 15), { hp: 10, costInr: 490000 });
});
