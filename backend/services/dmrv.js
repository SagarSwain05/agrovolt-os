'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — automated dMRV & Tap-to-Earn carbon wallet (CCTS / Verra ready)
// • Two activity baselines, each with its methodology tag:
//     grid displacement (solar kWh × CEA grid EF)        — CDM AMS-I.D / I.F
//     diesel displacement by a solar pump (litres × 2.68) — CDM AMS-I.B
// • A day is "verifiable" when a metered device reading backs it.
// • FPO/CSC aggregators bundle member farms' unbatched credits into a Carbon
//   Credit Certificate batch; each member gets a transparent payout line
//   (gross → aggregator fee → tenant split → net). Credits are marked with the
//   batch so they can never be sold twice.
// ═══════════════════════════════════════════════════════════════════════════
const CarbonTransaction = require('../models/CarbonTransaction');
const SolarData = require('../models/SolarData');
const packs = require('./packs');

const METH = { grid: 'CDM AMS-I.D / I.F (grid-connected / captive renewable)', diesel: 'CDM AMS-I.B (solar water pumping displacing diesel)' };
const DEFAULT_PRICE = 1500;
const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

/** Accrue daily diesel-displacement credits for a farm with a solar pump (idempotent per day). */
async function accrueDiesel(farm, days = 60) {
    if (farm?.pump?.source !== 'solar' || !(farm.pump.hp > 0)) return 0;
    const feasibility = require('./feasibility');
    const pack = packs.forFarm(farm);
    const acres = farm.farmSize || 1;
    const water = (feasibility.cropWaterNeedM3 || (() => null))({ pack, crops: (farm.crops || []).map((c) => c.cropName), acres });
    const annualM3 = water?.m3 || acres * 4046.86 * 0.5; // ~500 mm gross if unknown
    const flow = feasibility.pumpFlowM3h(farm.pump.hp, farm.pump.headM || 30);
    const hoursPerDay = annualM3 / Math.max(1, flow) / 365;
    const litresPerDay = hoursPerDay * farm.pump.hp * 0.27;
    const kgPerDay = litresPerDay * pack.emissions.dieselKgPerLitre;
    const since = new Date(Math.max(Date.now() - days * 86400e3, new Date(farm.solarSince || farm.createdAt || Date.now()).getTime()));
    const ops = [];
    for (let t = since.getTime(); t < Date.now() - 86400e3; t += 86400e3) {
        const day = new Date(t).toISOString().slice(0, 10);
        ops.push({ updateOne: { filter: { farmId: farm._id, sourceDay: `D-${day}` }, update: { $setOnInsert: {
            userId: farm.userId, transactionType: 'earned', creditsEarned: round(kgPerDay / 1000, 4), co2ReducedKg: round(kgPerDay, 2),
            monetaryValue: round(kgPerDay / 1000 * DEFAULT_PRICE, 2), description: `Solar pump displaced ~${round(litresPerDay, 2)} L diesel on ${day}`,
            methodology: METH.diesel, verifiable: false, timestamp: new Date(day + 'T18:00:00Z'),
        } }, upsert: true } });
    }
    if (ops.length) await CarbonTransaction.bulkWrite(ops, { ordered: false });
    return ops.length;
}

/** Wallet summary for a farm: balance, breakdown, verifiable share, payouts. */
async function wallet(farm, user) {
    await accrueDiesel(farm).catch(() => 0);
    const txs = await CarbonTransaction.find({ farmId: farm._id }).lean();
    const earned = txs.filter((t) => t.transactionType === 'earned');
    const withdrawn = txs.filter((t) => t.transactionType !== 'earned').reduce((s, t) => s + t.creditsEarned, 0);
    const unbatched = earned.filter((t) => !t.batchId);
    const metered = new Set((await SolarData.find({ farmId: farm._id, source: 'device' }).select('day').lean()).map((r) => r.day));
    const isVerifiable = (t) => t.verifiable || (t.sourceDay && metered.has(t.sourceDay));
    const sum = (arr) => arr.reduce((s, t) => s + (t.creditsEarned || 0), 0);
    const diesel = unbatched.filter((t) => String(t.sourceDay || '').startsWith('D-'));
    const grid = unbatched.filter((t) => !String(t.sourceDay || '').startsWith('D-') && t.sourceDay);
    const manual = unbatched.filter((t) => !t.sourceDay);
    const available = Math.max(0, sum(unbatched) - withdrawn);
    const price = (() => { try { return require('../mlModels/carbonIntelligence').getCurrentPrice?.() || DEFAULT_PRICE; } catch { return DEFAULT_PRICE; } })();
    const CarbonPayout = require('../models/CarbonPayout');
    const payouts = await CarbonPayout.find({ $or: [{ userId: user._id }, { 'splits.userId': user._id }] }).sort({ createdAt: -1 }).limit(30).lean();
    const split = await require('./tenancy').splitFor(user._id, 'carbon', Math.round(available * price * 0.9));
    return {
        balanceT: round(available), pricePerTInr: price, valueInr: Math.round(available * price),
        breakdown: {
            grid: { tco2e: round(sum(grid)), methodology: METH.grid, days: grid.length },
            diesel: { tco2e: round(sum(diesel)), methodology: METH.diesel, days: diesel.length },
            other: { tco2e: round(sum(manual)) },
        },
        verifiableT: round(sum(unbatched.filter(isVerifiable))), verifiablePct: unbatched.length ? Math.round(unbatched.filter(isVerifiable).length / unbatched.length * 100) : 0,
        lifetimeT: round(sum(earned)), batchedT: round(sum(earned.filter((t) => t.batchId))),
        payouts, paidInr: payouts.filter((p) => p.status === 'paid').reduce((s, p) => s + (p.splits?.find((x) => String(x.userId) === String(user._id))?.amountInr ?? (String(p.userId) === String(user._id) ? p.netInr : 0)), 0),
        estimate: { feePct: 10, grossInr: Math.round(available * price), netInr: Math.round(available * price * 0.9), splits: split },
        registryNote: 'Credits are measured and hash-chained in AgroVolt; sale on India CCTS or Verra requires validation and registry issuance through the aggregator (FPO / project developer).',
    };
}

/** Create a CCC batch for an aggregator's member farms. */
async function createBatch(aggregator, { from, to, pricePerTInr, feePct = 10, buyer }) {
    const Farm = require('../models/Farm');
    const User = require('../models/User');
    const CarbonBatch = require('../models/CarbonBatch');
    const CarbonPayout = require('../models/CarbonPayout');
    const verify = require('./verify');
    const farms = await Farm.find({ epcPartnerId: aggregator._id, kind: { $ne: 'site' } }).lean();
    if (!farms.length) throw Object.assign(new Error('No member farms are linked to you yet'), { status: 400 });
    const price = Number(pricePerTInr) > 0 ? Number(pricePerTInr) : DEFAULT_PRICE;
    const fee = Math.max(0, Math.min(25, Number(feePct) || 0));
    const fromDay = from || '0000-00-00', toDay = to || new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
    const members = [];
    const batchMeth = new Set();
    for (const f of farms) {
        await accrueDiesel(f).catch(() => 0);
        const txs = await CarbonTransaction.find({ farmId: f._id, transactionType: 'earned', batchId: { $exists: false }, sourceDay: { $type: 'string' } }).lean();
        const inPeriod = txs.filter((t) => { const d = String(t.sourceDay).replace(/^D-/, ''); return d >= fromDay && d <= toDay; });
        if (!inPeriod.length) continue;
        const metered = new Set((await SolarData.find({ farmId: f._id, source: 'device' }).select('day').lean()).map((r) => r.day));
        const t = inPeriod.reduce((s, x) => s + x.creditsEarned, 0);
        const v = inPeriod.filter((x) => x.verifiable || metered.has(x.sourceDay)).reduce((s, x) => s + x.creditsEarned, 0);
        inPeriod.forEach((x) => batchMeth.add(x.methodology || METH.grid));
        members.push({ farm: f, txIds: inPeriod.map((x) => x._id), tco2e: round(t), verifiableTco2e: round(v) });
    }
    if (!members.length) throw Object.assign(new Error('No unbatched credits in this period'), { status: 400 });
    const batch = new CarbonBatch({ aggregatorId: aggregator._id, period: { from: fromDay, to: toDay }, pricePerTInr: price, feePct: fee, buyer, methodology: [...batchMeth] });
    for (const m of members) {
        const owner = await User.findById(m.farm.userId).select('name').lean();
        const gross = Math.round(m.tco2e * price), feeInr = Math.round(gross * fee / 100), net = gross - feeInr;
        const splits = await require('./tenancy').splitFor(m.farm.userId, 'carbon', net);
        const payout = await CarbonPayout.create({ userId: m.farm.userId, farmId: m.farm._id, batchId: batch._id, tco2e: m.tco2e, pricePerTInr: price, grossInr: gross, feeInr, netInr: net, splits: splits.length ? splits : [{ party: 'farmer', userId: m.farm.userId, pct: 100, amountInr: net }] });
        batch.members.push({ farmId: m.farm._id, userId: m.farm.userId, name: owner?.name, tco2e: m.tco2e, verifiableTco2e: m.verifiableTco2e, grossInr: gross, feeInr, netInr: net, payoutId: payout._id });
        await CarbonTransaction.updateMany({ _id: { $in: m.txIds } }, { batchId: batch._id });
    }
    const T = batch.members.reduce((a, m) => ({ tco2e: a.tco2e + m.tco2e, verifiableTco2e: a.verifiableTco2e + m.verifiableTco2e, grossInr: a.grossInr + m.grossInr, feeInr: a.feeInr + m.feeInr, netInr: a.netInr + m.netInr }), { tco2e: 0, verifiableTco2e: 0, grossInr: 0, feeInr: 0, netInr: 0 });
    batch.totals = { ...T, tco2e: round(T.tco2e), verifiableTco2e: round(T.verifiableTco2e), members: batch.members.length };
    const v = await verify.issue({
        kind: 'ccc', userId: aggregator._id, refId: batch._id, title: `Carbon Credit Certificate batch — ${batch.totals.tco2e} tCO₂e`, subject: aggregator.organization || aggregator.name,
        payload: { period: batch.period, members: batch.members.map((m) => ({ farmId: String(m.farmId), tco2e: m.tco2e, verifiableTco2e: m.verifiableTco2e, netInr: m.netInr })), pricePerTInr: price, feePct: fee, methodology: batch.methodology },
        public: { period: `${fromDay} → ${toDay}`, members: batch.totals.members, tco2e: batch.totals.tco2e, verifiableTco2e: batch.totals.verifiableTco2e, pricePerTInr: price, aggregatorFeePct: fee, farmerShareInr: batch.totals.netInr, methodology: batch.methodology, registry: 'pending (India CCTS / Verra / Gold Standard)' },
    });
    batch.code = v.code;
    await batch.save();
    await CarbonPayout.updateMany({ batchId: batch._id }, { batchCode: v.code });
    return batch;
}

module.exports = { accrueDiesel, wallet, createBatch, METH, DEFAULT_PRICE };
