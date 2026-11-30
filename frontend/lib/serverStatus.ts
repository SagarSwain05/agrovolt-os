'use client';
// Live backend status shared by the top bar and the /status page.
// Render's free plan sleeps after ~15 idle minutes; any HTTP request starts it again,
// and the first one can take 30–60 s. "Wake" keeps polling /health until it answers.
import { useSyncExternalStore } from 'react';
import { API_ORIGIN } from './api';

export type ApiState = 'unknown' | 'checking' | 'up' | 'slow' | 'asleep' | 'waking' | 'failed';
export interface Health {
    status?: string; db?: string; uptimeSec?: number;
    services?: { database?: boolean; assistant?: boolean; email?: boolean; vision?: boolean; mandi?: boolean; iot?: boolean };
}
export interface ServerStatus {
    state: ApiState;
    latencyMs: number | null;
    checkedAt: number | null;
    wakeStartedAt: number | null;
    readyAt: number | null; // set when a wake succeeds (the bar shows "ready" briefly)
    health: Health | null;
}

const WAKE_LIMIT_MS = 150_000;
let s: ServerStatus = { state: 'unknown', latencyMs: null, checkedAt: null, wakeStartedAt: null, readyAt: null, health: null };
const subs = new Set<() => void>();
const set = (p: Partial<ServerStatus>) => { s = { ...s, ...p }; subs.forEach((f) => f()); };

async function ping(timeoutMs: number): Promise<{ ok: boolean; ms: number; health: Health | null }> {
    const t0 = performance.now();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
        const r = await fetch(`${API_ORIGIN}/health`, { cache: 'no-store', signal: ctl.signal });
        const health = r.ok ? ((await r.json()) as Health) : null;
        return { ok: r.ok && health?.status === 'healthy', ms: Math.round(performance.now() - t0), health };
    } catch {
        return { ok: false, ms: Math.round(performance.now() - t0), health: null };
    } finally {
        clearTimeout(timer);
    }
}

let checking: Promise<void> | null = null;
/** One health check. A sleeping server shows up as a timeout. */
export function checkServer(timeoutMs = 6000): Promise<void> {
    if (s.state === 'waking') return Promise.resolve();
    if (checking) return checking;
    if (s.state === 'unknown') set({ state: 'checking' });
    checking = ping(timeoutMs).then((r) => {
        checking = null;
        if (s.state === 'waking') return;
        if (r.ok) set({ state: 'up', latencyMs: r.ms, checkedAt: Date.now(), health: r.health });
        else set({ state: s.state === 'failed' ? 'failed' : 'asleep', latencyMs: null, checkedAt: Date.now(), health: null });
    });
    return checking;
}

/** Start the server and keep polling until it answers (or give up after ~2.5 min). */
export async function wakeServer(): Promise<void> {
    if (s.state === 'waking') return;
    const start = Date.now();
    set({ state: 'waking', wakeStartedAt: start, readyAt: null });
    while (Date.now() - start < WAKE_LIMIT_MS) {
        const r = await ping(20_000);
        if (r.ok) {
            set({ state: 'up', latencyMs: r.ms, checkedAt: Date.now(), health: r.health, wakeStartedAt: null, readyAt: Date.now() });
            return;
        }
        set({ checkedAt: Date.now() });
        await new Promise((res) => setTimeout(res, 2500));
    }
    set({ state: 'failed', wakeStartedAt: null, checkedAt: Date.now() });
}

/** An API call is taking unusually long. Heavy calls (AI, PDFs) are normal, so only
 *  surface the wake button if /health itself is slow too. */
export async function reportSlow() {
    if (!['up', 'unknown', 'checking'].includes(s.state)) return;
    const r = await ping(4000);
    if (r.ok) set({ state: 'up', latencyMs: r.ms, checkedAt: Date.now(), health: r.health });
    else if (s.state !== 'waking') set({ state: 'slow', checkedAt: Date.now() });
}
/** An API call answered — the server is up. */
export function reportOk() { if (s.state === 'slow' || s.state === 'asleep' || s.state === 'failed') set({ state: 'up', checkedAt: Date.now() }); }

if (typeof window !== 'undefined') {
    window.addEventListener('av:api-slow', () => { reportSlow(); });
    window.addEventListener('av:api-ok', reportOk);
    window.addEventListener('av:api-down', () => { checkServer(); });
}

export function useServerStatus(): ServerStatus {
    return useSyncExternalStore(
        (f) => { subs.add(f); return () => { subs.delete(f); }; },
        () => s,
        () => s,
    );
}
