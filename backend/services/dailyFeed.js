'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Daily Feed (the daily habit): one card / one voice brief /
// one push or WhatsApp message with weather, mandi rates for my crops, today's
// pump & irrigation schedule, panel soiling, disease risk and today's tasks.
// ═══════════════════════════════════════════════════════════════════════════
const i18n = require('./i18n');
const packs = require('./packs');
const weather = require('./weatherService');
const feasibility = require('./feasibility');

i18n.add({
    feed_weather: { en: 'Today {tmax}°C, {desc}{rain}.', hi: 'आज {tmax}°C, {desc}{rain}।', or: 'ଆଜି {tmax}°C, {desc}{rain}।' },
    feed_rain_part: { en: ', {mm} mm rain likely', hi: ', {mm} मिमी बारिश संभव', or: ', {mm} ମିମି ବର୍ଷା ସମ୍ଭବ' },
    feed_pump_run: { en: 'Run the {kind} pump {window} for about {min} minutes ({m3} m³ of water).', hi: '{kind} पंप {window} लगभग {min} मिनट चलाएं ({m3} घन मीटर पानी)।', or: '{kind} ପମ୍ପ {window} ପ୍ରାୟ {min} ମିନିଟ୍ ଚଲାନ୍ତୁ ({m3} ଘନ ମିଟର ପାଣି)।' },
    feed_pump_skip: { en: 'No irrigation needed today — {reason}.', hi: 'आज सिंचाई की ज़रूरत नहीं — {reason}।', or: 'ଆଜି ଜଳସେଚନ ଦରକାର ନାହିଁ — {reason}।' },
    feed_reason_rain: { en: 'rain expected', hi: 'बारिश की संभावना है', or: 'ବର୍ଷା ସମ୍ଭାବନା' },
    feed_reason_moist: { en: 'the soil is still moist', hi: 'मिट्टी में अभी नमी है', or: 'ମାଟିରେ ଏବେ ବି ଆର୍ଦ୍ରତା ଅଛି' },
    feed_window_solar: { en: 'between 10 AM and 3 PM (strong sun)', hi: 'सुबह 10 से दोपहर 3 बजे के बीच (तेज़ धूप)', or: 'ସକାଳ 10 ରୁ ଅପରାହ୍ନ 3 ମଧ୍ୟରେ (ପ୍ରଖର ଖରା)' },
    feed_window_cool: { en: 'early morning (6–8 AM)', hi: 'सुबह जल्दी (6–8 बजे)', or: 'ସକାଳୁ (6–8)' },
    feed_kind_solar: { en: 'solar', hi: 'सोलर', or: 'ସୋଲାର' },
    feed_kind_diesel: { en: 'diesel', hi: 'डीज़ल', or: 'ଡିଜେଲ' },
    feed_kind_grid: { en: 'electric', hi: 'बिजली', or: 'ବିଦ୍ୟୁତ' },
    feed_kind_none: { en: 'irrigation', hi: 'सिंचाई', or: 'ଜଳସେଚନ' },
    feed_soiling: { en: 'Panels have collected dust for {n} dry days: about {pct}% output lost (₹{inr}/day). Wash them or book a verified technician.', hi: '{n} सूखे दिनों से पैनलों पर धूल जमी है: लगभग {pct}% बिजली कम (₹{inr}/दिन)। धोएं या सत्यापित तकनीशियन बुलाएं।', or: '{n} ଶୁଖିଲା ଦିନ ହେଲା ପ୍ୟାନେଲରେ ଧୂଳି: ପ୍ରାୟ {pct}% ଉତ୍ପାଦନ କମ୍ (₹{inr}/ଦିନ)। ଧୁଅନ୍ତୁ କିମ୍ବା ଯାଞ୍ଚିତ ଟେକ୍ନିସିଆନ ଡାକନ୍ତୁ।' },
    feed_mandi: { en: '{crop}: ₹{price}/quintal ({signal}).', hi: '{crop}: ₹{price}/क्विंटल ({signal})।', or: '{crop}: ₹{price}/କ୍ୱିଣ୍ଟାଲ ({signal})।' },
    feed_signal_sell: { en: 'good time to sell', hi: 'बेचने का अच्छा समय', or: 'ବିକିବାର ଭଲ ସମୟ' },
    feed_signal_hold: { en: 'prices likely to rise — hold', hi: 'भाव बढ़ सकते हैं — रुकें', or: 'ଦର ବଢ଼ିପାରେ — ଅପେକ୍ଷା କରନ୍ତୁ' },
    feed_signal_watch: { en: 'steady', hi: 'स्थिर', or: 'ସ୍ଥିର' },
    feed_greeting: { en: 'Good morning {name}.', hi: 'नमस्ते {name} जी।', or: 'ନମସ୍କାର {name}।' },
    soiling_title: { en: 'Clean your solar panels', hi: 'सोलर पैनल साफ़ करें', or: 'ସୋଲାର ପ୍ୟାନେଲ ସଫା କରନ୍ତୁ' },
    feed_title: { en: 'Your AgroVolt day', hi: 'आज का AgroVolt', or: 'ଆଜିର AgroVolt' },
});

const SOILING_PCT_PER_DRY_DAY = 0.25;

function pumpPlan({ farm, pack, om, sensors, lang }) {
    const d = om.daily;
    const idx = Math.max(0, d.time.indexOf(om.current.time.slice(0, 10)));
    const et0 = d.et0_fao_evapotranspiration?.[idx] ?? 4;
    const rain = d.precipitation_sum?.[idx] ?? 0;
    const rainChance = d.precipitation_probability_max?.[idx] ?? 0;
    const cropName = (farm.crops || []).find((c) => c.cropName)?.cropName || farm.cropUnderPanels;
    const crop = pack.crops.find((c) => c.name.toLowerCase() === String(cropName || '').toLowerCase());
    const kc = crop?.kc || 1;
    const shadeFactor = farm.solarInstalled ? 1 - feasibility.waterSavingFraction(1 - (farm.shadeCoverage || 35) / 100) * 0.5 : 1;
    const effRain = rain * 0.8 + (rainChance >= 70 ? 3 : 0);
    const netMm = Math.max(0, et0 * kc * shadeFactor - effRain);
    const paw = sensors?.soilAvailableWaterPct;
    const kind = farm.pump?.source || 'none';
    const base = { et0: round(et0, 1), kc, rainMm: round(rain, 1), rainChance, netMm: round(netMm, 1), kind, soilAvailableWaterPct: paw ?? null };
    if (effRain >= et0 * kc) return { ...base, run: false, text: i18n.t(lang, 'feed_pump_skip', { reason: i18n.t(lang, 'feed_reason_rain') }) };
    if (paw != null && paw >= 70) return { ...base, run: false, text: i18n.t(lang, 'feed_pump_skip', { reason: i18n.t(lang, 'feed_reason_moist') }) };
    const acres = farm.farmSize || 1;
    const efficiency = 0.6;
    const m3 = (netMm * acres * 4046.86) / 1000 / efficiency;
    const hp = farm.pump?.hp || 5;
    const flow = feasibility.pumpFlowM3h(hp, farm.pump?.headM || 30);
    const psh = (d.shortwave_radiation_sum?.[idx] ?? 20) / 3.6;
    const solarDerate = kind === 'solar' ? Math.min(1, psh / 5.5) : 1;
    const minutes = Math.round((m3 / Math.max(0.5, flow * solarDerate)) * 60);
    const window = i18n.t(lang, kind === 'solar' ? 'feed_window_solar' : 'feed_window_cool');
    return {
        ...base, run: true, m3: round(m3), minutes, hp, flowM3h: round(flow, 1), peakSunHours: round(psh, 1),
        text: i18n.t(lang, 'feed_pump_run', { kind: i18n.t(lang, `feed_kind_${kind}`), window, min: minutes, m3: round(m3) }),
    };
}

function soiling({ farm, ctx, pack, lang }) {
    const dry = ctx.solar?.dryDays ?? 0;
    const hasPanels = (farm.solarInstalled && farm.solarCapacityKW > 0) || farm.pump?.source === 'solar';
    if (!hasPanels) return null;
    const perDay = pack.soilingPctPerDryDay || SOILING_PCT_PER_DRY_DAY;
    const pct = Math.min(15, dry * perDay);
    const kw = farm.solarCapacityKW || farm.pump?.solarKw || farm.pump?.hp || 0;
    const kwhDay = ctx.solar?.last30?.energyKwh ? ctx.solar.last30.energyKwh / 30 : kw * 4.2;
    const tariff = farm.tariffPerKwh || pack.tariffs.kusumCFeedInPerKwh || 3;
    const inrDay = Math.round(kwhDay * pct / 100 * tariff);
    return { dryDays: dry, lossPct: round(pct, 1), inrPerDay: inrDay, action: pct >= 3, text: pct >= 3 ? i18n.t(lang, 'feed_soiling', { n: dry, pct: round(pct, 1), inr: inrDay }) : null };
}

/**
 * @returns {{ date, title, greeting, weather, pump, soiling, mandi, risks, tasks, brief }}
 */
async function build(user, lang) {
    lang = i18n.normLang(lang || user.language);
    const { buildContext, renderActions } = require('./farmContext');
    const Farm = require('../models/Farm');
    const farm = await Farm.findOne({ userId: user._id }).lean();
    if (!farm) return null;
    const pack = packs.forFarm(farm);
    const [ctx, om] = await Promise.all([buildContext(user), weather.getOpenMeteo(farm.location.latitude, farm.location.longitude, 1).catch(() => null)]);
    const today = ctx.forecast?.[0] || {};
    const weatherCard = {
        tmax: today.tempMax ?? ctx.weather?.temperature, tmin: today.tempMin, rain: today.rain, rainChance: today.rainChance, desc: ctx.weather?.description, icon: ctx.weather?.icon,
        text: i18n.t(lang, 'feed_weather', { tmax: today.tempMax ?? ctx.weather?.temperature ?? '—', desc: i18n.w(lang, ctx.weather?.description || ''), rain: today.rain >= 1 ? i18n.t(lang, 'feed_rain_part', { mm: Math.round(today.rain) }) : '' }),
    };
    const pump = om && farm.kind !== 'site' ? pumpPlan({ farm, pack, om, sensors: ctx.sensors, lang }) : null;
    const soil = soiling({ farm, ctx, pack, lang });
    const m = ctx.market || {};
    const signalKey = m.signal === 'SELL' || m.signal === 'sell' ? 'feed_signal_sell' : /hold|wait/i.test(m.signal || '') ? 'feed_signal_hold' : 'feed_signal_watch';
    const mandi = m.currentPrice ? { crop: m.crop, price: Math.round(m.currentPrice), signal: m.signal, bestMandi: m.bestMandi, source: m.source, asOf: m.asOf, text: i18n.t(lang, 'feed_mandi', { crop: i18n.w(lang, m.crop), price: Math.round(m.currentPrice).toLocaleString('en-IN'), signal: i18n.t(lang, signalKey) }) } : null;
    const actions = renderActions(ctx.actions || [], lang).slice(0, 4);
    const tasks = [
        ...(pump?.run ? [{ id: 'pump', text: pump.text, href: '/dashboard' }] : []),
        ...(soil?.action ? [{ id: 'soiling', text: soil.text, href: '/kaushal/book?skill=panel_cleaning&source=soiling_alert' }] : []),
        ...actions.map((a, i) => ({ id: `act${i}`, text: a.text, level: a.level })),
    ].slice(0, 5);
    const brief = [i18n.t(lang, 'feed_greeting', { name: (user.name || '').split(' ')[0] }), weatherCard.text, pump?.text, mandi?.text, soil?.text, ...(actions.slice(0, 1).map((a) => a.text))].filter(Boolean).join(' ');
    return {
        date: om?.current?.time?.slice(0, 10) || new Date().toISOString().slice(0, 10), lang, pack: pack.id,
        title: i18n.t(lang, 'feed_title'), weather: weatherCard, pump, soiling: soil, mandi,
        risks: (ctx.diseaseRisk?.risks || []).slice(0, 3), tasks, brief,
    };
}

function round(v, d = 0) { return Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null; }

module.exports = { build, pumpPlan, soiling };
