/* eslint-disable no-console */
// Remove test accounts (…@agrovolt.test) with all their data and (re)create the demo accounts.
// Usage:  node scripts/seedDemo.js            → dry run (lists what would change)
//         node scripts/seedDemo.js --apply    → apply
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const APPLY = process.argv.includes("--apply");
const TEST = /@agrovolt\.test$/i;
const PASSWORD = process.env.DEMO_PASSWORD || "Demo@2026";
const DAY = 86400e3;

const DEMO = [
  { email: "farmer@agrovolt.demo", name: "Sabita Nayak", language: "or", role: "farmer", phone: "9437000001",
    farm: { farmName: "Sabita's Agrivoltaic Farm", farmSize: 2, soilType: "laterite", location: { latitude: 20.1814, longitude: 85.6188, district: "Khordha", state: "Odisha" },
      solarInstalled: true, solarCapacityKW: 5, panelCount: 12, panelTilt: 30, shadeCoverage: 40, cropUnderPanels: "tomato", tariffPerKwh: 6, annualRainfall: 1450, solarSince: new Date(Date.now() - 75 * DAY) },
    crops: [{ cropName: "Tomato", season: "kharif", sow: 45, days: 110 }, { cropName: "Turmeric", season: "kharif", sow: 120, days: 240 }] },
  { email: "kisan@agrovolt.demo", name: "Ramesh Kumar", language: "hi", role: "farmer", phone: "9437000002",
    farm: { farmName: "Ramesh Kumar Farm", farmSize: 3, soilType: "alluvial", location: { latitude: 20.4625, longitude: 85.8830, district: "Cuttack", state: "Odisha" },
      solarInstalled: true, solarCapacityKW: 3, panelCount: 8, panelTilt: 22, shadeCoverage: 30, cropUnderPanels: "rice", tariffPerKwh: 5.5, annualRainfall: 1500, solarSince: new Date(Date.now() - 40 * DAY) },
    crops: [{ cropName: "Rice", season: "kharif", sow: 70, days: 120 }] },
  // ── AgroVolt OS · Pack 1: Malwa & Central India (Dewas / Indore) ──
  { email: "malwa@agrovolt.demo", name: "Ramesh Patidar", language: "hi", role: "farmer", phone: "9425000001", agristackId: "MP2300123456",
    farm: { farmName: "Patidar Agrivoltaic Farm", farmSize: 3, soilType: "black", location: { latitude: 22.9676, longitude: 76.0534, district: "Dewas", state: "Madhya Pradesh", village: "Bhonrasa", tehsil: "Dewas" },
      solarInstalled: true, solarCapacityKW: 5, panelCount: 12, panelTilt: 18, shadeCoverage: 35, cropUnderPanels: "garlic", tariffPerKwh: 3.07, annualRainfall: 950, solarSince: new Date(Date.now() - 60 * DAY),
      pump: { source: "solar", hp: 5, headM: 35, solarKw: 5 } },
    crops: [{ cropName: "Wheat", season: "rabi", sow: 80, days: 120 }, { cropName: "Garlic", season: "rabi", sow: 40, days: 150 }] },
  { email: "tenant@agrovolt.demo", name: "Kamla Bai", language: "hi", role: "farmer", phone: "9425000002",
    farm: { farmName: "Kamla Bai (leased plot)", farmSize: 2, soilType: "black", location: { latitude: 22.955, longitude: 76.04, district: "Dewas", state: "Madhya Pradesh" } },
    crops: [{ cropName: "Soybean", season: "kharif", sow: 30, days: 100 }] },
  { email: "fpo@agrovolt.demo", name: "Suresh Chouhan", language: "hi", role: "fpo", organization: "Malwa Kisan FPO (demo)", partnerCode: "FPO-DEMO01", phone: "9425000003",
    farm: { farmName: "Malwa Kisan FPO office", farmSize: 1, kind: "site", location: { latitude: 22.97, longitude: 76.06, district: "Dewas", state: "Madhya Pradesh" } } },
  { email: "msme@agrovolt.demo", name: "Imran Sheikh", language: "hi", role: "msme", organization: "Dewas Namkeen Udyog (demo)", phone: "9425000004",
    farm: { farmName: "Dewas Namkeen Udyog", farmSize: 1, kind: "site", location: { latitude: 22.985, longitude: 76.07, district: "Dewas", state: "Madhya Pradesh" } } },
  { email: "tech@agrovolt.demo", name: "Pooja Verma", language: "hi", role: "technician", phone: "9425000005",
    farm: { farmName: "Pooja Verma", farmSize: 1, kind: "site", location: { latitude: 22.96, longitude: 76.05, district: "Dewas", state: "Madhya Pradesh" } } },
  { email: "insurer@agrovolt.demo", name: "Anita Joshi", language: "en", role: "insurer", organization: "Gramin Suraksha Micro-Insurance (demo)", partnerCode: "INS-DEMO01", phone: "9425000006",
    farm: { farmName: "Gramin Suraksha office", farmSize: 1, kind: "site", location: { latitude: 22.7196, longitude: 75.8577, district: "Indore", state: "Madhya Pradesh" } } },
  { email: "epc@agrovolt.demo", name: "Ravi Das", language: "en", role: "epc", organization: "Kalinga Solar EPC (demo)", partnerCode: "EPC-DEMO01", phone: "9437000003",
    farm: { farmName: "Kalinga Solar office", farmSize: 1, location: { latitude: 20.2961, longitude: 85.8245, district: "Khordha", state: "Odisha" } } },
];

(async () => {
  await mongoose.connect(process.env.MONGO_URI, process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {});
  const M = (n) => require(`../models/${n}`);
  const User = M("User"), Farm = M("Farm");
  const byFarm = ["SolarData", "CarbonTransaction", "DiseaseScan", "Crop", "Telemetry", "Device", "TiltLog", "Certificate"].map(M);
  const byUser = [[M("Notification"), "userId"], [M("PriceReport"), "userId"], [M("PartnerKey"), "ownerId"],
    // AgroVolt OS collections
    [M("DocRecord"), "userId"], [M("LandRecord"), "userId"], [M("Dpr"), "userId"], [M("LensScan"), "userId"], [M("GradeReport"), "userId"],
    [M("StorageFacility"), "operatorId"], [M("StorageBooking"), "userId"], [M("SaleLot"), "userId"], [M("TechnicianProfile"), "userId"], [M("SkillAttempt"), "userId"],
    [M("Job"), "requesterId"], [M("Job"), "technicianId"], [M("HiringPost"), "ownerId"], [M("TenancyAgreement"), "cultivatorId"], [M("TenancyAgreement"), "landownerId"],
    [M("CarbonBatch"), "aggregatorId"], [M("CarbonPayout"), "userId"], [M("ProductBatch"), "ownerId"], [M("EnergyOffer"), "sellerId"], [M("EnergyDemand"), "buyerId"],
    [M("EnergyContract"), "sellerId"], [M("EnergyContract"), "buyerId"], [M("EnergySettlement"), "sellerId"], [M("EnergySettlement"), "buyerId"], [M("ClimateTrigger"), "userId"],
    [M("MsmeUnit"), "userId"], [M("QcBatch"), "userId"], [M("Invoice"), "userId"], [M("ClaimPacket"), "userId"], [M("Verifiable"), "userId"]];

  const all = await User.find({}).select("email name role createdAt").lean();
  const victims = all.filter((u) => TEST.test(u.email) || /^probe\d+@/i.test(u.email) || /@agrovolt\.demo$/i.test(u.email));
  const keep = all.filter((u) => !victims.includes(u));
  console.log(`${APPLY ? "APPLY" : "DRY RUN"} on ${mongoose.connection.name}`);
  console.log(`Users total ${all.length}; removing ${victims.length} test/demo accounts; keeping ${keep.length}:`);
  keep.forEach((u) => console.log(`  keep  ${u.email}  (${u.name}, ${u.role})`));

  if (!APPLY) { await mongoose.disconnect(); return; }

  const ids = victims.map((u) => u._id);
  const farms = await Farm.find({ userId: { $in: ids } }).select("_id").lean();
  const farmIds = farms.map((f) => f._id);
  for (const Model of byFarm) { const r = await Model.deleteMany({ farmId: { $in: farmIds } }); if (r.deletedCount) console.log(`  deleted ${r.deletedCount} ${Model.modelName}`); }
  for (const [Model, f] of byUser) { const r = await Model.deleteMany({ [f]: { $in: ids } }); if (r.deletedCount) console.log(`  deleted ${r.deletedCount} ${Model.modelName}`); }
  await Farm.updateMany({ epcPartnerId: { $in: ids } }, { $unset: { epcPartnerId: 1 } });
  console.log(`  deleted ${(await Farm.deleteMany({ _id: { $in: farmIds } })).deletedCount} Farm`);
  console.log(`  deleted ${(await User.deleteMany({ _id: { $in: ids } })).deletedCount} User`);

  // Create demo accounts
  const hash = await bcrypt.hash(PASSWORD, 10);
  const Crop = M("Crop");
  const made = {};
  for (const d of DEMO) {
    const user = await User.create({ name: d.name, email: d.email, password: hash, phone: d.phone, role: d.role, language: d.language, emailVerified: true,
      ...(d.agristackId ? { agristackId: d.agristackId, agristackVerified: "self_declared" } : {}),
      ...(d.organization ? { organization: d.organization, ...(d.partnerCode ? { partnerCode: d.partnerCode } : {}) } : {}) });
    const farm = await Farm.create({ userId: user._id, ...d.farm });
    user.farmId = farm._id; await user.save();
    for (const c of d.crops || []) {
      await Crop.create({ farmId: farm._id, cropName: c.cropName, season: c.season, sowingDate: new Date(Date.now() - c.sow * DAY), expectedHarvestDate: new Date(Date.now() + (c.days - c.sow) * DAY), status: "growing" });
    }
    made[d.email] = { user, farm };
    console.log(`  created ${d.email} (${d.role})`);
  }
  const epc = made["epc@agrovolt.demo"].user;
  await Farm.updateMany({ _id: { $in: [made["farmer@agrovolt.demo"].farm._id, made["kisan@agrovolt.demo"].farm._id] } }, { epcPartnerId: epc._id });

  // ── AgroVolt OS demo story (Malwa) ──
  const malwa = made["malwa@agrovolt.demo"], tenant = made["tenant@agrovolt.demo"], fpo = made["fpo@agrovolt.demo"], msme = made["msme@agrovolt.demo"], tech = made["tech@agrovolt.demo"];
  await Farm.updateMany({ _id: { $in: [malwa.farm._id, tenant.farm._id] } }, { epcPartnerId: fpo.user._id });
  const land = await M("LandRecord").create({ userId: malwa.user._id, farmId: malwa.farm._id, ownerNames: ["रमेश पाटीदार"], khasraNumbers: ["214/2"], khataNumber: "118", areaHectare: 1.2141, areaAcres: 3, village: "Bhonrasa", tehsil: "Dewas", district: "Dewas", state: "Madhya Pradesh", landType: "irrigated", plot: { latitude: 22.9676, longitude: 76.0534, source: "gps" } });
  await Farm.updateOne({ _id: malwa.farm._id }, { landRecordIds: [land._id] });
  // Tenancy: Kamla Bai cultivates 2 acres of Ramesh Patidar's land, 70/30, consent witnessed at the CSC
  const verify = require("../services/verify");
  const T = M("TenancyAgreement");
  const ag = await T.create({ cultivatorId: tenant.user._id, landownerId: malwa.user._id, landowner: { name: malwa.user.name, email: malwa.user.email, phone: malwa.user.phone }, farmId: tenant.farm._id,
    khasraNumbers: ["214/3"], village: "Bhonrasa", district: "Dewas", state: "Madhya Pradesh", areaAcres: 2, splits: { carbon: { cultivator: 70, landowner: 30 }, solar: { cultivator: 70, landowner: 30 }, mandi: { cultivator: 80, landowner: 20 } },
    startDate: new Date(Date.now() - 90 * DAY), status: "pending_landowner",
    consents: [{ party: "cultivator", method: "otp_email", verifiedAt: new Date(Date.now() - 90 * DAY), voiceHash: "demo-cultivator-voice" }, { party: "landowner", method: "csc_witness", verifiedAt: new Date(Date.now() - 90 * DAY), voiceHash: "demo-landowner-voice", witnessId: fpo.user._id }] });
  await require("../services/tenancy").issueIfComplete(ag, tenant.user.name);
  await ag.save();
  // FPO solar cold room + MSME unit profile + P2P demand within 5 km of the Malwa farm
  await M("StorageFacility").create({ operatorId: fpo.user._id, name: "Malwa Kisan FPO solar cold room (demo)", type: "solar_cold_room", district: "Dewas", state: "Madhya Pradesh", location: { latitude: 22.97, longitude: 76.06 }, capacityT: 20, availableT: 14, ratePerQtlPerMonth: 40, commodities: ["Garlic", "Onion", "Tomato"], solarPowered: true });
  await M("MsmeUnit").create({ userId: msme.user._id, name: "Dewas Namkeen Udyog (demo)", udyamNumber: "UDYAM-MP-14-0045678", enterpriseType: "micro", sector: "namkeen_food", district: "Dewas", state: "Madhya Pradesh", gstin: "23ABCDE1234F1Z5", sanctionedLoadKw: 40, monthlyKwh: 4200, tariffPerKwh: 8, employees: 14 });
  // Confirmed documents so UdyogSetu shows real subsidy matches (hashes are placeholders for demo files)
  for (const [type, fields] of [
    ["udyam", { udyamNumber: "UDYAM-MP-14-0045678", enterpriseName: "Dewas Namkeen Udyog (demo)", enterpriseType: "micro", majorActivity: "manufacturing", nicCodes: ["10792 Manufacture of namkeen and snacks"], district: "Dewas", state: "Madhya Pradesh", incorporationDate: "2019-06-12" }],
    ["electricity_bill", { discom: "MP Paschim Kshetra VVCL", consumerNumber: "N4421987", tariffCategory: "LV-4 industrial", sanctionedLoadKw: 40, billMonth: "2026-10", unitsKwh: 4200, amountInr: 33600, effectiveInrPerKwh: 8 }],
    ["invoice", { sellerName: "Indore Envirotech (demo)", sellerGstin: "23AAACI1234E1Z2", invoiceNumber: "ETP-0912", invoiceDate: "2026-09-12", category: "pollution_control", taxableValueInr: 600000, gstInr: 108000, totalInr: 708000 }],
    ["gst", { gstin: "23ABCDE1234F1Z5", legalName: "Dewas Namkeen Udyog", state: "Madhya Pradesh", address: "Industrial Area, Dewas" }],
  ]) await M("DocRecord").create({ userId: msme.user._id, type, fileHash: require("crypto").createHash("sha256").update(`demo-${type}`).digest("hex"), engine: "manual", fields, status: "confirmed", confirmedAt: new Date() });
  await M("MsmeUnit").updateOne({ userId: msme.user._id }, { efciInr: 4500000, termLoanInr: 2500000, ownerCategory: "general", autoFilledFrom: ["udyam", "electricity_bill", "gst"] });
  await M("EnergyDemand").create({ buyerId: msme.user._id, buyerType: "msme", kwhPerDay: 8, currentTariffPerKwh: 8, location: { latitude: 22.985, longitude: 76.07, district: "Dewas", state: "Madhya Pradesh" } });
  // Verified technician with a Skill Passport
  const tp = await M("TechnicianProfile").create({ userId: tech.user._id, itiTrade: "Electrician", itiYear: 2023, serviceRadiusKm: 40, available: true, languages: ["hi", "en"],
    verifiedTracks: [{ track: "panel_cleaning", score: 93, passedAt: new Date(Date.now() - 20 * DAY) }, { track: "pump_troubleshooting", score: 84, passedAt: new Date(Date.now() - 6 * DAY) }] });
  await require("../services/kaushal").issuePassport(tech.user, tp);
  await M("HiringPost").create({ ownerId: msme.user._id, organization: "Dewas Namkeen Udyog (demo)", title: "Maintenance electrician (solar + packing line)", skill: "solar_repair", type: "full_time", wageInr: 16000, wagePeriod: "month", location: { latitude: 22.985, longitude: 76.07, district: "Dewas", state: "Madhya Pradesh" } });
  // Crowd mandi prices with arrival levels
  for (const [crop, mandi, price, arrivals] of [["Garlic", "Mandsaur", 7400, "heavy"], ["Garlic", "Neemuch", 7250, "heavy"], ["Wheat", "Dewas", 2610, "normal"], ["Soybean", "Indore (Chhawni Anaj Mandi)", 4750, "light"]]) {
    await M("PriceReport").create({ userId: fpo.user._id, role: "fpo", crop, mandi, district: mandi.split(" ")[0], state: "Madhya Pradesh", price, arrivals });
  }

  // Build energy & carbon ledgers from real weather
  const ledger = require("../services/energyLedger");
  for (const e of ["malwa@agrovolt.demo"]) {
    const f = await Farm.findById(made[e].farm._id);
    console.log(`  ledger ${e}:`, JSON.stringify(await ledger.ensureLedger(f, { force: true }).catch((x) => x.message)));
    await require("../services/dmrv").accrueDiesel(f).catch(() => 0);
    const offer = await require("../services/p2p").suggestedSurplus(f).catch(() => 10);
    await M("EnergyOffer").create({ sellerId: f.userId, farmId: f._id, kwhPerDay: Math.max(5, Math.round(offer)), pricePerKwh: 5.1, location: { latitude: f.location.latitude, longitude: f.location.longitude, district: "Dewas", state: "Madhya Pradesh" } });
  }
  for (const e of ["farmer@agrovolt.demo", "kisan@agrovolt.demo"]) {
    const f = await Farm.findById(made[e].farm._id);
    console.log(`  ledger ${e}:`, JSON.stringify(await ledger.ensureLedger(f, { force: true }).catch((x) => x.message)));
  }
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
