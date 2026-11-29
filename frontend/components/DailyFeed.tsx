'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { feedAPI } from '@/lib/api';
import { speak, stopSpeaking } from '@/lib/speech';
import { Sunrise, Volume2, Square, Droplets, IndianRupee, Sparkles, ArrowRight, Loader2 } from 'lucide-react';

interface Feed {
    date: string; title: string; brief: string;
    weather: { text: string };
    pump: null | { run: boolean; text: string; minutes?: number; m3?: number };
    soiling: null | { action: boolean; text: string | null; lossPct: number; inrPerDay: number };
    mandi: null | { text: string; crop: string; price: number };
    tasks: { id: string; text: string; href?: string }[];
}
const CACHE = 'agrovolt_feed';

/** The daily habit card: one glance (or one tap to listen) covers today. Cached for offline. */
export default function DailyFeed() {
    const { t, lang } = useI18n();
    const [f, setF] = useState<Feed | null>(null);
    const [speaking, setSpeaking] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        try { const c = JSON.parse(localStorage.getItem(`${CACHE}_${lang}`) || 'null'); if (c) setF(c); } catch { /* ignore */ }
        feedAPI.today(lang).then((r) => { setF(r.data.data); try { localStorage.setItem(`${CACHE}_${lang}`, JSON.stringify(r.data.data)); } catch { /* full */ } })
            .catch(() => { }).finally(() => setLoading(false));
    }, [lang]);

    if (!f) return loading ? <div className="card" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}><Loader2 size={15} className="animate-spin" /> {t('feed.loading')}</div> : null;

    const listen = async () => {
        if (speaking) { stopSpeaking(); setSpeaking(false); return; }
        setSpeaking(true);
        try { await speak(f.brief, lang); } finally { setSpeaking(false); }
    };
    const lines = [
        { icon: Sunrise, text: f.weather.text },
        f.pump && { icon: Droplets, text: f.pump.text },
        f.mandi && { icon: IndianRupee, text: f.mandi.text, href: '/market' },
        f.soiling?.action && f.soiling.text && { icon: Sparkles, text: f.soiling.text, href: '/kaushal/book?skill=panel_cleaning&source=soiling_alert' },
    ].filter(Boolean) as { icon: typeof Sunrise; text: string; href?: string }[];

    return (
        <div className="card" style={{ background: 'linear-gradient(135deg, #ecfdf5 0%, #fffbeb 100%)', border: '1px solid var(--color-green-100)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.625rem' }}>
                <div style={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Sunrise size={18} color="var(--color-solar-600)" /> {f.title}</div>
                <button onClick={listen} className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8125rem', padding: '0.4rem 0.75rem' }}>
                    {speaking ? <Square size={14} /> : <Volume2 size={14} />} {speaking ? t('common.stop') : t('feed.listen')}
                </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {lines.map((l, i) => {
                    const body = <><l.icon size={16} style={{ flexShrink: 0, marginTop: 2, color: 'var(--color-green-700)' }} /><span style={{ flex: 1 }}>{l.text}</span>{l.href && <ArrowRight size={14} style={{ flexShrink: 0, marginTop: 3 }} />}</>;
                    const st: React.CSSProperties = { display: 'flex', gap: '0.5rem', fontSize: '0.8125rem', color: 'var(--color-gray-800)', textDecoration: 'none', lineHeight: 1.45 };
                    return l.href ? <Link key={i} href={l.href} style={st}>{body}</Link> : <div key={i} style={st}>{body}</div>;
                })}
            </div>
        </div>
    );
}
