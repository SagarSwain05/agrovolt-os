'use strict';
// Forward geocoding with progressively coarser queries (village → tehsil → district).
const axios = require('axios');
const cache = new Map();

async function geocode(parts) {
    const tries = [];
    const [village, tehsil, district, state] = parts;
    if (village) tries.push([village, tehsil, district, state]);
    if (tehsil) tries.push([tehsil, district, state]);
    if (district) tries.push([district, state]);
    for (const t of tries) {
        const q = [...t.filter(Boolean), 'India'].join(', ');
        if (cache.has(q)) { if (cache.get(q)) return cache.get(q); continue; }
        try {
            const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
                params: { q, format: 'json', limit: 1, countrycodes: 'in' },
                headers: { 'User-Agent': 'AgroVolt-OS/2.0 (agrovolt-ai.vercel.app)' },
                timeout: 8000,
            });
            const hit = data?.[0] ? { latitude: Number(data[0].lat), longitude: Number(data[0].lon), level: t === tries[0] ? 'village' : t.length === 3 ? 'tehsil' : 'district', query: q } : null;
            cache.set(q, hit);
            if (hit) return hit;
        } catch { /* try coarser */ }
    }
    return null;
}

module.exports = { geocode };
