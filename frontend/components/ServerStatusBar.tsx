'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Zap, Loader2, CheckCircle2, AlertTriangle, Moon, Activity } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { useServerStatus, checkServer, wakeServer } from '@/lib/serverStatus';

const RECHECK_AFTER_MS = 5 * 60 * 1000; // the API may have fallen asleep while the tab was hidden

/** Top-of-page bar: appears only when the API is asleep, slow or starting, with a one-tap wake. */
export default function ServerStatusBar() {
    const st = useServerStatus();
    const { t } = useI18n();
    const path = usePathname();
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        checkServer();
        const onVisible = () => {
            if (document.visibilityState !== 'visible') return;
            const last = st.checkedAt || 0;
            if (Date.now() - last > RECHECK_AFTER_MS) checkServer();
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => document.removeEventListener('visibilitychange', onVisible);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const justReady = !!st.readyAt && now - st.readyAt < 4000;
    const ticking = st.state === 'waking' || justReady;
    useEffect(() => {
        if (!ticking) return;
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, [ticking]);

    if (path?.startsWith('/status')) return null; // the status page has its own controls
    const show = ['asleep', 'slow', 'waking', 'failed'].includes(st.state) || justReady;
    if (!show) return null;

    const secs = st.wakeStartedAt ? Math.max(0, Math.round((now - st.wakeStartedAt) / 1000)) : 0;
    const tone = justReady ? { bg: '#ecfdf5', fg: '#065f46', bd: '#a7f3d0' }
        : st.state === 'failed' ? { bg: '#fef2f2', fg: '#991b1b', bd: '#fecaca' }
            : st.state === 'waking' ? { bg: '#eff6ff', fg: '#1e3a8a', bd: '#bfdbfe' }
                : { bg: '#fffbeb', fg: '#92400e', bd: '#fde68a' };
    const icon = justReady ? <CheckCircle2 size={16} /> : st.state === 'waking' ? <Loader2 size={16} className="animate-spin" />
        : st.state === 'failed' ? <AlertTriangle size={16} /> : st.state === 'slow' ? <Activity size={16} /> : <Moon size={16} />;
    const text = justReady ? t('srv.bar.ready') : st.state === 'waking' ? t('srv.bar.waking', { s: secs })
        : st.state === 'failed' ? t('srv.bar.failed') : st.state === 'slow' ? t('srv.bar.slow') : t('srv.bar.asleep');
    const canWake = !justReady && st.state !== 'waking';

    return (
        <div role="status" aria-live="polite" style={{ position: 'relative', background: tone.bg, color: tone.fg, borderBottom: `1px solid ${tone.bd}`, zIndex: 50 }}>
            <div style={{ maxWidth: 1120, margin: '0 auto', padding: '0.5rem clamp(0.75rem, 4vw, 1.5rem)', display: 'flex', alignItems: 'center', gap: '0.5rem 0.75rem', flexWrap: 'wrap', fontSize: '0.8125rem', fontWeight: 600 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: '1 1 220px', minWidth: 0 }}>{icon}<span>{text}</span></span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: 'auto' }}>
                    <Link href="/status" style={{ color: tone.fg, fontSize: '0.75rem', textDecoration: 'underline', textUnderlineOffset: 3 }}>{t('srv.statusLink')}</Link>
                    {canWake && (
                        <button type="button" onClick={() => wakeServer()} style={{
                            display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.9rem', borderRadius: 999, border: 'none', cursor: 'pointer',
                            background: '#047857', color: 'white', fontWeight: 700, fontSize: '0.8125rem', boxShadow: '0 1px 2px rgba(0,0,0,0.12)',
                        }}>
                            <Zap size={14} /> {st.state === 'failed' ? t('srv.retry') : t('srv.wake')}
                        </button>
                    )}
                </span>
            </div>
            {st.state === 'waking' && (
                <div style={{ position: 'absolute', left: 0, bottom: -1, height: 3, width: `${Math.min(95, (secs / 60) * 100)}%`, background: '#2563eb', transition: 'width 1s linear' }} />
            )}
        </div>
    );
}
