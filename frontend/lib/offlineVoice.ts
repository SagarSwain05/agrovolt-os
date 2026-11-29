// ═══════════════════════════════════════════════
// AgroVolt OS — offline voice co-pilot
// When the phone has no network, Sahayak answers on the device from cached
// data (today's feed, last mandi rate, last feasibility result) using the same
// intent rules as the server (backend/services/intents.js), and queues the
// question to send when the connection returns.
// ═══════════════════════════════════════════════
import type { Lang } from './api';

const DEV: Record<string, string> = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
const WORDS: [RegExp, number][] = [[/ढाई|dhai/i, 2.5], [/डेढ़|डेढ|dedh/i, 1.5], [/आधा|aadha|half/i, 0.5], [/\bएक\b|\bek\b|\bone\b/i, 1], [/\bदो\b|\bdo\b|\btwo\b/i, 2], [/तीन|teen|three/i, 3], [/चार|char|four/i, 4], [/पांच|पाँच|paanch|five/i, 5]];
const RE = {
    solar: /solar|सोलर|सौर|ସୋଲାର|panel|पैनल|पंप|pump|kusum|कुसुम/i,
    cost: /kharch|खर्च|खरचो|kitna|kitro|कितना|कितरो|subsidy|सब्सिडी|अनुदान|लागत|cost|ଖର୍ଚ୍ଚ|କେତେ/i,
    mandi: /bhav|भाव|rate|रेट|mandi|मंडी|दाम|price|ମଣ୍ଡି|ଦର/i,
    pump: /pump|पंप|sinchai|सिंचाई|paani|पानी|irrigat|ପମ୍ପ|ଜଳସେଚନ/i,
    weather: /mausam|मौसम|barish|बारिश|weather|rain|ପାଣିପାଗ|ବର୍ଷା/i,
    today: /aaj|आज|today|ଆଜି|kya karu|क्या करूं|क्या करें/i,
};

export function detectOffline(text: string): { intent: string | null; acres: number | null } {
    const s = text.replace(/[०-९]/g, (d) => DEV[d]);
    const m = s.match(/(\d+(?:\.\d+)?)\s*(acre|एकड़|एकड|ekad|ଏକର)/i);
    let acres = m ? Number(m[1]) : null;
    if (acres == null && /acre|एकड़|एकड|ekad|ଏକର/i.test(s)) for (const [re, v] of WORDS) if (re.test(s)) { acres = v; break; }
    if (RE.solar.test(s) && (RE.cost.test(s) || acres)) return { intent: 'solar_cost', acres };
    if (RE.mandi.test(s)) return { intent: 'mandi', acres };
    if (RE.pump.test(s)) return { intent: 'pump', acres };
    if (RE.weather.test(s)) return { intent: 'weather', acres };
    if (RE.today.test(s)) return { intent: 'today', acres };
    return { intent: null, acres };
}

function read<T>(key: string): T | null {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

const MSG: Record<string, Record<Lang, string>> = {
    prefix: { en: '(Offline — from your last saved data) ', hi: '(ऑफ़लाइन — आपके पिछले सहेजे डेटा से) ', or: '(ଅଫଲାଇନ — ଶେଷ ସେଭ୍ ତଥ୍ୟରୁ) ' },
    queued: { en: 'You are offline. I saved your question and will answer as soon as the network returns.', hi: 'आप ऑफ़लाइन हैं। मैंने आपका सवाल सहेज लिया है, नेटवर्क आते ही जवाब दूँगा।', or: 'ଆପଣ ଅଫଲାଇନ ଅଛନ୍ତି। ପ୍ରଶ୍ନ ସେଭ୍ ହେଲା, ନେଟୱର୍କ ଆସିଲେ ଉତ୍ତର ଦେବି।' },
    solar: {
        en: 'For {acres} acres: {title}. Total ₹{cost}, subsidy {pct}%, you pay ₹{share}, saving about ₹{save} a year.',
        hi: '{acres} एकड़ के लिए: {title}। कुल ₹{cost}, सब्सिडी {pct}%, आपका हिस्सा ₹{share}, हर साल लगभग ₹{save} की बचत।',
        or: '{acres} ଏକର ପାଇଁ: {title}। ମୋଟ ₹{cost}, ସବସିଡି {pct}%, ଆପଣ ଦେବେ ₹{share}, ବର୍ଷକୁ ପ୍ରାୟ ₹{save} ସଞ୍ଚୟ।',
    },
};
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ''));
const inr = (n?: number) => (n == null ? '—' : Math.round(n).toLocaleString('en-IN'));

interface CachedFeed { brief: string; weather: { text: string }; pump: { text: string } | null; mandi: { text: string } | null; tasks: { text: string }[] }
interface CachedFeas { input: { areaAcres: number }; recommended: string; options: { id: string; title: string; capexInr: number; subsidyPct: number; farmerShareInr: number; annual: { savingsInr?: number; saleInr?: number } }[] }

/** Answer from cached data, or null if we have nothing useful (caller then queues). */
export function answerOffline(text: string, lang: Lang): string | null {
    const { intent } = detectOffline(text);
    const feed = read<CachedFeed>(`agrovolt_feed_${lang}`) || read<CachedFeed>('agrovolt_feed_en');
    const pre = MSG.prefix[lang];
    if (intent === 'solar_cost') {
        const f = read<CachedFeas>('agrovolt_feasibility');
        const o = f?.options.find((x) => x.id === f.recommended);
        if (f && o) return pre + fill(MSG.solar[lang], { acres: f.input.areaAcres, title: o.title, cost: inr(o.capexInr), pct: o.subsidyPct, share: inr(o.farmerShareInr), save: inr(o.annual.savingsInr ?? o.annual.saleInr) });
        return null;
    }
    if (!feed) return null;
    if (intent === 'mandi' && feed.mandi) return pre + feed.mandi.text;
    if (intent === 'pump' && feed.pump) return pre + feed.pump.text;
    if (intent === 'weather') return pre + feed.weather.text;
    if (intent === 'today' || intent == null) return pre + feed.brief;
    return null;
}

const QUEUE = 'agrovolt_voice_queue';
export interface Queued { message?: string; audio?: { mimeType: string; data: string }; lang: Lang; at: number }
export function queueQuestion(q: Queued) {
    try {
        const list = read<Queued[]>(QUEUE) || [];
        list.push(q);
        localStorage.setItem(QUEUE, JSON.stringify(list.slice(-5)));
    } catch { /* storage full */ }
}
export function takeQueue(): Queued[] {
    const list = read<Queued[]>(QUEUE) || [];
    try { localStorage.removeItem(QUEUE); } catch { /* ignore */ }
    return list;
}
export const offlineMsg = (k: 'queued', lang: Lang) => MSG[k][lang];
