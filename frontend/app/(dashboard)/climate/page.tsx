'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { useI18n } from '@/lib/i18n';
import { climateAPI, apiError } from '@/lib/api';
import { CloudLightning, ShieldCheck, RefreshCw, Loader2, Thermometer, CloudRain, SunDim } from 'lucide-react';

interface Rule { id: string; crop: string; metric: string; op: string; value: number; consecutiveDays: number; severity: string; stageDays?: number[] }
interface Trigger { _id: string; ruleId: string; crop?: string; windowStart: string; windowEnd: string; days: number; threshold: string; observed: { day: string; value: number }[]; severity: string; verifyCode: string; indicativeReliefInr: number; payout: { status: string; amountInr?: number; ref?: string } }
const ICON: Record<string, typeof Thermometer> = { tmax: Thermometer, rain: CloudRain, radiationRatio: SunDim };

/** Parametric climate relief: automatic, verified triggers from farm weather — no claim forms. */
export default function ClimatePage() {
    const { t, num, date } = useI18n();
    const [d, setD] = useState<{ triggers: Trigger[]; rules: Rule[] } | null>(null);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);
    const load = useCallback(() => climateAPI.mine().then((r) => setD(r.data.data)).catch(() => { }), []);
    useEffect(() => { load(); }, [load]);
    const check = async () => {
        setBusy(true); setMsg(null);
        try { const r = await climateAPI.check(); setMsg(r.data.data.created ? t('ct.created', { n: r.data.data.created }) : t('ct.none')); load(); }
        catch (e) { setMsg(apiError(e)); } finally { setBusy(false); }
    };
    return (
        <div>
            <Navbar title={t('nav.climate')} subtitle={t('ct.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="card" style={{ fontSize: '0.8125rem', background: 'var(--color-solar-50)' }}>⚡ {t('ct.how')}</div>
                <div className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <div style={{ fontWeight: 700 }}>{t('ct.rules')}</div>
                        <button className="btn-secondary" onClick={check} disabled={busy} style={{ fontSize: '0.8125rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {t('ct.checkNow')}</button>
                    </div>
                    {msg && <div style={{ fontSize: '0.8125rem', color: 'var(--color-green-700)', marginBottom: '0.5rem' }}>{msg}</div>}
                    {d?.rules.map((r) => { const I = ICON[r.metric] || CloudLightning; return (
                        <div key={r.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.8125rem', padding: '0.35rem 0', borderBottom: '1px dashed var(--color-gray-200)' }}>
                            <I size={15} color="var(--color-solar-700)" />
                            <span style={{ flex: 1 }}>{t('ct.rule.' + r.id)}{r.crop !== '*' ? ` · ${t('crop.' + r.crop)}${r.stageDays ? ` (${t('ct.days', { a: r.stageDays[0], b: r.stageDays[1] })})` : ''}` : ''}</span>
                            <span style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{r.metric} {r.op} {r.value} × {r.consecutiveDays}d</span>
                        </div>
                    ); })}
                </div>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('ct.mine')}</div>
                    {!d?.triggers.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('ct.noneYet')}</div>}
                    {d?.triggers.map((x) => (
                        <div key={x._id} style={{ padding: '0.75rem 0', borderBottom: '1px solid var(--color-gray-100)' }}>
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <CloudLightning size={16} color={x.severity === 'high' ? 'var(--color-red-600)' : 'var(--color-solar-600)'} />
                                <b style={{ fontSize: '0.875rem' }}>{t('ct.rule.' + x.ruleId)}</b>
                                <span style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{date(x.windowStart)} → {date(x.windowEnd)} · {x.days} {t('common.days')}</span>
                                <span style={{ marginLeft: 'auto', fontSize: '0.6875rem', fontWeight: 700, color: x.payout.status === 'paid' ? 'var(--color-green-700)' : 'var(--color-solar-700)' }}>{t('ct.pay.' + x.payout.status)}{x.payout.amountInr ? ` · ₹${num(x.payout.amountInr)}` : ''}</span>
                            </div>
                            <div style={{ display: 'flex', gap: '3px', alignItems: 'flex-end', height: 40, margin: '0.5rem 0' }}>
                                {x.observed.map((o) => { const max = Math.max(...x.observed.map((y) => y.value)); return <div key={o.day} title={`${o.day}: ${o.value}`} style={{ flex: 1, height: `${Math.max(8, (o.value / max) * 100)}%`, background: x.severity === 'high' ? '#fca5a5' : '#fcd34d', borderRadius: 2 }} />; })}
                            </div>
                            <div style={{ fontSize: '0.75rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                                <span>{x.threshold}</span>
                                <span>{t('ct.relief', { inr: num(x.indicativeReliefInr) })}</span>
                                <Link href={`/v/${x.verifyCode}`} style={{ color: 'var(--color-green-700)', fontWeight: 600 }}><ShieldCheck size={12} /> {x.verifyCode}</Link>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
