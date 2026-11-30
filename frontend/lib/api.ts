import axios from 'axios';

// NEXT_PUBLIC_API_URL is the backend origin (with or without a trailing /api).
const ORIGIN = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001').replace(/\/+$/, '').replace(/\/api$/, '');
export const API_ORIGIN = ORIGIN;
export const API_BASE = `${ORIGIN}/api`;

export const TOKEN_KEY = 'agrovolt_token';
export const USER_KEY = 'agrovolt_user';

export function getToken(): string | null {
    if (typeof window === 'undefined') return null;
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

const api = axios.create({
    baseURL: API_BASE,
    // Render's free tier sleeps; the first request after idle can take ~50 s.
    timeout: 70000,
    headers: { 'Content-Type': 'application/json' },
});

// Server-status signals (lib/serverStatus listens): a call that is still waiting after 6 s
// makes the status bar double-check /health; a network failure marks the server unreachable.
const SLOW_MS = 6000;
const signal = (name: 'av:api-slow' | 'av:api-ok' | 'av:api-down') => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(name)); };
type Timed = { _slowTimer?: ReturnType<typeof setTimeout> };
const done = (config: unknown) => { const c = config as Timed | undefined; if (c?._slowTimer) clearTimeout(c._slowTimer); };

api.interceptors.request.use((config) => {
    const token = getToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    (config as Timed)._slowTimer = setTimeout(() => signal('av:api-slow'), SLOW_MS);
    return config;
});

api.interceptors.response.use(
    (response) => { done(response.config); signal('av:api-ok'); return response; },
    (error) => {
        done(error.config);
        if (error.response) signal('av:api-ok');
        else if (error.code !== 'ERR_CANCELED') signal('av:api-down');
        // Expired/invalid session → back to login (only for requests that carried a token)
        if (error.response?.status === 401 && error.config?.headers?.Authorization && typeof window !== 'undefined') {
            try {
                localStorage.removeItem(TOKEN_KEY);
                localStorage.removeItem(USER_KEY);
            } catch { /* storage unavailable */ }
            if (!window.location.pathname.startsWith('/login')) window.location.href = '/login?expired=1';
        }
        return Promise.reject(error);
    }
);

export default api;

/** Extract a user-facing message from an axios error. */
export function apiError(e: unknown, fallback = 'Something went wrong'): string {
    const err = e as { response?: { data?: { message?: string } }; code?: string; message?: string };
    if (err?.code === 'ECONNABORTED') return 'Server is taking too long to respond. Please try again.';
    return err?.response?.data?.message || err?.message || fallback;
}

/** Ping the backend so a sleeping Render instance starts waking up early. */
export function wakeBackend() {
    if (typeof window === 'undefined') return;
    fetch(`${ORIGIN}/health`, { cache: 'no-store' }).catch(() => { });
}

// ============================================
// Typed service helpers
// ============================================

export type Lang = 'en' | 'hi' | 'or';

export const authAPI = {
    login: (email: string, password: string) => api.post('/auth/login', { email, password }),
    register: (data: Record<string, unknown>) => api.post('/auth/register', data),
    getMe: () => api.get('/auth/me'),
    verifyEmail: (email: string, code: string) => api.post('/auth/verify-email', { email, code }),
    resendCode: (email: string) => api.post('/auth/resend-code', { email }),
    forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
    resetPassword: (email: string, code: string, password: string) => api.post('/auth/reset-password', { email, code, password }),
};

export const farmAPI = {
    get: () => api.get('/farm'),
    update: (data: Record<string, unknown>) => api.put('/farm', data),
    updateMe: (data: { name?: string; phone?: string; language?: Lang; agristackId?: string }) => api.put('/farm/me', data),
    geocode: (q: string) => api.get(`/farm/geocode?q=${encodeURIComponent(q)}`),
};

export const dashboardAPI = {
    get: (lang: Lang) => api.get(`/dashboard?lang=${lang}`),
    profit: () => api.get('/dashboard/profit'),
};

export const cropAPI = {
    getRecommendations: (data: { soilType: string; rainfall: number; season: string }) => api.post('/crop/recommend', data),
    addCrop: (data: { cropName: string; season: string; sowingDate: string; expectedHarvestDate: string; predictedYield?: number }) => api.post('/crop', data),
    getCrops: () => api.get('/crop'),
    updateCrop: (id: string, data: Record<string, unknown>) => api.put(`/crop/${id}`, data),
};

export const solarAPI = {
    getOptimization: () => api.get('/solar/optimize'),
    getHistory: (days = 30) => api.get(`/solar/history?days=${days}`),
};

export const scanAPI = {
    crop: (image: string) => api.post('/scan/crop', { image }),
    panel: (image: string) => api.post('/scan/panel', { image }),
    history: () => api.get('/disease/history'),
    updateStatus: (id: string, status: string) => api.put(`/disease/${id}`, { status }),
};

export const carbonAPI = {
    getWallet: () => api.get('/carbon/wallet'),
    withdraw: (data: { credits: number; method?: string; buyerId?: string }) => api.post('/carbon/withdraw', data),
    getHistory: (days = 90) => api.get(`/carbon/history?days=${days}`),
    getIntelligence: () => api.get('/carbon/intelligence'),
    certificate: () => api.post('/carbon/certificate'),
};

export const marketAPI = {
    getPrices: (cropName: string) => api.get(`/market/prices?cropName=${encodeURIComponent(cropName)}`),
    getTrends: (cropName: string) => api.get(`/market/trends?cropName=${encodeURIComponent(cropName)}`),
    getRecommendation: (cropName: string, quantity = 10) =>
        api.get(`/market/recommend?cropName=${encodeURIComponent(cropName)}&quantity=${quantity}`),
};

export const weatherAPI = {
    getCurrent: (lat: number, lon: number) => api.get(`/weather/current?lat=${lat}&lon=${lon}`),
    getForecast: (lat: number, lon: number) => api.get(`/weather/forecast?lat=${lat}&lon=${lon}`),
    getAlerts: (lat: number, lon: number) => api.get(`/weather/alerts?lat=${lat}&lon=${lon}`),
    getSolarRadiation: (lat: number, lon: number) => api.get(`/weather/solar-radiation?lat=${lat}&lon=${lon}`),
};

export const iotAPI = {
    latest: () => api.get('/iot/latest'),
    history: (hours = 24) => api.get(`/iot/history?hours=${hours}`),
    devices: () => api.get('/iot/devices'),
    registerDevice: (name: string, type = 'esp32') => api.post('/iot/devices', { name, type }),
    deleteDevice: (id: string) => api.delete(`/iot/devices/${id}`),
    streamUrl: () => `${API_BASE}/iot/stream?token=${encodeURIComponent(getToken() || '')}`,
};

export const assistantAPI = {
    status: () => api.get('/assistant/status'),
    chat: (data: { message?: string; audio?: { mimeType: string; data: string }; lang: Lang; history?: { role: string; text: string }[] }) =>
        api.post('/assistant/chat', data),
    tts: (text: string, lang: Lang, provider?: 'edge' | 'gemini' | 'bhashini') => api.post('/assistant/tts', { text, lang, provider }, { responseType: 'blob', timeout: 30000 }),
    briefing: (lang: Lang) => api.get(`/assistant/briefing?lang=${lang}`),
};

export const districtAPI = {
    get: (district?: string, state?: string) =>
        api.get(`/district?${new URLSearchParams({ ...(district != null ? { district } : {}), ...(state ? { state } : {}) })}`),
};

export const schemeAPI = {
    check: (answers: Record<string, unknown>) => api.post('/schemes/check', answers),
};

export const reportAPI = {
    season: () => api.get('/reports/season'),
};

export const verifyAPI = {
    certificate: (id: string) => api.get(`/carbon/verify/${encodeURIComponent(id)}`),
};

export const notificationAPI = {
    list: () => api.get('/notifications'),
    markRead: (ids?: string[]) => api.post('/notifications/read', { ids }),
    config: () => api.get('/notifications/config'),
    subscribe: (sub: PushSubscriptionJSON) => api.post('/notifications/subscribe', sub),
    prefs: (p: { push?: boolean; sms?: boolean; whatsapp?: boolean; minLevel?: string }) => api.put('/notifications/prefs', p),
    test: () => api.post('/notifications/test'),
    risk: (lang: Lang) => api.get(`/notifications/risk?lang=${lang}`),
};

export const partnerAPI = {
    myPartner: () => api.get('/epc/partner'),
    link: (code: string) => api.post('/epc/link', { code }),
    unlink: () => api.delete('/epc/link'),
    fleet: () => api.get('/epc/fleet'),
    keys: () => api.get('/epc/keys'),
    createKey: (name: string) => api.post('/epc/keys', { name }),
    updateKey: (id: string, data: { webhookUrl?: string; isActive?: boolean }) => api.put(`/epc/keys/${id}`, data),
    deleteKey: (id: string) => api.delete(`/epc/keys/${id}`),
    testWebhook: (id: string) => api.post(`/epc/keys/${id}/test`),
};

export const mrvAPI = {
    report: () => api.get('/carbon/mrv'),
    poa: (district?: string) => api.get(`/carbon/poa${district ? `?district=${encodeURIComponent(district)}` : ''}`),
};

export const marketExtraAPI = {
    report: (data: { crop: string; mandi: string; price: number; soldQty?: number }) => api.post('/market/report', data),
    status: () => api.get('/market/status'),
};

export const translateAPI = {
    items: <T extends Record<string, unknown>>(items: T, lang: Lang) => api.post('/assistant/translate', { items, lang }),
};

/** Download an authenticated file (CSV/PDF) through the API. */
export async function downloadFile(path: string, filename: string) {
    const res = await api.get(path, { responseType: 'blob', timeout: 90000 });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ============================================
// AgroVolt OS — shared engines
// ============================================

export type DocType = 'khasra' | 'agristack' | 'udyam' | 'electricity_bill' | 'invoice' | 'gst' | 'iec' | 'other';
export interface DocRecord {
    _id: string; type: DocType; engine: 'gemini' | 'manual'; status: 'extracted' | 'confirmed';
    fields: Record<string, unknown>; warnings: string[]; confidence?: number; createdAt: string; fileHash: string;
}

export const packAPI = {
    list: () => api.get('/packs'),
    mine: () => api.get('/packs/mine'),
};

export const docAPI = {
    extract: (type: DocType, file: { mimeType: string; data: string }) => api.post('/docs/extract', { type, file }, { timeout: 120000 }),
    manual: (type: DocType, fields: Record<string, unknown>) => api.post('/docs/manual', { type, fields }),
    confirm: (id: string, data: { fields?: Record<string, unknown>; applyToFarm?: boolean; relation?: string }) => api.put(`/docs/${id}`, data),
    list: (type?: DocType) => api.get(`/docs${type ? `?type=${type}` : ''}`),
    remove: (id: string) => api.delete(`/docs/${id}`),
    lands: () => api.get('/land'),
    setPlot: (id: string, p: { latitude: number; longitude: number; source: 'gps' | 'manual'; applyToFarm?: boolean }) => api.put(`/land/${id}/plot`, p),
};

export interface FeasibilityInput {
    areaAcres?: number; pump?: { source: 'none' | 'diesel' | 'grid' | 'solar'; hp?: number; headM?: number };
    category?: string; landType?: string; savePump?: boolean; optionId?: string;
}
export const feasibilityAPI = {
    assess: (b: FeasibilityInput) => api.post('/feasibility', b, { timeout: 90000 }),
    createDpr: (b: FeasibilityInput) => api.post('/feasibility/dpr', b, { timeout: 90000 }),
    listDpr: () => api.get('/feasibility/dpr'),
    dprPdfPath: (id: string) => `/feasibility/dpr/${id}/pdf`,
};

export const feedAPI = {
    today: (lang: Lang) => api.get(`/feed/today?lang=${lang}`),
};

export const verifyCodeAPI = {
    get: (code: string) => api.get(`/verify/${encodeURIComponent(code)}`),
    qrUrl: (code: string) => `${API_BASE}/verify/${encodeURIComponent(code)}/qr.png`,
};

/** Read a File as base64 (no data: prefix), downscaling large photos to keep uploads small on 4G. */
export async function fileToBase64(file: File, maxSide = 2000, quality = 0.85): Promise<{ mimeType: string; data: string }> {
    if (file.type.startsWith('image/') && typeof document !== 'undefined' && !/heic|heif/i.test(file.type)) {
        const url = URL.createObjectURL(file);
        try {
            const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
            const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
            c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
            const dataUrl = c.toDataURL('image/jpeg', quality);
            return { mimeType: 'image/jpeg', data: dataUrl.split(',')[1] };
        } finally { URL.revokeObjectURL(url); }
    }
    const buf = await file.arrayBuffer();
    let bin = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
    return { mimeType: file.type || 'application/octet-stream', data: btoa(bin) };
}

export type LensMode = 'panel' | 'dual' | 'grain' | 'qc';
export interface LensImage { mimeType: string; data: string }
export const lensAPI = {
    analyse: (mode: LensMode, body: { images: LensImage[]; commodity?: string; qcKind?: string; product?: string; drone?: Record<string, unknown>; location?: { latitude: number; longitude: number }; lang?: Lang }) =>
        api.post(`/lens/${mode}`, body, { timeout: 120000 }),
    history: (mode?: LensMode) => api.get(`/lens/history${mode ? `?mode=${mode}` : ''}`),
};

export const mandiAPI = {
    prices: (crop: string) => api.get(`/mandi/prices?crop=${encodeURIComponent(crop)}`),
    holdSell: (crop: string, qty: number, grade?: string) => api.get(`/mandi/hold-sell?crop=${encodeURIComponent(crop)}&qty=${qty}${grade ? `&grade=${grade}` : ''}`, { timeout: 90000 }),
    report: (b: { crop: string; mandi: string; price: number; arrivals?: string }) => api.post('/mandi/report', b),
    grades: () => api.get('/mandi/grades'),
    certify: (id: string, quantityQtl: number, lotName?: string) => api.post(`/mandi/grades/${id}/certify`, { quantityQtl, lotName }),
    certPdfPath: (id: string) => `/mandi/grades/${id}/pdf`,
    storage: (crop: string) => api.get(`/mandi/storage?crop=${encodeURIComponent(crop)}`),
    listFacility: (b: Record<string, unknown>) => api.post('/mandi/storage', b),
    book: (id: string, b: { commodity: string; quantityQtl: number; months: number; qualityCode?: string }) => api.post(`/mandi/storage/${id}/book`, b),
    bookings: () => api.get('/mandi/bookings'),
    updateBooking: (id: string, status: string) => api.put(`/mandi/bookings/${id}`, { status }),
    createLot: (b: { commodity: string; quantityQtl: number; qualityCode?: string; mandi?: string; enam?: boolean }) => api.post('/mandi/lots', b),
    lots: () => api.get('/mandi/lots'),
    sold: (id: string, pricePerQtl: number, buyer?: string) => api.put(`/mandi/lots/${id}/sold`, { pricePerQtl, buyer }),
};

/** Split a large (drone) photo into a 2×2 grid of tiles so fine soiling detail survives downscaling. */
export async function tileImage(file: File, tileMax = 1400): Promise<LensImage[]> {
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
        const out: LensImage[] = [];
        const tw = img.width / 2, th = img.height / 2;
        const scale = Math.min(1, tileMax / Math.max(tw, th));
        for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
            const c = document.createElement('canvas');
            c.width = Math.round(tw * scale); c.height = Math.round(th * scale);
            c.getContext('2d')!.drawImage(img, x * tw, y * th, tw, th, 0, 0, c.width, c.height);
            out.push({ mimeType: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
        }
        return out;
    } finally { URL.revokeObjectURL(url); }
}

export const kaushalAPI = {
    tracks: (lang: Lang) => api.get(`/kaushal/tracks?lang=${lang}`),
    profile: () => api.get('/kaushal/profile'),
    updateProfile: (b: Record<string, unknown>) => api.put('/kaushal/profile', b),
    attempt: (b: { track: string; video: { mimeType: string; data: string }; durationSec: number; lang: Lang }) => api.post('/kaushal/attempts', b, { timeout: 180000 }),
    attempts: () => api.get('/kaushal/attempts'),
    technicians: (skill: string) => api.get(`/kaushal/technicians?skill=${skill}`),
};
export const jobsAPI = {
    create: (b: { skill: string; note?: string; offeredInr?: number; source?: string }) => api.post('/jobs', b),
    mine: () => api.get('/jobs/mine'),
    open: () => api.get('/jobs/open'),
    accept: (id: string) => api.post(`/jobs/${id}/accept`),
    status: (id: string, b: { status: string; proofImage?: string; note?: string }) => api.put(`/jobs/${id}/status`, b, { timeout: 90000 }),
    rate: (id: string, b: { rating: number; review?: string; paidInr?: number }) => api.post(`/jobs/${id}/rate`, b),
};
export const hiringAPI = {
    create: (b: Record<string, unknown>) => api.post('/hiring', b),
    list: (mine = false) => api.get(`/hiring${mine ? '?mine=1' : ''}`),
    apply: (id: string, note?: string) => api.post(`/hiring/${id}/apply`, { note }),
    decide: (id: string, techId: string, status: string) => api.put(`/hiring/${id}/applicants/${techId}`, { status }),
};

// ── Climate-fintech (S4) ──
export const dmrvAPI = {
    wallet: () => api.get('/carbon/dmrv'),
    tap: () => api.post('/carbon/tap'),
    batches: () => api.get('/carbon/batches'),
    createBatch: (b: { from?: string; to?: string; pricePerTInr: number; feePct: number; buyer?: string }) => api.post('/carbon/batches', b),
    payBatch: (id: string, upiRef: string) => api.post(`/carbon/batches/${id}/pay`, { upiRef }),
};
export interface Splits { carbon: { cultivator: number }; solar: { cultivator: number }; mandi: { cultivator: number } }
export const tenancyAPI = {
    list: () => api.get('/tenancy'),
    ledger: () => api.get('/tenancy/ledger'),
    create: (b: { landowner: { name: string; email?: string; phone?: string }; landRecordId?: string; khasraNumbers?: string[]; village?: string; areaAcres?: number; splits: Splits; endDate?: string }) => api.post('/tenancy', b),
    consent: (id: string, code: string, voice: { mimeType: string; data: string }) => api.post(`/tenancy/${id}/consent`, { code, voice }, { timeout: 60000 }),
    resend: (id: string) => api.post(`/tenancy/${id}/resend`),
    witness: (id: string, voice: { mimeType: string; data: string }) => api.post(`/tenancy/${id}/witness`, { voice }, { timeout: 60000 }),
    revoke: (id: string, reason?: string) => api.post(`/tenancy/${id}/revoke`, { reason }),
    pdfPath: (id: string) => `/tenancy/${id}/pdf`,
    invite: (token: string) => api.get(`/tenancy/invite/${token}`),
    landownerConsent: (token: string, code: string, voice: { mimeType: string; data: string }) => api.post(`/tenancy/invite/${token}/consent`, { code, voice }, { timeout: 60000 }),
};
export const passportAPI = {
    list: () => api.get('/passport'),
    create: (b: Record<string, unknown>) => api.post('/passport', b),
    pdfPath: (id: string) => `/passport/${id}/pdf`,
    factors: () => api.get('/passport/factors'),
};
export const energyAPI = {
    quote: () => api.get('/energy/quote'),
    market: () => api.get('/energy/market'),
    offer: (b: { kwhPerDay: number; pricePerKwh?: number; window?: string }) => api.post('/energy/offers', b),
    updateOffer: (id: string, b: Record<string, unknown>) => api.put(`/energy/offers/${id}`, b),
    demand: (b: { buyerType: string; kwhPerDay: number; maxPricePerKwh?: number; currentTariffPerKwh?: number }) => api.post('/energy/demands', b),
    propose: (b: { offerId: string; kwhPerDay: number; days: number }) => api.post('/energy/contracts', b),
    decide: (id: string, status: string) => api.put(`/energy/contracts/${id}`, { status }),
    contracts: () => api.get('/energy/contracts'),
    pay: (id: string, upiRef: string) => api.put(`/energy/settlements/${id}/pay`, { upiRef }),
};
export const climateAPI = {
    mine: () => api.get('/climate/triggers'),
    check: () => api.post('/climate/check', {}, { timeout: 60000 }),
    partner: () => api.get('/climate/partner'),
    payout: (id: string, b: { status: string; amountInr?: number; ref?: string }) => api.put(`/climate/triggers/${id}/payout`, b),
};

export const udyogAPI = {
    unit: () => api.get('/udyog/unit'),
    updateUnit: (b: Record<string, unknown>) => api.put('/udyog/unit', b),
    autofill: () => api.post('/udyog/unit/autofill'),
    subsidies: () => api.get('/udyog/subsidies'),
    explain: () => api.post('/udyog/subsidies/explain', {}, { timeout: 60000 }),
    claim: (schemeId: string) => api.post(`/udyog/claims/${schemeId}`),
    claims: () => api.get('/udyog/claims'),
    claimPdfPath: (id: string) => `/udyog/claims/${id}/pdf`,
    startQc: (b: { product: string; qcKind: string; line?: string }) => api.post('/udyog/qc/batches', b),
    frame: (id: string, image: string) => api.post(`/udyog/qc/batches/${id}/frame`, { image }, { timeout: 60000 }),
    closeQc: (id: string) => api.put(`/udyog/qc/batches/${id}/close`),
    qcBatches: () => api.get('/udyog/qc/batches'),
    createInvoice: (b: Record<string, unknown>) => api.post('/udyog/invoices', b),
    invoices: () => api.get('/udyog/invoices'),
    invoicePdfPath: (id: string) => `/udyog/invoices/${id}/pdf`,
    invoiceStatus: (id: string, status: string) => api.put(`/udyog/invoices/${id}`, { status }),
};

export const habitAPI = { ladder: (touch = false) => api.get(`/feed/ladder${touch ? '?touch=1' : ''}`) };
export const assistAPI = {
    register: (b: Record<string, unknown>) => api.post('/epc/assist', b, { timeout: 60000 }),
    list: () => api.get('/epc/assisted'),
    session: (userId: string) => api.post(`/epc/assisted/${userId}/session`),
};
