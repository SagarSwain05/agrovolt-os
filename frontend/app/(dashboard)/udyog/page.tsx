'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import HabitLadder from '@/components/HabitLadder';
import { useI18n } from '@/lib/i18n';
import { udyogAPI, downloadFile, apiError } from '@/lib/api';
import { speak } from '@/lib/speech';
import { Factory, Landmark, FileDown, ShieldCheck, RefreshCw, ScanLine, Receipt, Plug, Stamp, Briefcase, FolderLock, Loader2, Volume2, CheckCircle2, HelpCircle, XCircle, Sparkles } from 'lucide-react';

interface Unit { name?: string; udyamNumber?: string; enterpriseType?: string; sector: string; cluster?: string; district?: string; state?: string; gstin?: string; iec?: string; newUnit: boolean; exporter: boolean; employees?: number; sanctionedLoadKw?: number; monthlyKwh?: number; tariffPerKwh?: number; solarKw?: number; annualExportFreightInr?: number; brandingBudgetInr?: number; projectCostInr?: number; efciInr?: number; termLoanInr?: number; infraCostInr?: number; ownerCategory?: string; autoFilledFrom: string[] }
interface Scheme { id: string; name: { en: string; hi: string; or: string }; agency: string; pct: number; capInr: number; basis: string; basisInr: number | null; estimatedInr: number | null; estimatedMaxInr?: number | null; pctMax?: number; years?: number; status: 'eligible' | 'needs_info' | 'not_eligible'; reasons: string[]; missingDocs: string[]; note?: string; extra?: { suggestedKw: number; annualSavingInr: number } }
interface Claim { id: string; code: string; scheme: { en: string }; estimatedInr: number; createdAt: string }
const SECTORS = ['namkeen_food', 'garments', 'handloom', 'auto_components', 'pharma', 'engineering', 'plastics', 'packaging', 'dal_mill', 'spice_processing', 'cold_storage', 'food_processing', 'other'];

/** UdyogSetu home for MSME owners: unit profile from documents, subsidy matches, claim packets and tools. */
export default function UdyogPage() {
    const { t, lang, num, date } = useI18n();
    const [unit, setUnit] = useState<Unit | null>(null);
    const [odop, setOdop] = useState<string | null>(null);
    const [m, setM] = useState<{ schemes: Scheme[]; totalEligibleInr: number; totalPotentialInr: number; annualBillInr: number } | null>(null);
    const [claims, setClaims] = useState<Claim[]>([]);
    const [edit, setEdit] = useState(false);
    const [explain, setExplain] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [err, setErr] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const [u, s, c] = await Promise.all([udyogAPI.unit(), udyogAPI.subsidies(), udyogAPI.claims()]);
            setUnit(u.data.data.unit); setOdop(u.data.data.odop); setM(s.data.data); setClaims(c.data.data);
        } catch (e) { setErr(apiError(e)); }
    }, []);
    useEffect(() => { load(); }, [load]);

    const save = async (patch: Partial<Unit>) => { try { await udyogAPI.updateUnit(patch); await load(); } catch (e) { setErr(apiError(e)); } };
    const L = (n: Scheme['name']) => n[lang] || n.en;
    const tools = [
        { href: '/documents', icon: FolderLock, label: 'nav.documents' }, { href: '/udyog/qc', icon: ScanLine, label: 'nav.qc' }, { href: '/udyog/invoices', icon: Receipt, label: 'nav.invoices' },
        { href: '/energy', icon: Plug, label: 'nav.energy' }, { href: '/passport', icon: Stamp, label: 'nav.passport' }, { href: '/hire', icon: Briefcase, label: 'nav.hire' },
    ];
    const icon = (s: Scheme['status']) => s === 'eligible' ? <CheckCircle2 size={16} color="var(--color-green-600)" /> : s === 'needs_info' ? <HelpCircle size={16} color="var(--color-solar-600)" /> : <XCircle size={16} color="var(--color-gray-400)" />;

    return (
        <div>
            <Navbar title={t('nav.udyog')} subtitle={t('ud.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <HabitLadder />
                {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem' }}>{err}</div>}
                <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                    {tools.map((x) => <Link key={x.href} href={x.href} className="card" style={{ padding: '0.75rem', textAlign: 'center', textDecoration: 'none', color: 'var(--color-gray-800)' }}><x.icon size={20} color="var(--color-green-700)" /><div style={{ fontSize: '0.6875rem', fontWeight: 600, marginTop: '0.25rem' }}>{t(x.label)}</div></Link>)}
                </div>
                {unit && (
                    <div className="card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div>
                                <div style={{ fontWeight: 800, fontSize: '1.0625rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><Factory size={18} /> {unit.name || t('ud.unnamed')}</div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{[unit.udyamNumber, unit.enterpriseType && t('ud.type.' + unit.enterpriseType), t('ud.sector.' + unit.sector), unit.district, odop && `ODOP: ${odop}`].filter(Boolean).join(' · ')}</div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{unit.gstin && `GSTIN ${unit.gstin} · `}{unit.sanctionedLoadKw ? `${unit.sanctionedLoadKw} kW · ` : ''}{unit.monthlyKwh ? `${num(unit.monthlyKwh)} kWh/${t('feas.month')} · ₹${unit.tariffPerKwh}/kWh` : ''}</div>
                                {unit.autoFilledFrom.length > 0 && <div style={{ fontSize: '0.6875rem', color: 'var(--color-green-700)', marginTop: '0.25rem' }}><Sparkles size={11} /> {t('ud.autoFrom', { docs: unit.autoFilledFrom.map((d) => t('doctype.' + d)).join(', ') })}</div>}
                            </div>
                            <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'flex-start' }}>
                                <button className="btn-secondary" style={sm} onClick={async () => { setBusy('auto'); await udyogAPI.autofill().catch(() => { }); await load(); setBusy(null); }}>{busy === 'auto' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} {t('ud.refresh')}</button>
                                <button className="btn-secondary" style={sm} onClick={() => setEdit(!edit)}>{t('ud.edit')}</button>
                            </div>
                        </div>
                        {!unit.udyamNumber && <div style={{ marginTop: '0.5rem', fontSize: '0.8125rem', background: 'var(--color-solar-50)', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-lg)' }}>📄 {t('ud.startDocs')} <Link href="/documents" style={{ fontWeight: 700, color: 'var(--color-green-700)' }}>{t('nav.documents')} →</Link></div>}
                        {edit && <UnitForm unit={unit} t={t} onSave={(p) => { save(p); setEdit(false); }} />}
                    </div>
                )}
                {m && (
                    <div className="card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div>
                                <div style={{ fontWeight: 700, display: 'flex', gap: '0.35rem', alignItems: 'center' }}><Landmark size={17} /> {t('ud.schemes')}</div>
                                <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--color-green-700)' }}>₹{num(m.totalEligibleInr)} <span style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--color-gray-500)' }}>{t('ud.readyNow')} · ₹{num(m.totalPotentialInr)} {t('ud.potential')}</span></div>
                            </div>
                            <button className="btn-secondary" style={sm} onClick={async () => { setBusy('ex'); try { const r = await udyogAPI.explain(); setExplain(r.data.data.text); if (r.data.data.text) speak(r.data.data.text, lang); } finally { setBusy(null); } }}>{busy === 'ex' ? <Loader2 size={13} className="animate-spin" /> : <Volume2 size={13} />} {t('ud.explain')}</button>
                        </div>
                        {explain && <div style={{ fontSize: '0.8125rem', background: 'var(--color-green-50)', padding: '0.625rem', borderRadius: 'var(--radius-lg)', margin: '0.5rem 0' }}>{explain}</div>}
                        {m.schemes.map((s) => (
                            <div key={s.id} style={{ display: 'flex', gap: '0.625rem', padding: '0.625rem 0', borderBottom: '1px solid var(--color-gray-100)', opacity: s.status === 'not_eligible' ? 0.6 : 1 }}>
                                {icon(s.status)}
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{L(s.name)}</div>
                                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{s.agency} · {s.pct ? `${s.pct}%${s.pctMax ? `–${s.pctMax}%` : ''}` : ''}{s.years ? ` × ${s.years} ${t('feas.yr')}` : ''}{s.capInr ? ` ${t('ud.upTo')} ₹${num(s.capInr)}` : ''}</div>
                                    {s.note && <div style={{ fontSize: '0.625rem', color: 'var(--color-gray-500)' }}>{s.note}</div>}
                                    {s.status !== 'eligible' && <div style={{ fontSize: '0.6875rem', color: s.status === 'not_eligible' ? 'var(--color-gray-500)' : 'var(--color-solar-700)' }}>{[...s.reasons.map((r) => t('ud.r.' + r.replace(/^need_/, 'need.'))), ...s.missingDocs.map((d) => t('ud.missing', { doc: t('doctype.' + (d === 'machinery_invoice' ? 'invoice' : d)) }))].join(' · ')}</div>}
                                    {s.extra && <div style={{ fontSize: '0.6875rem', color: 'var(--color-green-700)' }}>☀ {t('ud.solarHint', { kw: s.extra.suggestedKw, inr: num(s.extra.annualSavingInr) })}</div>}
                                </div>
                                <div style={{ textAlign: 'right' }}>
                                    {s.estimatedInr ? <div style={{ fontWeight: 700 }}>₹{num(s.estimatedInr)}{s.estimatedMaxInr ? `–${num(s.estimatedMaxInr)}` : ''}</div> : null}
                                    {s.status !== 'not_eligible' && <button className="btn-primary" style={{ ...sm, marginTop: '0.25rem' }} disabled={busy === s.id} onClick={async () => { setBusy(s.id); try { const c = await udyogAPI.claim(s.id); await downloadFile(udyogAPI.claimPdfPath(c.data.data.id), `AgroVolt-Claim-${c.data.data.code}.pdf`); load(); } catch (e) { setErr(apiError(e)); } finally { setBusy(null); } }}>{busy === s.id ? <Loader2 size={12} className="animate-spin" /> : <FileDown size={12} />} {t('ud.claim')}</button>}
                                </div>
                            </div>
                        ))}
                        <div style={{ fontSize: '0.6875rem', marginTop: '0.5rem', padding: '0.4rem 0.6rem', borderRadius: 6, background: 'var(--color-solar-50)', color: 'var(--color-solar-700)', fontWeight: 600 }}>⚠ {t('common.indicative')}</div>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.25rem' }}>{t('ud.disclaimer')}</div>
                    </div>
                )}
                {claims.length > 0 && (
                    <div className="card">
                        <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('ud.myClaims')}</div>
                        {claims.map((c) => (
                            <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.4rem 0', borderBottom: '1px dashed var(--color-gray-200)', fontSize: '0.8125rem' }}>
                                <span style={{ flex: 1 }}>{c.scheme.en} · ₹{num(c.estimatedInr)} · {date(c.createdAt)}</span>
                                <Link href={`/v/${c.code}`} className="btn-secondary" style={sm}><ShieldCheck size={12} /> {c.code}</Link>
                                <button className="btn-primary" style={sm} onClick={() => downloadFile(udyogAPI.claimPdfPath(c.id), `AgroVolt-Claim-${c.code}.pdf`)}><FileDown size={12} /></button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function UnitForm({ unit, t, onSave }: { unit: Unit; t: (k: string) => string; onSave: (p: Partial<Unit>) => void }) {
    const [f, setF] = useState<Partial<Unit>>({ ...unit });
    const n = (k: keyof Unit, label: string) => <div><label className="label">{label}</label><input className="input" type="number" value={(f[k] as number | undefined) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value === '' ? undefined : Number(e.target.value) })} /></div>;
    return (
        <div style={{ marginTop: '0.75rem' }}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <div><label className="label">{t('ud.name')}</label><input className="input" value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
                <div><label className="label">{t('ud.sectorL')}</label><select className="select" value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })}>{SECTORS.map((s) => <option key={s} value={s}>{t('ud.sector.' + s)}</option>)}</select></div>
                <div><label className="label">GSTIN</label><input className="input" value={f.gstin || ''} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} /></div>
                {n('employees', t('ud.employees'))}{n('sanctionedLoadKw', t('docf.sanctionedLoadKw'))}{n('monthlyKwh', t('ud.monthlyKwh'))}{n('solarKw', t('ud.solarKw'))}
                {n('annualExportFreightInr', t('ud.freight'))}{n('brandingBudgetInr', t('ud.branding'))}{n('projectCostInr', t('ud.project'))}
                {n('efciInr', t('ud.efci'))}{n('termLoanInr', t('ud.termLoan'))}{n('infraCostInr', t('ud.infra'))}
                <div><label className="label">{t('ud.ownerCat')}</label><select className="select" value={f.ownerCategory || 'general'} onChange={(e) => setF({ ...f, ownerCategory: e.target.value })}>{['general', 'women', 'scst'].map((c) => <option key={c} value={c}>{t('ud.cat.' + c)}</option>)}</select></div>
                <label style={{ fontSize: '0.75rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}><span><input type="checkbox" checked={!!f.newUnit} onChange={(e) => setF({ ...f, newUnit: e.target.checked })} /> {t('ud.newUnit')}</span><span><input type="checkbox" checked={!!f.exporter} onChange={(e) => setF({ ...f, exporter: e.target.checked })} /> {t('ud.exporter')}</span></label>
            </div>
            <button className="btn-primary" style={{ marginTop: '0.5rem', fontSize: '0.8125rem' }} onClick={() => onSave(f)}>{t('common.save')}</button>
        </div>
    );
}
const sm: React.CSSProperties = { fontSize: '0.6875rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.3rem 0.6rem' };
