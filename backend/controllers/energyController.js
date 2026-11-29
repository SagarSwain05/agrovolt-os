const Farm = require("../models/Farm");
const EnergyOffer = require("../models/EnergyOffer");
const EnergyDemand = require("../models/EnergyDemand");
const EnergyContract = require("../models/EnergyContract");
const EnergySettlement = require("../models/EnergySettlement");
const p2p = require("../services/p2p");
const packs = require("../services/packs");
const notify = require("../services/notify");

const loc = (f) => ({ latitude: f.location.latitude, longitude: f.location.longitude, district: f.location.district, state: f.location.state });
const km = (a, b) => (a?.latitude != null && b?.latitude != null ? Math.round(packs.haversineKm(a.latitude, a.longitude, b.latitude, b.longitude) * 10) / 10 : null);
const day = (d) => new Date(d).toISOString().slice(0, 10);

// @route GET /api/energy/quote
exports.quote = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  if (!farm) return res.status(404).json({ success: false, message: "Location not set" });
  const q = await p2p.quote({ lat: farm.location.latitude, lon: farm.location.longitude, state: farm.location.state });
  const canSell = farm.solarInstalled && farm.solarCapacityKW > 0;
  res.json({ success: true, data: { ...q, canSell, suggestedSurplusKwh: canSell ? await p2p.suggestedSurplus(farm) : 0, note: "Virtual P2P: settlement is a financial ledger until a DISCOM / regulator P2P or open-access approval allows physical wheeling." } });
};

// @route POST /api/energy/offers { kwhPerDay, pricePerKwh?, window? }
exports.createOffer = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  if (!farm?.solarInstalled || !(farm.solarCapacityKW > 0)) return res.status(400).json({ success: false, message: "Add your solar system in Settings first" });
  const kwh = Number(req.body?.kwhPerDay);
  const max = Math.max(1, (farm.solarCapacityKW || 0) * 6);
  if (!(kwh > 0 && kwh <= max)) return res.status(400).json({ success: false, message: `kWh per day must be between 0.5 and ${max}` });
  const q = await p2p.quote({ lat: farm.location.latitude, lon: farm.location.longitude, state: farm.location.state });
  const price = Number(req.body?.pricePerKwh) > 0 ? Math.max(q.band.min, Math.min(q.band.max, Number(req.body.pricePerKwh))) : q.pricePerKwh;
  const o = await EnergyOffer.create({ sellerId: req.user._id, farmId: farm._id, kwhPerDay: kwh, pricePerKwh: price, window: String(req.body?.window || "10:00-16:00").slice(0, 20), location: loc(farm) });
  res.status(201).json({ success: true, data: o });
};

// @route PUT /api/energy/offers/:id { status, pricePerKwh?, kwhPerDay? }
exports.updateOffer = async (req, res) => {
  const o = await EnergyOffer.findOne({ _id: req.params.id, sellerId: req.user._id });
  if (!o) return res.status(404).json({ success: false, message: "Offer not found" });
  if (["active", "paused"].includes(req.body?.status)) o.status = req.body.status;
  if (Number(req.body?.kwhPerDay) > 0) o.kwhPerDay = Number(req.body.kwhPerDay);
  if (Number(req.body?.pricePerKwh) > 0) { const b = p2p.band(packs.resolve({ state: o.location?.state })); o.pricePerKwh = Math.max(b.min, Math.min(b.max, Number(req.body.pricePerKwh))); }
  await o.save();
  res.json({ success: true, data: o });
};

// @route POST /api/energy/demands { buyerType, kwhPerDay, maxPricePerKwh?, currentTariffPerKwh? }
exports.createDemand = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  if (!farm) return res.status(404).json({ success: false, message: "Location not set" });
  const kwh = Number(req.body?.kwhPerDay);
  if (!(kwh > 0 && kwh <= 2000)) return res.status(400).json({ success: false, message: "kWh per day is required" });
  const types = ["cold_storage", "atta_chakki", "dairy_chiller", "ev_charging", "msme", "household", "other"];
  const d = await EnergyDemand.create({ buyerId: req.user._id, buyerType: types.includes(req.body?.buyerType) ? req.body.buyerType : req.user.role === "msme" ? "msme" : "other", kwhPerDay: kwh, maxPricePerKwh: Number(req.body?.maxPricePerKwh) || undefined, currentTariffPerKwh: Number(req.body?.currentTariffPerKwh) || undefined, location: loc(farm) });
  res.status(201).json({ success: true, data: d });
};

// @route GET /api/energy/market — offers near me (to buy) and demands near me (to sell to)
exports.market = async (req, res) => {
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  if (!farm) return res.status(404).json({ success: false, message: "Location not set" });
  const me = loc(farm);
  const [offers, demands, myOffers, myDemands] = await Promise.all([
    EnergyOffer.find({ status: "active", sellerId: { $ne: req.user._id } }).populate("sellerId", "name").lean(),
    EnergyDemand.find({ status: "open", buyerId: { $ne: req.user._id } }).populate("buyerId", "name organization").lean(),
    EnergyOffer.find({ sellerId: req.user._id }).lean(),
    EnergyDemand.find({ buyerId: req.user._id }).lean(),
  ]);
  const near = (x) => ({ ...x, distanceKm: km(me, x.location) });
  res.json({ success: true, data: {
    offers: offers.map(near).filter((x) => x.distanceKm != null && x.distanceKm <= p2p.MAX_KM).sort((a, b) => a.pricePerKwh - b.pricePerKwh),
    demands: demands.map(near).filter((x) => x.distanceKm != null && x.distanceKm <= p2p.MAX_KM).sort((a, b) => a.distanceKm - b.distanceKm),
    myOffers, myDemands, maxKm: p2p.MAX_KM,
  } });
};

// @route POST /api/energy/contracts { offerId, kwhPerDay, days }  (buyer proposes)
exports.propose = async (req, res) => {
  const o = await EnergyOffer.findOne({ _id: req.body?.offerId, status: "active" }).lean();
  if (!o) return res.status(404).json({ success: false, message: "Offer not available" });
  if (String(o.sellerId) === String(req.user._id)) return res.status(400).json({ success: false, message: "You cannot buy your own energy" });
  const farm = await Farm.findOne({ userId: req.user._id }).lean();
  const d = km(farm && loc(farm), o.location);
  if (d == null || d > p2p.MAX_KM) return res.status(400).json({ success: false, message: `P2P trades are limited to ${p2p.MAX_KM} km (same feeder)` });
  const committed = (await EnergyContract.find({ offerId: o._id, status: { $in: ["proposed", "active"] } }).lean()).reduce((s, c) => s + c.kwhPerDay, 0);
  const kwh = Number(req.body?.kwhPerDay);
  if (!(kwh > 0 && kwh <= o.kwhPerDay - committed)) return res.status(400).json({ success: false, message: `Only ${Math.max(0, o.kwhPerDay - committed)} kWh/day left in this offer` });
  const days = Math.max(1, Math.min(365, Number(req.body?.days) || 30));
  const start = new Date(Date.now() + 86400e3);
  const c = await EnergyContract.create({ offerId: o._id, sellerId: o.sellerId, buyerId: req.user._id, buyerType: req.body?.buyerType, kwhPerDay: kwh, pricePerKwh: o.pricePerKwh, startDate: day(start), endDate: day(start.getTime() + (days - 1) * 86400e3), distanceKm: d });
  await notify.send(o.sellerId, { type: "trade", level: "high", title: "Someone wants to buy your solar power", body: `${req.user.organization || req.user.name}: ${kwh} kWh/day at ₹${o.pricePerKwh}/kWh for ${days} days (${d} km).`, data: { url: "/energy" }, dedupeKey: `p2p|${c._id}` }).catch(() => {});
  res.status(201).json({ success: true, data: c });
};

// @route PUT /api/energy/contracts/:id { status }
exports.updateContract = async (req, res) => {
  const c = await EnergyContract.findById(req.params.id);
  if (!c) return res.status(404).json({ success: false, message: "Contract not found" });
  const isSeller = String(c.sellerId) === String(req.user._id), isBuyer = String(c.buyerId) === String(req.user._id);
  const next = String(req.body?.status || "");
  const ok = (isSeller && c.status === "proposed" && ["active", "rejected"].includes(next)) || ((isSeller || isBuyer) && ["proposed", "active"].includes(c.status) && next === "cancelled");
  if (!ok) return res.status(403).json({ success: false, message: "Not allowed" });
  c.status = next;
  await c.save();
  const other = isSeller ? c.buyerId : c.sellerId;
  await notify.send(other, { type: "trade", level: "medium", title: `Solar contract ${next}`, body: `${c.kwhPerDay} kWh/day at ₹${c.pricePerKwh}/kWh · ${c.startDate} → ${c.endDate}`, data: { url: "/energy" }, dedupeKey: `p2p|${c._id}|${next}` }).catch(() => {});
  res.json({ success: true, data: c });
};

// @route GET /api/energy/contracts  (with settlements; settles completed days first)
exports.contracts = async (req, res) => {
  await p2p.settleAll({ userId: req.user._id }).catch((e) => console.error("[p2p] settle:", e.message));
  const [contracts, settlements] = await Promise.all([
    EnergyContract.find({ $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }] }).sort({ createdAt: -1 }).populate("sellerId buyerId", "name organization").lean(),
    EnergySettlement.find({ $or: [{ sellerId: req.user._id }, { buyerId: req.user._id }] }).sort({ day: -1 }).limit(200).lean(),
  ]);
  const earned = settlements.filter((s) => String(s.sellerId) === String(req.user._id)).reduce((t, s) => t + (s.splits?.find((x) => String(x.userId) === String(req.user._id))?.amountInr ?? s.amountInr), 0);
  const spent = settlements.filter((s) => String(s.buyerId) === String(req.user._id)).reduce((t, s) => t + s.amountInr, 0);
  const kwhBought = settlements.filter((s) => String(s.buyerId) === String(req.user._id)).reduce((t, s) => t + s.kwh, 0);
  res.json({ success: true, data: { contracts, settlements, totals: { earnedInr: Math.round(earned), spentInr: Math.round(spent), kwhBought: Math.round(kwhBought * 10) / 10 } } });
};

// @route PUT /api/energy/settlements/:id/pay { upiRef }  (buyer)
exports.pay = async (req, res) => {
  const s = await EnergySettlement.findOne({ _id: req.params.id, buyerId: req.user._id, status: "due" });
  if (!s) return res.status(404).json({ success: false, message: "Bill not found" });
  const ref = String(req.body?.upiRef || "").trim().slice(0, 40);
  if (!ref) return res.status(400).json({ success: false, message: "Enter the UPI reference" });
  s.status = "paid"; s.upiRef = ref; s.paidAt = new Date();
  await s.save();
  for (const x of s.splits.filter((y) => y.userId)) await notify.send(x.userId, { type: "trade", level: "medium", title: "Solar power payment received", body: `₹${x.amountInr} for ${s.kwh} kWh on ${s.day} · UPI ${ref}`, data: { url: "/energy" }, dedupeKey: `p2ppaid|${s._id}|${x.userId}` }).catch(() => {});
  res.json({ success: true, data: s });
};
