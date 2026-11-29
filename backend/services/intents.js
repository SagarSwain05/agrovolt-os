'use strict';
// ═══════════════════════════════════════════════════════════════════════════
// AgroVolt OS — Voice co-pilot intent router (Hindi / Malwi / Hinglish /
// English / Odia). Detects tool intents in a spoken or typed question and runs
// the matching engine, so Sahayak answers with real numbers ("2 acre pe solar
// kitna kharcha aur subsidy?" → feasibility engine). The same rules are
// mirrored in the browser for the offline voice mode (frontend/lib/offlineVoice.ts).
// ═══════════════════════════════════════════════════════════════════════════

const DEV_DIGITS = { '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9 };
const ODIA_DIGITS = { '୦': 0, '୧': 1, '୨': 2, '୩': 3, '୪': 4, '୫': 5, '୬': 6, '୭': 7, '୮': 8, '୯': 9 };
const WORD_NUM = {
    // Hindi / Malwi
    'आधा': 0.5, 'डेढ़': 1.5, 'डेढ': 1.5, 'ढाई': 2.5, 'साढ़े तीन': 3.5, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20,
    // Hinglish / English
    'aadha': 0.5, 'dedh': 1.5, 'dhai': 2.5, 'ek': 1, 'do': 2, 'teen': 3, 'char': 4, 'paanch': 5, 'panch': 5, 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'ten': 10, 'half': 0.5,
    // Odia
    'ଏକ': 1, 'ଦୁଇ': 2, 'ତିନି': 3, 'ଚାରି': 4, 'ପାଞ୍ଚ': 5,
};

function normDigits(s) {
    return String(s || '').replace(/[०-९]/g, (d) => DEV_DIGITS[d]).replace(/[୦-୯]/g, (d) => ODIA_DIGITS[d]);
}

/** Number that precedes a unit word (acre/bigha/HP/quintal). */
function numberBefore(text, unitRe) {
    const s = normDigits(text).toLowerCase();
    const m = s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${unitRe.source})`, 'i'));
    if (m) return Number(m[1]);
    for (const [w, v] of Object.entries(WORD_NUM).sort((a, b) => b[0].length - a[0].length)) {
        if (new RegExp(`(^|\\s)${w}\\s*(?:${unitRe.source})`, 'i').test(s)) return v;
    }
    return null;
}

const UNIT_ACRE = /acre|acres|एकड़|एकड|ekad|ekar|ଏକର/;
const UNIT_BIGHA = /bigha|बीघा|बीघे/;
const UNIT_HP = /hp|एचपी|हॉर्स|horse/;
const UNIT_QTL = /quintal|क्विंटल|qtl|कुंटल| କ୍ୱିଣ୍ଟାଲ/;

const RE = {
    solar: /solar|सोलर|सौर|soura|ସୋଲାର|ସୌର|panel|पैनल|पंप|pump|kusum|कुसुम/i,
    cost: /kharch|खर्च|खरचो|kharcho|लागत|lagat|kitna|kitro|कितना|कितरो|कितनो|subsidy|सब्सिडी|अनुदान|anudan|paisa|पैसा|cost|price|lagane|लगाने|लगवाने|ଖର୍ଚ୍ଚ|ସବସିଡି|କେତେ|yojana|योजना/i,
    mandi: /bhav|भाव|rate|रेट|mandi|मंडी|दाम|daam|price|ମଣ୍ଡି|ଦର/i,
    sell: /bech|बेच|बेचूं|बेचें|sell|hold|रोक|ruk|ବିକ/i,
    tech: /technician|तकनीशियन|मिस्त्री|mistri|mechanic|मैकेनिक|repair|रिपेयर|ठीक|kharab|खराब|ମିସ୍ତ୍ରୀ|ମରାମତି/i,
    clean: /saaf|साफ|सफाई|clean|dhool|धूल|dust|ଧୂଳି|ସଫା/i,
    pump: /pump|पंप|sinchai|सिंचाई|paani|पानी|irrigat|ପମ୍ପ|ଜଳସେଚନ/i,
    today: /aaj|आज|today|abhi|अभी|ଆଜି/i,
    wallet: /carbon|कार्बन|credit|क्रेडिट|wallet|वॉलेट|ଅଙ୍ଗାରକ|କାର୍ବନ/i,
    weather: /mausam|मौसम|barish|बारिश|baarish|weather|rain|बरसात|ପାଣିପାଗ|ବର୍ଷା/i,
    grade: /grade|ग्रेड|quality|क्वालिटी|गुणवत्ता|प्रमाणपत्र|certificate/i,
};

const CROPS = {
    Wheat: /wheat|गेहूं|गेहूँ|gehu|gahu|ଗହମ/i, Soybean: /soy|सोयाबीन|सोया|ସୋୟାବିନ/i, Garlic: /garlic|लहसुन|lahsun|ରସୁଣ/i,
    Onion: /onion|प्याज|pyaj|kanda|कांदा|ପିଆଜ/i, Chickpea: /chana|चना|gram|chickpea|ବୁଟ/i, Tomato: /tomato|टमाटर|ଟମାଟୋ/i,
    Turmeric: /turmeric|हल्दी|haldi|ହଳଦୀ/i, Rice: /rice|paddy|धान|चावल|ଧାନ/i, Maize: /maize|मक्का|makka|ମକା/i, Ginger: /ginger|अदरक|ଅଦା/i,
};

function cropIn(text) {
    for (const [name, re] of Object.entries(CROPS)) if (re.test(text)) return name;
    return null;
}

/** @returns {{ intent: string|null, slots: object }} */
function detect(text) {
    const t = String(text || '');
    if (!t.trim()) return { intent: null, slots: {} };
    const acres = numberBefore(t, UNIT_ACRE);
    const bigha = numberBefore(t, UNIT_BIGHA);
    const hp = numberBefore(t, UNIT_HP);
    const qtl = numberBefore(t, UNIT_QTL);
    const crop = cropIn(t);
    if (RE.solar.test(t) && (RE.cost.test(t) || acres || bigha)) {
        // Bigha differs by district, so it is reported back rather than converted
        return { intent: 'solar_cost', slots: { acres, bigha, hp } };
    }
    if ((RE.tech.test(t) || (RE.clean.test(t) && /panel|पैनल|ପ୍ୟାନେଲ/i.test(t)))) return { intent: 'book_technician', slots: { skill: RE.clean.test(t) ? 'panel_cleaning' : RE.pump.test(t) ? 'pump_repair' : 'solar_repair' } };
    if (RE.grade.test(t) && crop) return { intent: 'grade', slots: { crop } };
    if (RE.mandi.test(t) || (RE.sell.test(t) && crop)) return { intent: RE.sell.test(t) ? 'hold_sell' : 'mandi_price', slots: { crop, qtl } };
    if (RE.pump.test(t) && (RE.today.test(t) || /kitni der|कितनी देर|कब|kab/i.test(t))) return { intent: 'pump_today', slots: {} };
    if (RE.wallet.test(t)) return { intent: 'wallet', slots: {} };
    if (RE.weather.test(t)) return { intent: 'weather', slots: {} };
    return { intent: null, slots: { crop } };
}

const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-IN'));

/**
 * Run the tool for an intent. Returns { facts (for the LLM), reply (rules fallback), actions (UI buttons) }.
 */
async function run(intent, slots, { user, farm, lang }) {
    if (intent === 'solar_cost') {
        const feasibility = require('./feasibility');
        const r = await feasibility.assessFarm(farm, user, { ...(slots.acres ? { areaAcres: slots.acres } : {}), ...(slots.hp ? { pump: { ...(farm.pump || {}), source: farm.pump?.source || 'diesel', hp: slots.hp } } : {}), lang });
        const rec = r.options.find((o) => o.id === r.recommended) || r.options[0];
        const facts = {
            tool: 'solar_feasibility', areaAcres: r.input.areaAcres, recommended: rec?.title,
            options: r.options.map((o) => ({ title: o.title, size: o.sizing, costInr: o.capexInr, subsidyPct: o.subsidyPct, subsidyInr: o.subsidyInr, farmerPaysInr: o.farmerShareInr, yearlyBenefitInr: o.annual.savingsInr ?? o.annual.saleInr, paybackYears: o.paybackYears, eligible: o.eligible, note: o.reasons?.[0] })),
            bestCropsUnderPanels: r.crops.bySeason[r.crops.season]?.slice(0, 2).map((c) => c.name),
        };
        const L = {
            en: `For ${r.input.areaAcres} acres the best option is ${rec.title}: total cost ₹${fmt(rec.capexInr)}, subsidy ${rec.subsidyPct}% (₹${fmt(rec.subsidyInr)}), you pay ₹${fmt(rec.farmerShareInr)}. You save about ₹${fmt(rec.annual.savingsInr ?? rec.annual.saleInr)} a year, so it pays back in about ${rec.paybackYears ?? '—'} years. Tap "Make my DPR" for the full report.`,
            hi: `${r.input.areaAcres} एकड़ के लिए सबसे अच्छा विकल्प ${rec.title} है: कुल लागत ₹${fmt(rec.capexInr)}, सब्सिडी ${rec.subsidyPct}% (₹${fmt(rec.subsidyInr)}), आपका हिस्सा ₹${fmt(rec.farmerShareInr)}। हर साल लगभग ₹${fmt(rec.annual.savingsInr ?? rec.annual.saleInr)} की बचत, यानी लगभग ${rec.paybackYears ?? '—'} साल में पैसा वापस। पूरी रिपोर्ट के लिए "मेरी DPR बनाएं" दबाएं।`,
            or: `${r.input.areaAcres} ଏକର ପାଇଁ ସବୁଠାରୁ ଭଲ ବିକଳ୍ପ ${rec.title}: ମୋଟ ଖର୍ଚ୍ଚ ₹${fmt(rec.capexInr)}, ସବସିଡି ${rec.subsidyPct}% (₹${fmt(rec.subsidyInr)}), ଆପଣ ଦେବେ ₹${fmt(rec.farmerShareInr)}। ବର୍ଷକୁ ପ୍ରାୟ ₹${fmt(rec.annual.savingsInr ?? rec.annual.saleInr)} ସଞ୍ଚୟ, ପ୍ରାୟ ${rec.paybackYears ?? '—'} ବର୍ଷରେ ଟଙ୍କା ଫେରିବ।`,
        };
        return { facts, reply: L[lang] || L.en, actions: [{ type: 'link', href: `/feasibility?acres=${r.input.areaAcres}`, label: { en: 'Make my DPR', hi: 'मेरी DPR बनाएं', or: 'ମୋ DPR ତିଆରି କରନ୍ତୁ' }[lang] || 'Make my DPR' }] };
    }
    if (intent === 'book_technician') {
        const label = { en: 'Book a verified technician', hi: 'सत्यापित तकनीशियन बुलाएं', or: 'ଯାଞ୍ଚିତ ଟେକ୍ନିସିଆନ ଡାକନ୍ତୁ' }[lang];
        const reply = { en: 'I can send your request to the nearest verified technician. Tap the button to confirm the job.', hi: 'मैं आपका अनुरोध सबसे नज़दीकी सत्यापित तकनीशियन को भेज सकता हूँ। काम पक्का करने के लिए बटन दबाएं।', or: 'ମୁଁ ନିକଟତମ ଯାଞ୍ଚିତ ଟେକ୍ନିସିଆନଙ୍କୁ ଅନୁରୋଧ ପଠାଇପାରିବି। ବଟନ ଦବାନ୍ତୁ।' }[lang];
        return { facts: { tool: 'technician_booking', skill: slots.skill }, reply, actions: [{ type: 'link', href: `/kaushal/book?skill=${slots.skill}&source=sahayak`, label }] };
    }
    if (intent === 'pump_today') {
        const feed = await require('./dailyFeed').build(user, lang);
        return { facts: { tool: 'pump_schedule', pump: feed?.pump }, reply: feed?.pump?.text || null, actions: [] };
    }
    if (intent === 'grade') {
        return { facts: { tool: 'grain_grading', crop: slots.crop }, reply: null, actions: [{ type: 'link', href: `/lens?mode=grain&crop=${slots.crop}`, label: { en: 'Grade with camera', hi: 'कैमरे से ग्रेड करें', or: 'କ୍ୟାମେରାରେ ଗ୍ରେଡ୍' }[lang] }] };
    }
    if (intent === 'hold_sell' || intent === 'mandi_price') {
        const crop = slots.crop || (farm.crops || [])[0]?.cropName || 'Wheat';
        const label = { en: 'Open MandiLens', hi: 'मंडीलेंस खोलें', or: 'ମଣ୍ଡିଲେନ୍ସ ଖୋଲନ୍ତୁ' }[lang];
        const actions = [{ type: 'link', href: `/mandi?crop=${crop}&tab=${intent === 'hold_sell' ? 'hold' : 'prices'}`, label }];
        const mandi = require('./mandiLens');
        if (intent === 'mandi_price') {
            const p = await mandi.prices(crop, farm);
            const top = p.rows.slice(0, 3).map((r) => ({ mandi: r.mandi, price: r.price, netAfterTransport: r.netInrPerQtl, km: r.distanceKm, source: r.source }));
            const b = top[0];
            const reply = b ? { en: `${crop} today: best net price at ${b.mandi}, ₹${fmt(b.price)} per quintal (₹${fmt(b.netAfterTransport)} after transport).`, hi: `आज ${crop}: सबसे अच्छा शुद्ध भाव ${b.mandi} में, ₹${fmt(b.price)} प्रति क्विंटल (ढुलाई के बाद ₹${fmt(b.netAfterTransport)})।`, or: `ଆଜି ${crop}: ସର୍ବୋତ୍ତମ ଦର ${b.mandi}ରେ, ₹${fmt(b.price)} ପ୍ରତି କ୍ୱିଣ୍ଟାଲ।` }[lang] : null;
            return { facts: { tool: 'mandi_prices', crop, mandis: top }, reply, actions };
        }
        const qty = slots.qtl || 10;
        const h = await mandi.holdSell({ crop, quantityQtl: qty, farm });
        if (h.decision === 'no_price') return { facts: { tool: 'hold_sell', crop, result: 'no price available' }, reply: null, actions };
        const facts = { tool: 'hold_sell', crop, quantityQtl: qty, decision: h.decision, sellNow: h.sellNow, hold: h.hold, reasons: h.reasons.map((r) => r.code) };
        const reply = h.decision === 'hold' && h.hold
            ? { en: `Hold your ${qty} quintal ${crop} for about ${h.hold.days} days${h.hold.storage === 'home' ? '' : ` at ${h.hold.storageName}`}: you can earn about ₹${fmt(h.hold.gainTotalInr)} more than selling today.`, hi: `अपना ${qty} क्विंटल ${crop} लगभग ${h.hold.days} दिन${h.hold.storage === 'home' ? '' : ` ${h.hold.storageName} में`} रोकें: आज बेचने से लगभग ₹${fmt(h.hold.gainTotalInr)} ज़्यादा मिल सकते हैं।`, or: `ଆପଣଙ୍କ ${qty} କ୍ୱିଣ୍ଟାଲ ${crop} ପ୍ରାୟ ${h.hold.days} ଦିନ ରଖନ୍ତୁ: ପ୍ରାୟ ₹${fmt(h.hold.gainTotalInr)} ଅଧିକ ମିଳିପାରେ।` }[lang]
            : { en: `Sell today at ${h.sellNow.mandi}: about ₹${fmt(h.sellNow.price)} per quintal, ₹${fmt(h.sellNow.totalInr)} for ${qty} quintal after transport.`, hi: `आज ${h.sellNow.mandi} में बेचें: लगभग ₹${fmt(h.sellNow.price)} प्रति क्विंटल, ${qty} क्विंटल का ढुलाई के बाद ₹${fmt(h.sellNow.totalInr)}।`, or: `ଆଜି ${h.sellNow.mandi}ରେ ବିକନ୍ତୁ: ପ୍ରାୟ ₹${fmt(h.sellNow.price)} ପ୍ରତି କ୍ୱିଣ୍ଟାଲ।` }[lang];
        return { facts, reply, actions };
    }
    return null;
}

module.exports = { detect, run, numberBefore, normDigits, UNIT_ACRE };
