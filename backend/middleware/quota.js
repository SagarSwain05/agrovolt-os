'use strict';
// Per-user (or per-IP) sliding-window quota for expensive routes (vision, OCR,
// LLM). In-memory: correct for the single Render instance; swap for Redis when
// the API scales horizontally.
const buckets = new Map();

function quota(bucket, max, windowMs) {
    return (req, res, next) => {
        const who = req.user?._id ? `u:${req.user._id}` : `ip:${req.ip}`;
        const k = `${bucket}|${who}`;
        const now = Date.now();
        const arr = (buckets.get(k) || []).filter((t) => now - t < windowMs);
        if (arr.length >= max) {
            const retry = Math.ceil((windowMs - (now - arr[0])) / 1000);
            res.set('Retry-After', String(retry));
            return res.status(429).json({ success: false, code: 'quota', message: `Limit reached. Try again in ${Math.ceil(retry / 60)} min.` });
        }
        arr.push(now);
        buckets.set(k, arr);
        next();
    };
}

// Periodic cleanup so the map does not grow without bound
setInterval(() => {
    const now = Date.now();
    for (const [k, arr] of buckets) if (!arr.length || now - arr[arr.length - 1] > 6 * 3600e3) buckets.delete(k);
}, 30 * 60e3).unref();

module.exports = { quota };
