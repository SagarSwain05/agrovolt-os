'use client';

import IntegrationBadge from '@/components/IntegrationBadge';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { dmrvAPI, apiError } from '@/lib/api';
import { Leaf, Hand, Fuel, Zap, ShieldCheck, Loader2 } from 'lucide-react';

interface W {
    balanceT: number; pricePerTInr: number; valueInr: number; verifiablePct: number; lifetimeT: number; batchedT: number; paidInr: number;
    breakdown: { grid: { tco2e: number; methodology: string }; diesel: { tco2e: number; methodology: string } };
    estimate: { feePct: number; grossInr: number; netInr: number; splits: { party: string; pct: number; amountInr: number }[] };
    payouts: { _id: string; batchCode: string; tco2e: number; grossInr: number; feeInr: number; netInr: number; status: string; upiRef?: string; splits: { party: string; amountInr: number }[] }[];
    partner: { name: string } | null; registryNote: string;
}

/** Tap-to-Earn dMRV wallet: live ₹ balance, methodology breakdown, transparent payouts. */
export default function CarbonDmrv() {
    const { t, num } = useI18n();
    const [w, setW] = useState<W | null>(null);
    const [msg, setMsg] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => { dmrvAPI.wallet().then((r) => setW(r.data.data)).catch(() => { }); }, []);
    if (!w) return null;
    const tap = async () => {
        setBusy(true); setMsg(null);
        try { const r = await dmrvAPI.tap(); setMsg(r.data.data.status === 'requested' ? t('dmrv.requested', { inr: num(r.data.data.estimate.netInr) }) : t('dmrv.linkPartner')); }
        catch (e) { setMsg(apiError(e)); } finally { setBusy(false); }
    };
    return (
        <div className="card" style={{ background: 'linear-gradient(135deg,#ecfdf5,#f0fdfa)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div>
                    <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-green-700)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><Leaf size={12} /> {t('dmrv.title')} <IntegrationBadge k="dmrv" /></div>
                    <div style={{ fontSize: '1.75rem', fontWeight: 800 }}>₹{num(w.valueInr)}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-600)' }}>{num(w.balanceT, 3)} tCO₂e × ₹{num(w.pricePerTInr)}/t · {t('dmrv.verifiable', { pct: w.verifiablePct })}</div>
                </div>
                <button className="btn-primary" onClick={tap} disabled={busy || !(w.balanceT > 0)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.75rem 1.25rem', fontSize: '0.9375rem' }}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Hand size={16} />} {t('dmrv.tap')}</button>
            </div>
            {msg && <div style={{ fontSize: '0.8125rem', marginTop: '0.5rem', color: 'var(--color-green-800)' }}>{msg}</div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3" style={{ marginTop: '0.875rem' }}>
                <div style={box}><Zap size={14} /> <b>{num(w.breakdown.grid.tco2e, 3)} t</b> {t('dmrv.grid')}<div style={meth}>{w.breakdown.grid.methodology}</div></div>
                <div style={box}><Fuel size={14} /> <b>{num(w.breakdown.diesel.tco2e, 3)} t</b> {t('dmrv.diesel')}<div style={meth}>{w.breakdown.diesel.methodology}</div></div>
            </div>
            <div style={{ fontSize: '0.75rem', marginTop: '0.75rem' }}>
                {t('dmrv.estimate', { gross: num(w.estimate.grossInr), fee: w.estimate.feePct, net: num(w.estimate.netInr) })}
                {w.estimate.splits?.length > 0 && ` · ${w.estimate.splits.map((s) => `${t('ten.role.' + (s.party === 'landowner' ? 'landowner' : 'cultivator'))} ${s.pct}%`).join(' / ')}`}
                {' · '}{w.partner ? t('dmrv.via', { name: w.partner.name }) : <Link href="/settings" style={{ color: 'var(--color-green-700)', fontWeight: 600 }}>{t('dmrv.linkPartner')}</Link>}
            </div>
            {w.payouts.length > 0 && (
                <div style={{ marginTop: '0.75rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.8125rem' }}>{t('dmrv.payouts')} · {t('dmrv.paid')} ₹{num(w.paidInr)}</div>
                    {w.payouts.map((p) => (
                        <div key={p._id} style={{ display: 'flex', gap: '0.5rem', fontSize: '0.75rem', padding: '0.35rem 0', borderBottom: '1px dashed var(--color-gray-200)', flexWrap: 'wrap' }}>
                            <Link href={`/v/${p.batchCode}`} style={{ color: 'var(--color-green-700)' }}><ShieldCheck size={11} /> {p.batchCode}</Link>
                            <span>{num(p.tco2e, 3)} t · ₹{num(p.grossInr)} − {t('dmrv.fee')} ₹{num(p.feeInr)} = <b>₹{num(p.netInr)}</b></span>
                            <span>{p.splits.map((s) => `${s.party} ₹${num(s.amountInr)}`).join(' · ')}</span>
                            <span style={{ marginLeft: 'auto', fontWeight: 700, color: p.status === 'paid' ? 'var(--color-green-700)' : 'var(--color-solar-700)' }}>{t('dmrv.st.' + p.status)}{p.upiRef ? ` · ${p.upiRef}` : ''}</span>
                        </div>
                    ))}
                </div>
            )}
            <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{t('dmrv.note')}</div>
        </div>
    );
}
const box: React.CSSProperties = { background: 'white', borderRadius: 'var(--radius-lg)', padding: '0.625rem', fontSize: '0.8125rem' };
const meth: React.CSSProperties = { fontSize: '0.625rem', color: 'var(--color-gray-500)', marginTop: '0.2rem' };
