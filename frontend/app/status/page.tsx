'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Globe, Server, Database, Sparkles, Mail, ScanEye, IndianRupee, Radio, RefreshCw, Zap, ArrowLeft, Loader2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { useServerStatus, checkServer, wakeServer } from '@/lib/serverStatus';

const POLL_MS = 20_000;
type Pill = 'online' | 'asleep' | 'starting' | 'off' | 'unknown';
const PILL: Record<Pill, { bg: string; fg: string; dot: string }> = {
    online: { bg: '#ecfdf5', fg: '#047857', dot: '#10b981' },
    asleep: { bg: '#fffbeb', fg: '#b45309', dot: '#f59e0b' },
    starting: { bg: '#eff6ff', fg: '#1d4ed8', dot: '#3b82f6' },
    off: { bg: '#f3f4f6', fg: '#6b7280', dot: '#9ca3af' },
    unknown: { bg: '#fffbeb', fg: '#b45309', dot: '#f59e0b' },
};

export default function StatusPage() {
    const st = useServerStatus();
    const { t } = useI18n();
    const [now, setNow] = useState(() => Date.now());
    const [manual, setManual] = useState(false);

    useEffect(() => {
        checkServer();
        const poll = setInterval(() => { if (document.visibilityState === 'visible') checkServer(); }, POLL_MS);
        const tick = setInterval(() => setNow(Date.now()), 1000);
        return () => { clearInterval(poll); clearInterval(tick); };
    }, []);

    const up = st.state === 'up';
    const waking = st.state === 'waking';
    const checking = st.state === 'checking' || st.state === 'unknown' || manual;
    const svc = st.health?.services || {};
    // While the API is down we can't know its dependencies: show "—".
    const dep = (on?: boolean): Pill => (!up ? 'unknown' : on ? 'online' : 'off');
    const apiPill: Pill = up ? 'online' : waking ? 'starting' : checking ? 'unknown' : 'asleep';
    const rows: { icon: React.ReactNode; name: string; via: string; pill: Pill }[] = [
        { icon: <Globe size={20} />, name: t('srv.svc.web'), via: 'Vercel', pill: 'online' },
        { icon: <Server size={20} />, name: t('srv.svc.api'), via: 'Render', pill: apiPill },
        { icon: <Database size={20} />, name: t('srv.svc.db'), via: 'MongoDB Atlas', pill: dep(svc.database) },
        { icon: <Sparkles size={20} />, name: t('srv.svc.ai'), via: 'Google Gemini', pill: dep(svc.assistant) },
        { icon: <ScanEye size={20} />, name: t('srv.svc.vision'), via: 'Roboflow', pill: dep(svc.vision) },
        { icon: <IndianRupee size={20} />, name: t('srv.svc.mandi'), via: 'Agmarknet · data.gov.in', pill: dep(svc.mandi) },
        { icon: <Mail size={20} />, name: t('srv.svc.email'), via: 'Brevo', pill: dep(svc.email) },
        { icon: <Radio size={20} />, name: t('srv.svc.iot'), via: 'MQTT', pill: dep(svc.iot) },
    ];
    const allOn = up && Object.values(svc).every(Boolean);
    const overall = waking ? t('srv.overall.waking') : up ? (allOn ? t('srv.overall.up') : t('srv.overall.partial'))
        : checking ? t('srv.overall.checking') : t('srv.overall.asleep');
    const headTone = up ? { bg: '#ecfdf5', dot: '#10b981' } : waking ? { bg: '#eff6ff', dot: '#3b82f6' } : checking ? { bg: '#f9fafb', dot: '#9ca3af' } : { bg: '#fef2f2', dot: '#dc2626' };
    const ago = st.checkedAt ? Math.max(0, Math.round((now - st.checkedAt) / 1000)) : null;
    const secs = st.wakeStartedAt ? Math.max(0, Math.round((now - st.wakeStartedAt) / 1000)) : 0;
    const label = (p: Pill) => p === 'online' ? t('srv.st.online') : p === 'asleep' ? t('srv.st.asleep') : p === 'starting' ? `${t('srv.st.starting')} · ${secs}s` : p === 'off' ? t('srv.st.off') : '—';

    const checkNow = async () => { setManual(true); await checkServer(8000); setManual(false); };

    return (
        <div style={{ minHeight: '100vh', background: 'linear-gradient(180deg, #ffffff 0%, #f0fdf4 100%)', padding: '1rem clamp(1rem, 4vw, 2rem) 3rem' }}>
            <div style={{ maxWidth: 760, margin: '0 auto' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--color-green-800)', fontWeight: 700, textDecoration: 'none', fontSize: '0.875rem' }}>
                        <ArrowLeft size={16} /> <Zap size={15} /> AgroVolt OS
                    </Link>
                    <LanguageSwitcher />
                </div>

                <div style={{ textAlign: 'center', marginTop: 'clamp(1.5rem, 6vw, 3.5rem)' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#059669' }}>{t('srv.kicker')}</div>
                    <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(2rem, 7vw, 3.5rem)', fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.08, margin: '0.75rem 0 0', color: '#0f172a' }}>
                        {t('srv.title1')}<br />
                        <span style={{ background: 'linear-gradient(90deg, #047857, #10b981 55%, #f59e0b)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>{t('srv.title2')}</span>
                    </h1>
                    <p style={{ color: 'var(--color-gray-600)', fontSize: 'clamp(0.9375rem, 2.6vw, 1.0625rem)', lineHeight: 1.6, maxWidth: 560, margin: '1rem auto 0' }}>{t('srv.sub')}</p>
                </div>

                <div style={{ marginTop: 'clamp(1.5rem, 5vw, 2.5rem)', background: 'white', borderRadius: 20, border: '1px solid var(--color-gray-200)', boxShadow: '0 10px 30px rgba(6, 78, 59, 0.08)', overflow: 'hidden' }}>
                    <div style={{ background: headTone.bg, padding: '1rem clamp(1rem, 3vw, 1.5rem)', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: '1 1 220px', minWidth: 0 }}>
                            <span style={{ width: 12, height: 12, borderRadius: 99, background: headTone.dot, flexShrink: 0, boxShadow: `0 0 0 4px ${headTone.dot}22` }} />
                            <b style={{ fontSize: '1rem', color: '#0f172a' }}>{overall}</b>
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginLeft: 'auto' }}>
                            {ago != null && <span style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('srv.checkedAgo', { s: ago })}</span>}
                            <button type="button" onClick={checkNow} disabled={checking || waking} style={btn(false, checking || waking)}>
                                <RefreshCw size={14} className={checking ? 'animate-spin' : undefined} /> {t('srv.checkNow')}
                            </button>
                            <button type="button" onClick={() => wakeServer()} disabled={up || waking} style={btn(true, up || waking)}>
                                {waking ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />} {waking ? `${secs}s` : t('srv.wake')}
                            </button>
                        </span>
                    </div>
                    {waking && <div style={{ height: 3, background: '#dbeafe' }}><div style={{ height: 3, width: `${Math.min(95, (secs / 60) * 100)}%`, background: '#2563eb', transition: 'width 1s linear' }} /></div>}

                    {rows.map((r, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', padding: '0.875rem clamp(1rem, 3vw, 1.5rem)', borderTop: i || waking ? '1px solid var(--color-gray-100)' : 'none' }}>
                            <span style={{ width: 42, height: 42, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: r.pill === 'online' ? '#ecfdf5' : '#f3f4f6', color: r.pill === 'online' ? '#047857' : '#6b7280' }}>{r.icon}</span>
                            <span style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9375rem' }}>{r.name}</div>
                                <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{r.via}</div>
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.3rem 0.7rem', borderRadius: 999, background: PILL[r.pill].bg, color: PILL[r.pill].fg, fontSize: '0.8125rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                <span style={{ width: 7, height: 7, borderRadius: 99, background: PILL[r.pill].dot }} />{label(r.pill)}
                            </span>
                        </div>
                    ))}

                    <div style={{ borderTop: '1px solid var(--color-gray-100)', padding: '0.875rem clamp(1rem, 3vw, 1.5rem)', fontSize: '0.8125rem', color: 'var(--color-gray-500)', display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span>{t('srv.footer')}</span>
                        {up && st.health?.uptimeSec != null && <span>{t('srv.uptime', { m: Math.floor(st.health.uptimeSec / 60), ms: st.latencyMs ?? '—' })}</span>}
                    </div>
                </div>

                <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
                    <Link href="/" style={{ color: 'var(--color-green-700)', fontWeight: 600, fontSize: '0.875rem' }}>{t('srv.back')}</Link>
                </div>
            </div>
        </div>
    );
}

function btn(primary: boolean, disabled: boolean): React.CSSProperties {
    return {
        display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 1rem', borderRadius: 999, fontWeight: 700, fontSize: '0.875rem',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1,
        border: primary ? 'none' : '1px solid var(--color-gray-200)',
        background: primary ? '#047857' : 'white', color: primary ? 'white' : '#0f172a',
    };
}
