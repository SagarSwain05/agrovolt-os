'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let tenant, owner, fpo, msme, far, insurer;
const lastCode = (to) => {
    const box = require('../services/email').outbox().filter((m) => m.to === to);
    return /: (\d{6})$/.exec(box[box.length - 1]?.subject || '')?.[1];
};
const day = (n) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
const VOICE = { mimeType: 'audio/webm', data: Buffer.from('fake-voice-consent').toString('base64') };

before(async () => {
    await h.start();
    tenant = await h.user('farmer', { name: 'Kamla Bai' });
    owner = await h.user('farmer', { name: 'Ramesh Patidar' });
    fpo = await h.user('fpo', { organization: 'Malwa Kisan FPO' });
    msme = await h.user('msme', { organization: 'Sanwer Namkeen' });
    far = await h.user('msme', { latitude: 26.9, longitude: 75.8, state: 'Rajasthan', district: 'Jaipur', organization: 'Far Unit' });
    insurer = await h.user('insurer', { organization: 'Gramin Micro-Insurance' });
    // Tenant farm: 5 kW solar, solar pump, linked to the FPO
    const Farm = require('../models/Farm');
    const me = await h.call('GET', '/api/farm', { token: tenant.token });
    const fpoMe = await h.call('GET', '/api/auth/me', { token: fpo.token });
    await Farm.updateOne({ _id: me.body.data._id }, { solarInstalled: true, solarCapacityKW: 5, solarSince: new Date(Date.now() - 20 * 86400e3), pump: { source: 'solar', hp: 5, headM: 30 }, epcPartnerId: fpoMe.body.data._id, farmSize: 3 });
});
after(h.stop);

// ── G2 Dual-consent tenant ledger ───────────────────────────────────────────
let agreementId, inviteToken, agreementCode;
test('G2: cultivator creates the agreement and consents with OTP + voice', async () => {
    const bad = await h.call('POST', '/api/tenancy', { token: tenant.token, body: { landowner: { name: 'R' }, splits: {} } });
    assert.equal(bad.status, 400);
    const c = await h.call('POST', '/api/tenancy', { token: tenant.token, body: { landowner: { name: 'Ramesh Patidar', email: owner.email }, khasraNumbers: ['45/2'], village: 'Bicholi', areaAcres: 3, splits: { carbon: { cultivator: 70 }, solar: { cultivator: 60 }, mandi: { cultivator: 80 } } } });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    agreementId = c.body.data._id;
    assert.equal(c.body.data.status, 'pending_cultivator');
    assert.deepEqual(c.body.data.splits.solar, { cultivator: 60, landowner: 40 });
    const noVoice = await h.call('POST', `/api/tenancy/${agreementId}/consent`, { token: tenant.token, body: { code: lastCode(tenant.email) } });
    assert.equal(noVoice.status, 400);
    const wrong = await h.call('POST', `/api/tenancy/${agreementId}/consent`, { token: tenant.token, body: { code: '000000', voice: VOICE } });
    assert.equal(wrong.status, 400);
    const ok = await h.call('POST', `/api/tenancy/${agreementId}/consent`, { token: tenant.token, body: { code: lastCode(tenant.email), voice: VOICE } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.status, 'pending_landowner');
    assert.equal(ok.body.data.invite.emailed, true);
    inviteToken = ok.body.data.invite.link.split('/').pop();
});

test('G2: landowner opens the invite, consents → agreement active & publicly verifiable', async () => {
    const inv = await h.call('GET', `/api/tenancy/invite/${inviteToken}`);
    assert.equal(inv.status, 200);
    assert.equal(inv.body.data.cultivator.name, 'Kamla Bai');
    assert.match(inv.body.data.clause.hi, /स्वामित्व/);
    const ok = await h.call('POST', `/api/tenancy/invite/${inviteToken}/consent`, { body: { code: lastCode(owner.email), voice: VOICE } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.status, 'active');
    agreementCode = ok.body.data.verifyCode;
    assert.match(agreementCode, /^AV-TL-/);
    const v = await h.call('GET', `/api/verify/${agreementCode}`);
    assert.equal(v.body.data.public.solarSplit, '60/40');
    assert.match(v.body.data.public.ownershipClause, /does not transfer/);
    const reused = await h.call('GET', `/api/tenancy/invite/${inviteToken}`);
    assert.equal(reused.status, 404, 'invite link is single-use');
    const pdf = await h.call('GET', `/api/tenancy/${agreementId}/pdf`, { token: owner.token, raw: true });
    assert.equal(pdf.status, 200);
});

test('G2: mandi sale is split automatically and both see it in the ledger', async () => {
    const l = await h.call('POST', '/api/mandi/lots', { token: tenant.token, body: { commodity: 'Wheat', quantityQtl: 10, mandi: 'Dewas' } });
    const s = await h.call('PUT', `/api/mandi/lots/${l.body.data._id}/sold`, { token: tenant.token, body: { pricePerQtl: 2500 } });
    assert.equal(s.body.data.payoutInr, 25000);
    const lo = s.body.data.splits.find((x) => x.party === 'landowner');
    assert.equal(lo.amountInr, 5000);
    assert.equal(s.body.data.splits.find((x) => x.party === 'cultivator').amountInr, 20000);
    const led = await h.call('GET', '/api/tenancy/ledger', { token: owner.token });
    assert.equal(led.body.data.myShareInr, 5000);
});

// ── G1 dMRV carbon wallet & CCC batches ─────────────────────────────────────
test('G1: wallet shows grid + diesel-displacement credits with methodology', async () => {
    const CarbonTransaction = require('../models/CarbonTransaction');
    const me = await h.call('GET', '/api/farm', { token: tenant.token });
    const farmId = me.body.data._id;
    const userId = me.body.data.userId;
    for (let i = 2; i <= 11; i++) await CarbonTransaction.create({ userId, farmId, transactionType: 'earned', creditsEarned: 0.0164, co2ReducedKg: 16.4, sourceDay: day(i), methodology: 'CDM AMS-I.D / I.F (grid-connected / captive renewable)' });
    const w = await h.call('GET', '/api/carbon/dmrv', { token: tenant.token });
    assert.equal(w.status, 200, JSON.stringify(w.body));
    assert.ok(w.body.data.breakdown.grid.tco2e >= 0.16);
    assert.ok(w.body.data.breakdown.diesel.tco2e > 0, 'solar pump displaces diesel');
    assert.match(w.body.data.breakdown.diesel.methodology, /AMS-I.B/);
    assert.ok(w.body.data.valueInr > 0);
    assert.equal(w.body.data.estimate.splits[1].party, 'landowner', 'carbon estimate shows the tenancy split');
    assert.equal(w.body.data.partner.name, 'Malwa Kisan FPO');
    const tap = await h.call('POST', '/api/carbon/tap', { token: tenant.token });
    assert.equal(tap.body.data.status, 'requested');
});

let batchId;
test('G1: FPO bundles members into a CCC batch; credits cannot be sold twice; payout with split', async () => {
    const denied = await h.call('POST', '/api/carbon/batches', { token: tenant.token, body: {} });
    assert.equal(denied.status, 403);
    const b = await h.call('POST', '/api/carbon/batches', { token: fpo.token, body: { pricePerTInr: 2000, feePct: 10, from: day(60), to: day(1) } });
    assert.equal(b.status, 201, JSON.stringify(b.body));
    batchId = b.body.data._id;
    assert.match(b.body.data.code, /^AV-CC-/);
    assert.equal(b.body.data.totals.members, 1);
    const m = b.body.data.members[0];
    assert.equal(m.feeInr, Math.round(m.grossInr * 0.1));
    const again = await h.call('POST', '/api/carbon/batches', { token: fpo.token, body: { pricePerTInr: 2000, from: day(60), to: day(1) } });
    assert.equal(again.status, 400, 'no unbatched credits left');
    const w = await h.call('GET', '/api/carbon/dmrv', { token: tenant.token });
    assert.ok(w.body.data.balanceT < 0.01, 'batched credits leave the available balance');
    const sell = await h.call('POST', '/api/carbon/withdraw', { token: tenant.token, body: { credits: 0.1 } });
    assert.equal(sell.status, 400, 'batched credits cannot be withdrawn');
    const pay = await h.call('POST', `/api/carbon/batches/${batchId}/pay`, { token: fpo.token, body: { upiRef: 'UPI2611' } });
    assert.equal(pay.body.data.status, 'paid');
    const after = await h.call('GET', '/api/carbon/dmrv', { token: tenant.token });
    const p = after.body.data.payouts[0];
    assert.equal(p.status, 'paid');
    assert.equal(p.splits.find((x) => x.party === 'landowner').pct, 30);
    const led = await h.call('GET', '/api/tenancy/ledger', { token: owner.token });
    assert.ok(led.body.data.rows.some((r) => r.kind === 'carbon'));
});

// ── G4 P2P solar trading ────────────────────────────────────────────────────
let contractId;
test('G4: dynamic quote inside the pack band; offer → nearby buyer proposes → seller accepts', async () => {
    const q = await h.call('GET', '/api/energy/quote', { token: tenant.token });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.ok(q.body.data.pricePerKwh >= q.body.data.band.min && q.body.data.pricePerKwh <= q.body.data.band.max);
    assert.ok(q.body.data.buyerSavingVsCommercial > 0);
    assert.equal(q.body.data.canSell, true);
    const noSolar = await h.call('POST', '/api/energy/offers', { token: owner.token, body: { kwhPerDay: 5 } });
    assert.equal(noSolar.status, 400);
    const o = await h.call('POST', '/api/energy/offers', { token: tenant.token, body: { kwhPerDay: 10, pricePerKwh: 99 } });
    assert.equal(o.status, 201);
    assert.ok(o.body.data.pricePerKwh <= q.body.data.band.max, 'price clamped to band');
    await h.call('POST', '/api/energy/demands', { token: msme.token, body: { buyerType: 'cold_storage', kwhPerDay: 8, currentTariffPerKwh: 7.9 } });
    const mkt = await h.call('GET', '/api/energy/market', { token: msme.token });
    assert.ok(mkt.body.data.offers.some((x) => x._id === o.body.data._id));
    const farAway = await h.call('POST', '/api/energy/contracts', { token: far.token, body: { offerId: o.body.data._id, kwhPerDay: 2 } });
    assert.equal(farAway.status, 400);
    const tooMuch = await h.call('POST', '/api/energy/contracts', { token: msme.token, body: { offerId: o.body.data._id, kwhPerDay: 50 } });
    assert.equal(tooMuch.status, 400);
    const c = await h.call('POST', '/api/energy/contracts', { token: msme.token, body: { offerId: o.body.data._id, kwhPerDay: 6, days: 10 } });
    assert.equal(c.status, 201);
    contractId = c.body.data._id;
    const buyerCannot = await h.call('PUT', `/api/energy/contracts/${contractId}`, { token: msme.token, body: { status: 'active' } });
    assert.equal(buyerCannot.status, 403);
    const acc = await h.call('PUT', `/api/energy/contracts/${contractId}`, { token: tenant.token, body: { status: 'active' } });
    assert.equal(acc.body.data.status, 'active');
});

test('G4: daily settlement from generation, solar split with the landowner, UPI payment', async () => {
    const EnergyContract = require('../models/EnergyContract');
    const SolarData = require('../models/SolarData');
    await EnergyContract.updateOne({ _id: contractId }, { startDate: day(3) });
    // The agreement covered the land from 10 days ago (splits never apply before the start date)
    await require('../models/TenancyAgreement').updateOne({ _id: agreementId }, { startDate: new Date(Date.now() - 10 * 86400e3) });
    const me = await h.call('GET', '/api/farm', { token: tenant.token });
    for (const [n, kwh] of [[3, 20], [2, 4], [1, 21]]) await SolarData.create({ farmId: me.body.data._id, day: day(n), date: new Date(day(n) + 'T12:00:00Z'), energyProduced: kwh, source: n === 1 ? 'device' : 'model' });
    const r = await h.call('GET', '/api/energy/contracts', { token: msme.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const s = r.body.data.settlements;
    assert.equal(s.length, 3);
    assert.equal(s.find((x) => x.day === day(2)).kwh, 4, 'cloudy day: delivered = generation');
    assert.equal(s.find((x) => x.day === day(1)).source, 'metered');
    const one = s.find((x) => x.day === day(3));
    assert.equal(one.kwh, 6);
    assert.equal(one.splits.find((x) => x.party === 'landowner').pct, 40);
    const pay = await h.call('PUT', `/api/energy/settlements/${one._id}/pay`, { token: msme.token, body: { upiRef: 'UPI99' } });
    assert.equal(pay.body.data.status, 'paid');
    const seller = await h.call('GET', '/api/energy/contracts', { token: tenant.token });
    assert.ok(seller.body.data.totals.earnedInr > 0);
});

// ── G3 Green Passport ───────────────────────────────────────────────────────
test('G3: MSME green passport pulls P2P solar kWh, reports per-tonne & vs benchmark', async () => {
    const bad = await h.call('POST', '/api/passport', { token: msme.token, body: { productType: 'nope', productName: 'x', quantity: 1 } });
    assert.equal(bad.status, 400);
    const r = await h.call('POST', '/api/passport', { token: msme.token, body: { productType: 'namkeen', productName: 'Ratlami Sev 1 kg packs', hsCode: '2106', quantity: 1000, unit: 'kg', autoP2P: true, inputs: { gridKwh: 300, lpgKg: 40, packagingPlasticKg: 15, transport: [{ mode: 'road', km: 600, tonnes: 1 }] } } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const e = r.body.data.emissions;
    assert.ok(r.body.data.inputs.solarP2pKwh > 0, 'P2P solar pulled from settlements');
    assert.ok(e.renewableSharePct > 0);
    assert.ok(Math.abs(e.perTonne - e.perKg * 1000) < 1);
    assert.ok(e.reductionPct > 0, 'below the namkeen benchmark');
    const v = await h.call('GET', `/api/verify/${r.body.data.verifyCode}`);
    assert.equal(v.body.data.kind, 'passport');
    assert.equal(v.body.data.public.kgCo2ePerKg, e.perKg);
    const pdf = await h.call('GET', `/api/passport/${r.body.data._id}/pdf`, { token: msme.token, raw: true });
    assert.equal(pdf.status, 200);
    const pcs = await h.call('POST', '/api/passport', { token: msme.token, body: { productType: 'auto_part', productName: 'Brake drum', quantity: 50, unit: 'pcs', inputs: { gridKwh: 100 } } });
    assert.equal(pcs.status, 400, 'pieces need a mass');
});

// ── G5 Parametric climate triggers ──────────────────────────────────────────
test('G5: heat during wheat flowering creates one verified trigger (deduplicated)', async () => {
    const parametric = require('../services/parametric');
    const Farm = require('../models/Farm');
    const Crop = require('../models/Crop');
    const User = require('../models/User');
    const me = await h.call('GET', '/api/farm', { token: tenant.token });
    const farm = await Farm.findById(me.body.data._id);
    await Crop.create({ farmId: farm._id, cropName: 'Wheat', season: 'rabi', sowingDate: new Date(Date.now() - 80 * 86400e3), expectedHarvestDate: new Date(Date.now() + 40 * 86400e3) });
    const series = Array.from({ length: 14 }, (_, i) => ({ day: day(14 - i), tmax: i >= 10 ? 37 + (i - 10) : 31, rain: 0, radiationRatio: 0.8 }));
    const u = await User.findById(farm.userId);
    const created = await parametric.evaluate(farm, u, { series });
    assert.deepEqual(created.map((c) => c.ruleId), ['wheat_flowering_heat']);
    assert.equal(created[0].days, 4);
    assert.ok(created[0].indicativeReliefInr > 0);
    const again = await parametric.evaluate(farm, u, { series });
    assert.equal(again.length, 0, 'same window is not triggered twice');
    const v = await h.call('GET', `/api/verify/${created[0].verifyCode}`);
    assert.equal(v.body.data.public.peakValue, 40);
    const mine = await h.call('GET', '/api/climate/triggers', { token: tenant.token });
    assert.equal(mine.body.data.triggers.length, 1);
    const fpoView = await h.call('GET', '/api/climate/partner', { token: fpo.token });
    assert.equal(fpoView.body.data.length, 1);
    const stranger = await h.call('PUT', `/api/climate/triggers/${created[0]._id}/payout`, { token: msme.token, body: { status: 'paid' } });
    assert.equal(stranger.status, 403);
    const paid = await h.call('PUT', `/api/climate/triggers/${created[0]._id}/payout`, { token: insurer.token, body: { status: 'paid', amountInr: 12000, ref: 'PMFBY-REL-1' } });
    assert.equal(paid.body.data.payout.status, 'paid');
});

test('G5: rain and irradiance-collapse rules; no trigger on normal weather', () => {
    const { runFor } = require('../services/parametric');
    const s = Array.from({ length: 10 }, (_, i) => ({ day: day(10 - i), tmax: 30, rain: i === 8 ? 80 : 0, radiationRatio: i >= 5 && i <= 7 ? 0.2 : 0.8 }));
    assert.ok(runFor(s, { metric: 'rain', op: '>=', value: 65, consecutiveDays: 1 }));
    assert.equal(runFor(s, { metric: 'radiationRatio', op: '<', value: 0.35, consecutiveDays: 3 }).length, 3);
    assert.equal(runFor(s, { metric: 'tmax', op: '>', value: 44, consecutiveDays: 4 }), null);
});

test('G2: either party can end the agreement; future payouts are no longer split', async () => {
    const r = await h.call('POST', `/api/tenancy/${agreementId}/revoke`, { token: owner.token, body: { reason: 'season over' } });
    assert.equal(r.body.data.status, 'revoked');
    const v = await h.call('GET', `/api/verify/${agreementCode}`);
    assert.equal(v.body.data.status, 'revoked');
    const me = await h.call('GET', '/api/auth/me', { token: tenant.token });
    assert.deepEqual(await require('../services/tenancy').splitFor(me.body.data._id, 'mandi', 1000), []);
});
