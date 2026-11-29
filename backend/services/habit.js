'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Daily Habit Engine (frequency ladder)
//   daily    — listen to the daily feed (streak), pump schedule, mandi rate
//   weekly   — Lens scan of panels / crop (or QC run for MSMEs)
//   seasonal — grade the harvest, decide hold-or-sell, book storage / e-NAM
//   annual   — DPR, subsidy / claim packets, renew tenancy agreements
// Plus "₹ earned & saved this month" across every loop, so the value of
// coming back is visible every day.
// ═══════════════════════════════════════════════════════════════════════════
const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** Record today's visit; returns { streak, best }. */
async function touch(userId) {
    const User = require('../models/User');
    const u = await User.findById(userId).select('habit');
    if (!u) return null;
    const today = istDay();
    const yesterday = istDay(new Date(Date.now() - 86400e3));
    const h = u.habit || {};
    if (h.lastDay !== today) {
        h.streak = h.lastDay === yesterday ? (h.streak || 0) + 1 : 1;
        h.best = Math.max(h.best || 0, h.streak);
        h.lastDay = today;
        u.habit = h;
        await u.save();
    }
    return { streak: h.streak, best: h.best };
}

async function money(user, farm) {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const day0 = monthStart.toISOString().slice(0, 10);
    const parts = {};
    const mine = (splits, fallback) => splits?.find((s) => String(s.userId) === String(user._id))?.amountInr ?? fallback;
    try {
        const SolarData = require('../models/SolarData');
        if (farm) parts.solar = Math.round((await SolarData.find({ farmId: farm._id, day: { $gte: day0 } }).select('revenue').lean()).reduce((s, r) => s + (r.revenue || 0), 0));
    } catch { /* none */ }
    try {
        const CarbonPayout = require('../models/CarbonPayout');
        parts.carbon = Math.round((await CarbonPayout.find({ 'splits.userId': user._id, status: 'paid', paidAt: { $gte: monthStart } }).lean()).reduce((s, p) => s + (mine(p.splits, 0) || 0), 0));
    } catch { /* none */ }
    try {
        const EnergySettlement = require('../models/EnergySettlement');
        const rows = await EnergySettlement.find({ day: { $gte: day0 }, $or: [{ sellerId: user._id }, { 'splits.userId': user._id }] }).lean();
        parts.p2p = Math.round(rows.reduce((s, r) => s + (mine(r.splits, String(r.sellerId) === String(user._id) ? r.amountInr : 0) || 0), 0));
    } catch { /* none */ }
    try {
        const CarbonTransaction = require('../models/CarbonTransaction');
        if (farm) {
            const d = await CarbonTransaction.find({ farmId: farm._id, sourceDay: { $gte: `D-${day0}`, $lt: 'D-9' } }).select('co2ReducedKg').lean();
            const litres = d.reduce((s, x) => s + (x.co2ReducedKg || 0), 0) / 2.68;
            parts.diesel = Math.round(litres * (require('./packs').forFarm(farm).tariffs.dieselPerLitre || 92));
        }
    } catch { /* none */ }
    try {
        const Job = require('../models/Job');
        if (user.role === 'technician') parts.jobs = Math.round((await Job.find({ technicianId: user._id, status: 'completed', completedAt: { $gte: monthStart } }).lean()).reduce((s, j) => s + (j.paidInr || j.offeredInr || 0), 0));
    } catch { /* none */ }
    for (const k of Object.keys(parts)) if (!parts[k]) delete parts[k];
    return { total: Object.values(parts).reduce((s, v) => s + v, 0), parts, since: day0 };
}

async function ladder(user) {
    const Farm = require('../models/Farm');
    const farm = await Farm.findOne({ userId: user._id }).lean();
    const items = [];
    const since = (days) => new Date(Date.now() - days * 86400e3);
    const h = user.habit || {};
    const today = istDay();
    items.push({ freq: 'daily', key: 'feed', done: h.lastDay === today, href: user.role === 'msme' ? '/udyog' : user.role === 'technician' ? '/kaushal' : '/dashboard' });

    if (user.role === 'technician') {
        const Job = require('../models/Job');
        const open = await Job.countDocuments({ status: 'open' });
        items.push({ freq: 'daily', key: 'jobs', done: false, count: open, href: '/kaushal?tab=jobs' });
        const passed = await require('../models/TechnicianProfile').findOne({ userId: user._id }).select('verifiedTracks').lean();
        items.push({ freq: 'weekly', key: 'lab', done: (passed?.verifiedTracks || []).some((v) => new Date(v.passedAt) > since(7)), href: '/kaushal' });
    } else if (user.role === 'msme') {
        const QcBatch = require('../models/QcBatch');
        items.push({ freq: 'weekly', key: 'qc', done: !!(await QcBatch.findOne({ userId: user._id, createdAt: { $gte: since(7) } }).lean()), href: '/udyog/qc' });
        const ClaimPacket = require('../models/ClaimPacket');
        items.push({ freq: 'annual', key: 'claims', done: !!(await ClaimPacket.findOne({ userId: user._id, createdAt: { $gte: since(365) } }).lean()), href: '/udyog' });
    } else if (farm && farm.kind !== 'site') {
        const LensScan = require('../models/LensScan');
        const DiseaseScan = require('../models/DiseaseScan');
        const scanned = (await LensScan.findOne({ userId: user._id, createdAt: { $gte: since(7) } }).lean()) || (await DiseaseScan.findOne({ farmId: farm._id, scannedAt: { $gte: since(7) } }).lean());
        items.push({ freq: 'weekly', key: 'scan', done: !!scanned, href: '/lens?mode=dual' });
        const Crop = require('../models/Crop');
        const harvest = await Crop.findOne({ farmId: farm._id, status: { $ne: 'harvested' }, expectedHarvestDate: { $gte: since(10), $lte: new Date(Date.now() + 21 * 86400e3) } }).lean();
        if (harvest) {
            const GradeReport = require('../models/GradeReport');
            const graded = await GradeReport.findOne({ userId: user._id, commodity: harvest.cropName, createdAt: { $gte: since(30) } }).lean();
            items.push({ freq: 'seasonal', key: 'harvest', crop: harvest.cropName, done: !!graded, href: `/mandi?crop=${harvest.cropName}&tab=hold` });
        }
        const Dpr = require('../models/Dpr');
        items.push({ freq: 'annual', key: 'dpr', done: !!(await Dpr.findOne({ userId: user._id }).lean()) || !!farm.solarInstalled, href: '/feasibility' });
        const T = require('../models/TenancyAgreement');
        const ending = await T.findOne({ cultivatorId: user._id, status: 'active', endDate: { $lte: new Date(Date.now() + 30 * 86400e3) } }).lean();
        if (ending) items.push({ freq: 'annual', key: 'tenancy', done: false, href: '/tenancy' });
    }
    return { streak: h.lastDay === today || h.lastDay === istDay(new Date(Date.now() - 86400e3)) ? h.streak || 0 : 0, best: h.best || 0, items, money: await money(user, farm) };
}

module.exports = { touch, ladder, money, istDay };
