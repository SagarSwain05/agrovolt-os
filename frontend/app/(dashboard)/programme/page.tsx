'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { dmrvAPI, climateAPI, apiError } from '@/lib/api';
import { Layers, CloudLightning, ShieldCheck, Loader2, Banknote } from 'lucide-react';

interface Batch { _id: string; code: string; period: { from: string; to: string }; pricePerTInr: number; feePct: number; status: string; totals: { tco2e: number; verifiableTco2e: number; grossInr: number; feeInr: number; netInr: number; members: number }; members: { name: string; tco2e: number; netInr: number }[]; createdAt: string }
interface Trig { _id: string; ruleId: string; windowStart: string; windowEnd: string; severity: string; verifyCode: string; indicativeReliefInr: number; payout: { status: string; amountInr?: number }; userId?: { name: string; phone?: string } }

/** Programme desk for FPOs, CSCs, EPCs and insurers: carbon batches and climate triggers of member farms. */
export default function ProgrammePage() {
    const { t, num, date } = useI18n();
    const { user } = useAuth();
    const [batches, setBatches] = useState<Batch[]>([]);
    const [trigs, setTrigs] = useState<Trig[]>([]);
    const [f, setF] = useState({ from: '', to: '', pricePerTInr: '1800', feePct: '10', buyer: '' });
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const load = useCallback(() => {
        if (user?.role !== 'insurer') dmrvAPI.batches().then((r) => setBatches(r.data.data)).catch(() => { });
        climateAPI.partner().then((r) => setTrigs(r.data.data)).catch(() => { });
    }, [user?.role]);
    useEffect(() => { load(); }, [load]);
    const run = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await fn(); load(); } catch (e) { setErr(apiError(e)); } finally { setBusy(false); } };

    return (
        <div>
            <Navbar title={t('nav.programme')} subtitle={t('prog.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem' }}>{err}</div>}
                {user?.role !== 'insurer' && (
                    <div className="card">
                        <div style={h}><Layers size={16} /> {t('prog.newBatch')}</div>
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                            <div><label className="label">{t('prog.from')}</label><input className="input" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>
                            <div><label className="label">{t('prog.to')}</label><input className="input" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></div>
                            <div><label className="label">₹ / tCO₂e</label><input className="input" type="number" value={f.pricePerTInr} onChange={(e) => setF({ ...f, pricePerTInr: e.target.value })} /></div>
                            <div><label className="label">{t('prog.fee')}</label><input className="input" type="number" min="0" max="25" value={f.feePct} onChange={(e) => setF({ ...f, feePct: e.target.value })} /></div>
                            <div><label className="label">{t('prog.buyer')}</label><input className="input" value={f.buyer} onChange={(e) => setF({ ...f, buyer: e.target.value })} /></div>
                        </div>
                        <button className="btn-primary" disabled={busy} style={{ marginTop: '0.5rem', fontSize: '0.8125rem' }} onClick={() => run(() => dmrvAPI.createBatch({ from: f.from || undefined, to: f.to || undefined, pricePerTInr: Number(f.pricePerTInr), feePct: Number(f.feePct), buyer: f.buyer || undefined }))}>{busy ? <Loader2 size={14} className="animate-spin" /> : t('prog.create')}</button>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.375rem' }}>{t('prog.batchNote')}</div>
                        {batches.map((b) => (
                            <div key={b._id} style={{ padding: '0.75rem 0', borderBottom: '1px solid var(--color-gray-100)' }}>
                                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                    <Link href={`/v/${b.code}`} style={{ fontWeight: 700, color: 'var(--color-green-700)' }}><ShieldCheck size={13} /> {b.code}</Link>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{b.period.from} → {b.period.to} · {b.totals.members} {t('prog.members')} · {num(b.totals.tco2e, 3)} t ({num(b.totals.verifiableTco2e, 3)} {t('prog.metered')})</span>
                                    <span style={{ marginLeft: 'auto', fontWeight: 700, fontSize: '0.75rem', color: b.status === 'paid' ? 'var(--color-green-700)' : 'var(--color-solar-700)' }}>{t('dmrv.st.' + (b.status === 'paid' ? 'paid' : 'pending'))}</span>
                                </div>
                                <div style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>₹{num(b.totals.grossInr)} − {t('dmrv.fee')} ₹{num(b.totals.feeInr)} = {t('prog.toFarmers')} <b>₹{num(b.totals.netInr)}</b> · {b.members.map((m) => `${m.name} ₹${num(m.netInr)}`).join(', ')}</div>
                                {b.status === 'issued' && <button className="btn-primary" style={{ marginTop: '0.375rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }} onClick={() => { const ref = prompt(t('prog.upi')); if (ref) run(() => dmrvAPI.payBatch(b._id, ref)); }}><Banknote size={13} /> {t('prog.markPaid')}</button>}
                            </div>
                        ))}
                    </div>
                )}
                <div className="card">
                    <div style={h}><CloudLightning size={16} /> {t('prog.triggers')}</div>
                    {!trigs.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {trigs.map((x) => (
                        <div key={x._id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', padding: '0.5rem 0', borderBottom: '1px solid var(--color-gray-100)', flexWrap: 'wrap', fontSize: '0.8125rem' }}>
                            <b>{x.userId?.name}</b><span>{t('ct.rule.' + x.ruleId)} · {date(x.windowStart)}–{date(x.windowEnd)}</span>
                            <Link href={`/v/${x.verifyCode}`} style={{ color: 'var(--color-green-700)' }}>{x.verifyCode}</Link>
                            <span style={{ color: 'var(--color-gray-500)' }}>{t('ct.relief', { inr: num(x.indicativeReliefInr) })}</span>
                            <span style={{ marginLeft: 'auto', fontWeight: 700 }}>{t('ct.pay.' + x.payout.status)}</span>
                            {x.payout.status !== 'paid' && <>
                                <button className="btn-secondary" style={{ fontSize: '0.6875rem' }} onClick={() => run(() => climateAPI.payout(x._id, { status: 'under_review' }))}>{t('ct.pay.under_review')}</button>
                                <button className="btn-primary" style={{ fontSize: '0.6875rem' }} onClick={() => { const a = Number(prompt(t('prog.amount'), String(x.indicativeReliefInr)) || 0); const ref = a > 0 ? prompt(t('prog.upi')) : null; if (a > 0 && ref) run(() => climateAPI.payout(x._id, { status: 'paid', amountInr: a, ref })); }}>{t('prog.payRelief')}</button>
                            </>}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
const h: React.CSSProperties = { fontWeight: 700, fontSize: '0.9375rem', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.625rem' };
