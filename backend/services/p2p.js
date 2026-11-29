'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — "UPI for Kilowatts": hyperlocal P2P solar energy exchange
// • Dynamic price inside the pack band [DISCOM buy-back + margin, commercial
//   tariff − margin]: more sun today → cheaper; more local demand than supply
//   → dearer. Rounded to 5 paise.
// • Matching is restricted to ≤ 5 km (same 11 kV feeder in practice).
// • Daily settlement: delivered kWh = min(contracted, seller's generation that
//   day − energy already committed to earlier contracts). Metered when a
//   device reported, otherwise estimated from the ledger. Seller income is
//   split with a landowner under an active tenancy agreement.
// Physical wheeling needs a DISCOM / regulator P2P or open-access approval —
// until then settlements are recorded as a financial ledger ("virtual P2P").
// ═══════════════════════════════════════════════════════════════════════════
const packs = require('./packs');

const MAX_KM = 5;
const DIESEL_GENSET_INR_PER_KWH = 24; // small DG set: ~0.3 L/kWh × ₹92 + O&M
const r05 = (v) => Math.round(v * 20) / 20;

function band(pack) {
    const T = pack.tariffs || {};
    return { min: T.p2pBandPerKwh?.min ?? (T.kusumAFeedInPerKwh || 3) + 0.4, max: T.p2pBandPerKwh?.max ?? (T.commercialPerKwh || 8) - 1, commercial: T.commercialPerKwh || 8, feedIn: T.kusumCFeedInPerKwh || T.kusumAFeedInPerKwh || 3 };
}

/** Today's price for a location: sun (peak-sun-hours) and local demand/supply ratio. */
async function quote({ lat, lon, state, psh }) {
    const pack = packs.resolve({ state, lat, lon });
    const b = band(pack);
    if (psh == null) {
        try {
            const om = await require('./weatherService').getOpenMeteo(lat, lon, 0);
            const i = Math.max(0, om.daily.time.indexOf(om.current.time.slice(0, 10)));
            psh = (om.daily.shortwave_radiation_sum[i] || 18) / 3.6;
        } catch { psh = 5; }
    }
    const { supply, demand } = await localBook(lat, lon);
    const ratio = supply > 0 ? demand / supply : demand > 0 ? 1.5 : 1;
    const base = (b.min + b.max) / 2;
    const sunFactor = 1.1 - 0.2 * Math.max(0, Math.min(1.5, psh / 5.5));
    const demandFactor = 0.9 + 0.2 * Math.max(0, Math.min(1.5, ratio)) / 1.5;
    const price = r05(Math.max(b.min, Math.min(b.max, base * sunFactor * demandFactor)));
    return { pricePerKwh: price, band: b, peakSunHours: Math.round(psh * 10) / 10, localSupplyKwh: supply, localDemandKwh: demand, buyerSavingVsCommercial: r05(b.commercial - price), buyerSavingVsDiesel: r05(DIESEL_GENSET_INR_PER_KWH - price), sellerGainVsFeedIn: r05(price - b.feedIn), packId: pack.id };
}

async function localBook(lat, lon) {
    const EnergyOffer = require('../models/EnergyOffer');
    const EnergyDemand = require('../models/EnergyDemand');
    const [offers, demands] = await Promise.all([EnergyOffer.find({ status: 'active' }).lean(), EnergyDemand.find({ status: 'open' }).lean()]);
    const near = (x) => x.location?.latitude != null && packs.haversineKm(lat, lon, x.location.latitude, x.location.longitude) <= MAX_KM;
    return { supply: offers.filter(near).reduce((s, o) => s + o.kwhPerDay, 0), demand: demands.filter(near).reduce((s, d) => s + d.kwhPerDay, 0) };
}

/** Surplus the seller can offer: 14-day mean generation minus own pump use. */
async function suggestedSurplus(farm) {
    const SolarData = require('../models/SolarData');
    const rows = await SolarData.find({ farmId: farm._id, isPartial: { $ne: true } }).sort({ date: -1 }).limit(14).lean();
    const mean = rows.length ? rows.reduce((s, r) => s + (r.energyProduced || 0), 0) / rows.length : (farm.solarCapacityKW || 0) * 4.2;
    const pumpKwh = farm.pump?.source === 'solar' || farm.pump?.source === 'grid' ? (farm.pump.hp || 0) * 0.746 * 3 : 0; // ~3 h pumping/day
    return Math.max(0, Math.round((mean - pumpKwh) * 0.85 * 10) / 10); // keep a 15 % margin
}

/** Settle one contract for one day (idempotent). */
async function settleDay(contract, day) {
    const EnergySettlement = require('../models/EnergySettlement');
    const EnergyContract = require('../models/EnergyContract');
    const SolarData = require('../models/SolarData');
    const Farm = require('../models/Farm');
    if (await EnergySettlement.findOne({ contractId: contract._id, day })) return null;
    const farm = await Farm.findOne({ userId: contract.sellerId }).lean();
    const gen = farm ? await SolarData.findOne({ farmId: farm._id, day }).lean() : null;
    if (!gen) return null;
    const earlier = await EnergyContract.find({ sellerId: contract.sellerId, status: { $in: ['active', 'ended'] }, createdAt: { $lt: contract.createdAt }, startDate: { $lte: day }, endDate: { $gte: day } }).lean();
    const committed = earlier.reduce((s, c) => s + c.kwhPerDay, 0);
    const available = Math.max(0, (gen.energyProduced || 0) - committed);
    const kwh = Math.round(Math.min(contract.kwhPerDay, available) * 100) / 100;
    if (!(kwh > 0)) return null;
    const amount = Math.round(kwh * contract.pricePerKwh * 100) / 100;
    const splits = await require('./tenancy').splitFor(contract.sellerId, 'solar', amount, new Date(day + 'T12:00:00Z'));
    return EnergySettlement.create({
        contractId: contract._id, sellerId: contract.sellerId, buyerId: contract.buyerId, day, kwh, pricePerKwh: contract.pricePerKwh, amountInr: amount,
        source: gen.source === 'device' ? 'metered' : 'estimated', splits: splits.length ? splits : [{ party: 'seller', userId: contract.sellerId, pct: 100, amountInr: amount }],
    }).catch((e) => (e.code === 11000 ? null : Promise.reject(e)));
}

/** Settle every completed day of active contracts (scheduler + on demand). */
async function settleAll({ userId } = {}) {
    const EnergyContract = require('../models/EnergyContract');
    const today = new Date().toISOString().slice(0, 10);
    const q = { status: 'active' };
    if (userId) q.$or = [{ sellerId: userId }, { buyerId: userId }];
    const contracts = await EnergyContract.find(q).lean();
    let n = 0;
    for (const c of contracts) {
        for (let d = new Date(c.startDate + 'T00:00:00Z'); d.toISOString().slice(0, 10) < today && d.toISOString().slice(0, 10) <= c.endDate; d = new Date(d.getTime() + 86400e3)) {
            if (await settleDay(c, d.toISOString().slice(0, 10))) n++;
        }
        if (c.endDate < today) await EnergyContract.updateOne({ _id: c._id }, { status: 'ended' });
    }
    return n;
}

module.exports = { quote, band, suggestedSurplus, settleDay, settleAll, MAX_KM, DIESEL_GENSET_INR_PER_KWH };
