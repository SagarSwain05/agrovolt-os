'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let msme;
before(async () => { await h.start(); msme = await h.user('msme', { organization: 'Shree Ratlami Namkeen' }); });
after(h.stop);

async function confirmDoc(type, fields) {
    const d = await h.call('POST', '/api/docs/manual', { token: msme.token, body: { type, fields } });
    await h.call('PUT', `/api/docs/${d.body.data._id}`, { token: msme.token, body: {} });
}

test('unit profile auto-fills from Udyam, electricity bills, GST and IEC', async () => {
    await confirmDoc('udyam', { udyamNumber: 'UDYAM-MP-23-0012345', enterpriseName: 'Shree Ratlami Namkeen', enterpriseType: 'Micro', majorActivity: 'manufacturing', nicCodes: ['10792 Manufacture of namkeen and snacks'], district: 'Indore', state: 'Madhya Pradesh', incorporationDate: '2018-04-01' });
    await confirmDoc('electricity_bill', { consumerNumber: 'N3456789', discom: 'MPPKVVCL', sanctionedLoadKw: 40, unitsKwh: 4200, amountInr: 33600 });
    await confirmDoc('gst', { gstin: '23ABCDE1234F1Z5', legalName: 'Shree Ratlami Namkeen', state: 'Madhya Pradesh', address: 'Sanwer Road, Indore' });
    await confirmDoc('invoice', { invoiceNumber: 'PC-77', totalInr: 590000, taxableValueInr: 500000, category: 'pollution_control', sellerGstin: '23AAACZ1234A1Z9' });
    const r = await h.call('POST', '/api/udyog/unit/autofill', { token: msme.token });
    const u = r.body.data;
    assert.equal(u.udyamNumber, 'UDYAM-MP-23-0012345');
    assert.equal(u.enterpriseType, 'micro');
    assert.equal(u.sector, 'namkeen_food');
    assert.equal(u.monthlyKwh, 4200);
    assert.equal(u.tariffPerKwh, 8);
    assert.equal(u.sanctionedLoadKw, 40);
    assert.equal(u.gstin, '23ABCDE1234F1Z5');
    assert.deepEqual(u.autoFilledFrom.sort(), ['electricity_bill', 'gst', 'udyam']);
    const bad = await h.call('PUT', '/api/udyog/unit', { token: msme.token, body: { gstin: 'XYZ' } });
    assert.equal(bad.status, 400);
});

test('subsidy matcher: MP MSME Policy schemes with ₹ estimates, ODOP and missing docs', async () => {
    const r = await h.call('GET', '/api/udyog/subsidies', { token: msme.token });
    assert.equal(r.status, 200);
    const s = Object.fromEntries(r.body.data.schemes.map((x) => [x.id, x]));
    assert.equal(r.body.data.odop, 'Namkeen');
    assert.equal(s.mp_msme_energy_audit.status, 'eligible');
    assert.equal(s.mp_msme_energy_audit.estimatedInr, 30000, '50 % of a 40 kW audit (₹60k)');
    assert.equal(s.mp_msme_green.status, 'eligible');
    assert.equal(s.mp_msme_green.estimatedInr, 250000, '50 % of ₹5 lakh ETP / pollution-control equipment');
    assert.equal(s.mp_msme_green.capInr, 25000000);
    assert.equal(s.mp_msme_capital.status, 'needs_info', 'needs EFCI');
    assert.match(s.mp_msme_capital.note, /verify on official state portal/);
    assert.equal(s.mp_msme_infra.capInr, 30000000);
    assert.equal(s.mp_msme_odop_branding.status, 'needs_info', 'needs a branding budget');
    assert.equal(s.mp_msme_export_freight.status, 'needs_info', 'needs IEC / exporter');
    assert.equal(s.pmegp.status, 'not_eligible', 'existing unit');
    assert.ok(s.mp_msme_solar.extra.suggestedKw > 0);
    assert.ok(r.body.data.totalEligibleInr >= 280000);
    // Women / SC-ST entrepreneurs get the higher capital-subsidy rate; interest subsidy shows a 2–7 % range
    await h.call('PUT', '/api/udyog/unit', { token: msme.token, body: { efciInr: 10000000, ownerCategory: 'women', termLoanInr: 5000000 } });
    const r2 = await h.call('GET', '/api/udyog/subsidies', { token: msme.token });
    const s2 = Object.fromEntries(r2.body.data.schemes.map((x) => [x.id, x]));
    assert.equal(s2.mp_msme_capital.pct, 48);
    assert.equal(s2.mp_msme_capital.estimatedInr, 4800000);
    assert.equal(s2.mp_msme_interest.estimatedInr, Math.round(5000000 * 0.02 * 0.55 * 7));
    assert.equal(s2.mp_msme_interest.estimatedMaxInr, Math.round(5000000 * 0.07 * 0.55 * 7));
});

test('claim packet: issued with document hashes and verifiable', async () => {
    const no = await h.call('POST', '/api/udyog/claims/pmegp', { token: msme.token });
    assert.equal(no.status, 400);
    const c = await h.call('POST', '/api/udyog/claims/mp_msme_green', { token: msme.token });
    assert.equal(c.status, 201);
    assert.match(c.body.data.code, /^AV-CL-/);
    const v = await h.call('GET', `/api/verify/${c.body.data.code}`);
    assert.equal(v.body.data.public.estimatedInr, 250000);
    assert.equal(v.body.data.public.documents, 4);
    const pdf = await h.call('GET', `/api/udyog/claims/${c.body.data.id}/pdf`, { token: msme.token, raw: true });
    assert.equal(pdf.status, 200);
});

test('QC station: batch lifecycle (vision engine off → clear error)', async () => {
    const b = await h.call('POST', '/api/udyog/qc/batches', { token: msme.token, body: { product: 'Sev 200 g pouch', qcKind: 'seal_label', line: 'L1' } });
    assert.equal(b.status, 201);
    const f = await h.call('POST', `/api/udyog/qc/batches/${b.body.data._id}/frame`, { token: msme.token, body: { image: h.PNG } });
    assert.equal(f.status, 503);
    const QcBatch = require('../models/QcBatch');
    await QcBatch.updateOne({ _id: b.body.data._id }, { counts: { inspected: 200, passed: 191, rejected: 9, unclear: 2 } });
    const list = await h.call('GET', '/api/udyog/qc/batches', { token: msme.token });
    assert.equal(list.body.data[0].rejectRatePct, 4.5);
    const closed = await h.call('PUT', `/api/udyog/qc/batches/${b.body.data._id}/close`, { token: msme.token });
    assert.equal(closed.body.data.status, 'closed');
});

test('GST invoice: intra-state CGST+SGST, inter-state IGST, FY numbering, PDF', async () => {
    const bad = await h.call('POST', '/api/udyog/invoices', { token: msme.token, body: { buyer: { name: 'X' }, items: [{ description: 'Sev', qty: 1, rate: 10, gstPct: 7 }] } });
    assert.equal(bad.status, 400);
    const intra = await h.call('POST', '/api/udyog/invoices', { token: msme.token, body: { buyer: { name: 'Indore Kirana', gstin: '23AAAPL1234C1Z5' }, items: [{ description: 'Ratlami Sev 1 kg', hsn: '2106', qty: 100, unit: 'kg', rate: 220, gstPct: 12 }] } });
    assert.equal(intra.status, 201, JSON.stringify(intra.body));
    assert.equal(intra.body.data.interState, false);
    assert.deepEqual(intra.body.data.totals, { taxable: 22000, cgst: 1320, sgst: 1320, igst: 0, total: 24640 });
    assert.match(intra.body.data.number, /^AV\/\d{4}-\d{2}\/0001$/);
    const inter = await h.call('POST', '/api/udyog/invoices', { token: msme.token, body: { buyer: { name: 'Pune Traders', gstin: '27AAAPL1234C1Z1' }, items: [{ description: 'Sev', qty: 10, rate: 200, gstPct: 12 }] } });
    assert.equal(inter.body.data.interState, true);
    assert.equal(inter.body.data.totals.igst, 240);
    assert.match(inter.body.data.number, /0002$/);
    const list = await h.call('GET', '/api/udyog/invoices', { token: msme.token });
    assert.equal(list.body.data.monthly[0].invoices, 2);
    assert.equal(list.body.data.monthly[0].total, 26880);
    const pdf = await h.call('GET', `/api/udyog/invoices/${intra.body.data._id}/pdf`, { token: msme.token, raw: true });
    assert.equal(pdf.status, 200);
    assert.equal(require('../services/udyog').amountInWords(24640), 'Rupees Twenty Four Thousand Six Hundred Forty Only');
});
