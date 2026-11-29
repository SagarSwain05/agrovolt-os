'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { passportAPI, mandiAPI, downloadFile, apiError } from '@/lib/api';
import { Stamp, FileDown, ShieldCheck, Loader2, Plus, Trash2 } from 'lucide-react';

const TYPES = ['wheat', 'soybean', 'chickpea', 'maize', 'rice', 'garlic', 'onion', 'tomato', 'turmeric', 'spices', 'namkeen', 'textile', 'handloom', 'auto_part', 'pharma_pack', 'other'];
interface Batch { _id: string; productName: string; productType: string; quantity: number; unit: string; verifyCode: string; createdAt: string; emissions: { perKg: number; perTonne: number; benchmarkPerKg: number; reductionPct: number; renewableSharePct: number | null } }

/** Farm-to-export Low-Carbon Green Passport for any batch (grain, spice, namkeen, textile, auto part…). */
export default function PassportPage() {
    const { t, num, date } = useI18n();
    const { user } = useAuth();
    const [list, setList] = useState<Batch[]>([]);
    const [certs, setCerts] = useState<{ verifyCode: string; commodity: string; grade: string }[]>([]);
    const [f, setF] = useState({ productType: user?.role === 'msme' ? 'namkeen' : 'wheat', productName: '', hsCode: '', quantity: '', unit: 'kg', massKg: '', qualityCode: '', autoP2P: true, gridKwh: '', solarOwnKwh: '', dieselL: '', lpgKg: '', nitrogenKg: '', packagingPlasticKg: '' });
    const [legs, setLegs] = useState<{ mode: string; km: string; tonnes: string }[]>([{ mode: 'road', km: '', tonnes: '' }]);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const load = useCallback(() => passportAPI.list().then((r) => setList(r.data.data)).catch(() => { }), []);
    useEffect(() => { load(); mandiAPI.grades().then((r) => setCerts(r.data.data.filter((g: { verifyCode?: string }) => g.verifyCode))).catch(() => { }); }, [load]);
    const n = (v: string) => (v === '' ? undefined : Number(v));
    const create = async () => {
        setBusy(true); setErr(null);
        try {
            await passportAPI.create({
                productType: f.productType, productName: f.productName, hsCode: f.hsCode || undefined, quantity: Number(f.quantity), unit: f.unit, massKg: n(f.massKg), qualityCode: f.qualityCode || undefined, autoP2P: f.autoP2P,
                inputs: { gridKwh: n(f.gridKwh), solarOwnKwh: n(f.solarOwnKwh), dieselL: n(f.dieselL), lpgKg: n(f.lpgKg), nitrogenKg: n(f.nitrogenKg), packagingPlasticKg: n(f.packagingPlasticKg), transport: legs.filter((l) => Number(l.km) > 0).map((l) => ({ mode: l.mode, km: Number(l.km), tonnes: Number(l.tonnes) })) },
            });
            setF({ ...f, productName: '', quantity: '' }); load();
        } catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };
    const inp = (k: keyof typeof f, label: string, type = 'number') => <div><label className="label">{label}</label><input className="input" type={type} value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>;
    return (
        <div>
            <Navbar title={t('nav.passport')} subtitle={t('gp.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.75rem', display: 'flex', gap: '0.35rem', alignItems: 'center' }}><Plus size={16} /> {t('gp.new')}</div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div><label className="label">{t('gp.type')}</label><select className="select" value={f.productType} onChange={(e) => setF({ ...f, productType: e.target.value })}>{TYPES.map((x) => <option key={x} value={x}>{t('gp.t.' + x)}</option>)}</select></div>
                        {inp('productName', t('gp.name'), 'text')}
                        {inp('quantity', t('gp.qty'))}
                        <div><label className="label">{t('gp.unit')}</label><select className="select" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{['kg', 'qtl', 't', 'pcs', 'm'].map((x) => <option key={x}>{x}</option>)}</select></div>
                        {['pcs', 'm'].includes(f.unit) && inp('massKg', t('gp.mass'))}
                        {inp('hsCode', 'HS code', 'text')}
                        <div><label className="label">{t('gp.quality')}</label><select className="select" value={f.qualityCode} onChange={(e) => setF({ ...f, qualityCode: e.target.value })}><option value="">—</option>{certs.map((c) => <option key={c.verifyCode} value={c.verifyCode}>{c.verifyCode} · {c.commodity} {c.grade}</option>)}</select></div>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', margin: '0.875rem 0 0.5rem' }}>{t('gp.inputs')}</div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {inp('gridKwh', t('gp.grid'))}{inp('solarOwnKwh', t('gp.solarOwn'))}{inp('dieselL', t('gp.diesel'))}{inp('lpgKg', t('gp.lpg'))}{inp('nitrogenKg', t('gp.nitrogen'))}{inp('packagingPlasticKg', t('gp.plastic'))}
                        <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem', gridColumn: 'span 2' }}><input type="checkbox" checked={f.autoP2P} onChange={(e) => setF({ ...f, autoP2P: e.target.checked })} /> {t('gp.autoP2P')}</label>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', margin: '0.875rem 0 0.5rem' }}>{t('gp.transport')}</div>
                    {legs.map((l, i) => (
                        <div key={i} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.375rem' }}>
                            <select className="select" value={l.mode} onChange={(e) => setLegs(legs.map((x, j) => (j === i ? { ...x, mode: e.target.value } : x)))} style={{ width: 100 }}>{['road', 'rail', 'sea'].map((m) => <option key={m} value={m}>{t('gp.mode.' + m)}</option>)}</select>
                            <input className="input" type="number" placeholder="km" value={l.km} onChange={(e) => setLegs(legs.map((x, j) => (j === i ? { ...x, km: e.target.value } : x)))} />
                            <input className="input" type="number" placeholder={t('gp.tonnes')} value={l.tonnes} onChange={(e) => setLegs(legs.map((x, j) => (j === i ? { ...x, tonnes: e.target.value } : x)))} />
                            {legs.length > 1 && <button onClick={() => setLegs(legs.filter((_, j) => j !== i))} style={{ border: 'none', background: 'none', color: 'var(--color-gray-400)' }}><Trash2 size={14} /></button>}
                        </div>
                    ))}
                    {legs.length < 4 && <button className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={() => setLegs([...legs, { mode: 'sea', km: '', tonnes: '' }])}>+ {t('gp.leg')}</button>}
                    <div><button className="btn-primary" disabled={busy || !f.productName || !(Number(f.quantity) > 0)} onClick={create} style={{ marginTop: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Stamp size={14} />} {t('gp.issue')}</button></div>
                    {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{t('gp.scope')}</div>
                </div>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('gp.mine')}</div>
                    {!list.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {list.map((b) => (
                        <div key={b._id} style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', padding: '0.625rem 0', borderBottom: '1px solid var(--color-gray-100)' }}>
                            <div style={{ minWidth: 76, textAlign: 'center' }}><div style={{ fontWeight: 800, fontSize: '1rem', color: b.emissions.reductionPct >= 0 ? 'var(--color-green-700)' : 'var(--color-red-600)' }}>{b.emissions.perKg}</div><div style={{ fontSize: '0.5625rem', color: 'var(--color-gray-500)' }}>kg CO₂e/kg</div></div>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{b.productName} · {b.quantity} {b.unit}</div>
                                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{b.emissions.reductionPct >= 0 ? t('gp.below', { pct: b.emissions.reductionPct }) : t('gp.above', { pct: -b.emissions.reductionPct })} · {num(b.emissions.perTonne)} kg/t{b.emissions.renewableSharePct != null ? ` · ${t('gp.re', { pct: b.emissions.renewableSharePct })}` : ''} · {date(b.createdAt)}</div>
                            </div>
                            <Link href={`/v/${b.verifyCode}`} className="btn-secondary" style={{ fontSize: '0.75rem' }}><ShieldCheck size={13} /></Link>
                            <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={() => downloadFile(passportAPI.pdfPath(b._id), `AgroVolt-GreenPassport-${b.verifyCode}.pdf`)}><FileDown size={13} /></button>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
