'use client';

import IntegrationBadge from '@/components/IntegrationBadge';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import DocCapture from '@/components/DocCapture';
import { useAuth } from '@/lib/auth';
import { useFarm } from '@/lib/farm';
import { useI18n } from '@/lib/i18n';
import { feasibilityAPI, docAPI, farmAPI, downloadFile, apiError, type FeasibilityInput } from '@/lib/api';
import { speak } from '@/lib/speech';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import {
    Calculator, IdCard, MapPinned, Droplets, Sun, Sprout, FileDown, ShieldCheck, Loader2, CheckCircle2, AlertTriangle,
    Crosshair, Volume2, Award, Recycle,
} from 'lucide-react';

interface Option {
    id: string; title: string; component: string; agency: string; schemeId: string;
    sizing: { pumpHp?: number; pvKw?: number; capacityKw?: number; headM?: number; dailyWaterM3?: number };
    capexInr: number; subsidyPct: number; subsidyInr: number; farmerShareInr: number; loanInr: number; emiInr: number;
    registrationFeeInr?: number; warrantyYears?: number;
    annual: { savingsInr?: number; saleInr?: number; dieselSavedL?: number; energyKwh?: number; surplusKwh?: number; carbonInr?: number; co2AvoidedT?: number; cropDeltaVsOpenInr?: number };
    paybackYears: number | null; irrPct: number | null; npvInr: number; eligible: boolean | null; reasons: string[]; documents: string[]; url?: string; poolAcresNeeded?: number;
}
interface Crop { name: string; hi: string; seasons: string[]; shade: string; relYieldPct: number; yieldQtlPerAcre: number; profitPerAcre: number; openFieldProfitPerAcre: number; waterSavedPct: number }
interface Result {
    pack: { id: string; name: string; agroClimate: string };
    input: { areaAcres: number; soilType: string; district?: string; state?: string };
    solar: { kwhPerKwpYear: number; monthlyKwhPerKwp: number[]; source: string; tiltDeg: number };
    geometry: { gcr: number; lightFractionAnnual: number; monthlyLight: number[]; pitchM: number; heightM: number; minPitchNoShadingM: number };
    options: Option[]; recommended: string;
    crops: { season: string; lightFraction: number; bySeason: Record<string, Crop[]> };
    washWater: { panelAreaM2: number; washesPerYear: number; litresPerWash: number; recoverableLitresPerYear: number; irrigationMmEquivalent: number; outputRestoredPerWashPct: number; method: string };
    assumptions: string[];
}
interface Land { _id: string; khasraNumbers: string[]; ownerNames: string[]; village?: string; tehsil?: string; district?: string; areaAcres?: number; landType: string; plot?: { latitude: number; longitude: number; source: string } }
interface DprRow { id: string; code: string; createdAt: string; option: string; farmerShareInr: number }

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

function FeasibilityPage() {
    const { t, num, lang, date } = useI18n();
    const { user, updateUser } = useAuth();
    const { farm, refresh } = useFarm();
    const params = useSearchParams();
    const [agri, setAgri] = useState('');
    const [agriMsg, setAgriMsg] = useState('');
    const [lands, setLands] = useState<Land[]>([]);
    const [showLand, setShowLand] = useState(false);
    const [inp, setInp] = useState<FeasibilityInput>({ areaAcres: undefined, pump: { source: 'diesel', hp: 5, headM: 30 }, category: '' });
    const [res, setRes] = useState<Result | null>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [dprs, setDprs] = useState<DprRow[]>([]);
    const [making, setMaking] = useState<string | null>(null);

    useEffect(() => { setAgri(user?.agristackId || ''); }, [user?.agristackId]);
    useEffect(() => {
        if (!farm) return;
        const acres = Number(params.get('acres')) || farm.farmSize;
        const p = (farm as unknown as { pump?: FeasibilityInput['pump'] }).pump;
        setInp((s) => ({ ...s, areaAcres: acres, pump: p?.source ? { source: p.source, hp: p.hp || 5, headM: p.headM || 30 } : s.pump }));
    }, [farm, params]);

    const loadLands = useCallback(() => docAPI.lands().then((r) => setLands(r.data.data)).catch(() => { }), []);
    const loadDprs = useCallback(() => feasibilityAPI.listDpr().then((r) => setDprs(r.data.data)).catch(() => { }), []);
    useEffect(() => { loadLands(); loadDprs(); }, [loadLands, loadDprs]);

    const run = useCallback(async (b: FeasibilityInput) => {
        setBusy(true); setErr(null);
        try { const r = await feasibilityAPI.assess({ ...b, savePump: true }); setRes(r.data.data); try { localStorage.setItem('agrovolt_feasibility', JSON.stringify(r.data.data)); } catch { /* full */ } } catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    }, []);
    // Auto-run once the farm is known
    useEffect(() => { if (farm && inp.areaAcres && !res && !busy) run(inp); }, [farm, inp, res, busy, run]);

    const saveAgri = async () => {
        setAgriMsg('');
        try { const r = await farmAPI.updateMe({ agristackId: agri }); updateUser({ agristackId: r.data.data.agristackId, agristackVerified: r.data.data.agristackVerified }); setAgriMsg(t('common.saved')); }
        catch (e) { setAgriMsg(apiError(e)); }
    };

    const gpsPlot = (land: Land) => {
        navigator.geolocation?.getCurrentPosition(async (p) => {
            await docAPI.setPlot(land._id, { latitude: p.coords.latitude, longitude: p.coords.longitude, source: 'gps', applyToFarm: true });
            loadLands(); refresh();
        }, () => alert(t('settings.gpsDenied')), { enableHighAccuracy: true, timeout: 15000 });
    };

    const makeDpr = async (optionId: string) => {
        setMaking(optionId); setErr(null);
        try {
            const r = await feasibilityAPI.createDpr({ ...inp, optionId });
            await loadDprs();
            await downloadFile(feasibilityAPI.dprPdfPath(r.data.data.id), `AgroVolt-DPR-${r.data.data.code}.pdf`);
        } catch (e) { setErr(apiError(e)); } finally { setMaking(null); }
    };

    const rec = res?.options.find((o) => o.id === res.recommended);
    const say = () => {
        if (!rec || !res) return;
        speak(t('feas.say', { acres: num(res.input.areaAcres, 1), title: rec.title, cost: num(rec.capexInr), pct: rec.subsidyPct, share: num(rec.farmerShareInr), save: num(rec.annual.savingsInr ?? rec.annual.saleInr), years: rec.paybackYears ?? '—' }), lang);
    };

    return (
        <div>
            <Navbar title={t('nav.feasibility')} subtitle={t('feas.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* Step 1 — identity & land */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="card">
                        <h2 style={h2}><IdCard size={18} /> {t('feas.step1')} <IntegrationBadge k="agristack" /></h2>
                        <p style={sub}>{t('feas.agristackSub')}</p>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <input className="input" value={agri} onChange={(e) => setAgri(e.target.value.toUpperCase())} placeholder={t('feas.agristackPh')} />
                            <button className="btn-secondary" onClick={saveAgri}>{t('common.save')}</button>
                        </div>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.375rem' }}>
                            {user?.agristackId ? t('feas.agristackState.' + (user.agristackVerified || 'self_declared')) : t('feas.agristackOptional')} {agriMsg && `· ${agriMsg}`}
                        </div>
                    </div>
                    <div className="card">
                        <h2 style={h2}><MapPinned size={18} /> {t('feas.step2')}</h2>
                        <p style={sub}>{t('feas.landSub')}</p>
                        {lands.map((l) => (
                            <div key={l._id} style={landRow}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{t('feas.khasra')} {l.khasraNumbers.join(', ')} · {num(l.areaAcres, 2)} {t('feas.acre')}</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{l.ownerNames.join(', ')} · {[l.village, l.tehsil, l.district].filter(Boolean).join(', ')} · {t('feas.landType.' + l.landType)}</div>
                                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{l.plot ? `📍 ${l.plot.latitude.toFixed(4)}, ${l.plot.longitude.toFixed(4)} (${t('feas.plotSrc.' + l.plot.source)})` : t('feas.noPlot')}</div>
                                </div>
                                <button className="btn-secondary" onClick={() => gpsPlot(l)} title={t('feas.useGpsPlot')} style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}><Crosshair size={13} /> GPS</button>
                            </div>
                        ))}
                        {!showLand ? (
                            <button className="btn-primary" onClick={() => setShowLand(true)} style={{ fontSize: '0.8125rem' }}>{lands.length ? t('feas.addAnother') : t('feas.addLand')}</button>
                        ) : (
                            <DocCapture type="khasra" applyToFarm onConfirmed={() => { setShowLand(false); loadLands(); refresh().then(() => setRes(null)); }} />
                        )}
                    </div>
                </div>

                {/* Step 3 — inputs */}
                <div className="card">
                    <h2 style={h2}><Calculator size={18} /> {t('feas.step3')}</h2>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                        <div><label className="label">{t('feas.area')}</label><input className="input" type="number" min="0.1" step="0.1" value={inp.areaAcres ?? ''} onChange={(e) => setInp({ ...inp, areaAcres: Number(e.target.value) })} /></div>
                        <div>
                            <label className="label">{t('feas.pumpNow')}</label>
                            <select className="select" value={inp.pump?.source} onChange={(e) => setInp({ ...inp, pump: { ...inp.pump!, source: e.target.value as 'diesel' } })}>
                                {['diesel', 'grid', 'solar', 'none'].map((s) => <option key={s} value={s}>{t('feas.pump.' + s)}</option>)}
                            </select>
                        </div>
                        <div><label className="label">{t('feas.hp')}</label><input className="input" type="number" min="1" max="10" step="0.5" value={inp.pump?.hp ?? ''} onChange={(e) => setInp({ ...inp, pump: { ...inp.pump!, hp: Number(e.target.value) } })} /></div>
                        <div><label className="label">{t('feas.head')}</label><input className="input" type="number" min="5" max="150" value={inp.pump?.headM ?? ''} onChange={(e) => setInp({ ...inp, pump: { ...inp.pump!, headM: Number(e.target.value) } })} /></div>
                        <div>
                            <label className="label">{t('subsidy.q.category')}</label>
                            <select className="select" value={inp.category} onChange={(e) => setInp({ ...inp, category: e.target.value })}>
                                <option value="">{t('subsidy.notSure')}</option>
                                {['marginal', 'small', 'scst', 'other'].map((c) => <option key={c} value={c}>{t('subsidy.cat.' + c)}</option>)}
                            </select>
                        </div>
                    </div>
                    <button className="btn-primary" style={{ marginTop: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }} onClick={() => run(inp)} disabled={busy}>
                        {busy ? <Loader2 size={15} className="animate-spin" /> : <Calculator size={15} />} {t('feas.calculate')}
                    </button>
                    {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
                </div>

                {res && (
                    <>
                        {/* Recommended */}
                        {rec && (
                            <div className="card" style={{ borderLeft: '4px solid var(--color-green-600)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <div>
                                        <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-green-700)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'flex', alignItems: 'center', gap: '0.3rem' }}><Award size={13} /> {t('feas.recommended')} · {res.pack.name}</div>
                                        <div style={{ fontSize: '1.125rem', fontWeight: 700, marginTop: '0.25rem' }}>{rec.title}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{rec.agency} · <span style={{ color: 'var(--color-solar-700)', fontWeight: 600 }}>{t('common.indicative')}</span></div>
                                    </div>
                                    <button className="btn-secondary" onClick={say} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8125rem' }}><Volume2 size={14} /> {t('feas.listen')}</button>
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-3" style={{ marginTop: '0.875rem' }}>
                                    <Stat label={t('feas.cost')} value={`₹${num(rec.capexInr)}`} />
                                    <Stat label={t('feas.subsidy')} value={`₹${num(rec.subsidyInr)}`} hint={`${rec.subsidyPct}%`} good />
                                    <Stat label={t('feas.youPay')} value={`₹${num(rec.farmerShareInr)}`} />
                                    <Stat label={t('feas.yearly')} value={`₹${num(rec.annual.savingsInr ?? rec.annual.saleInr)}`} good />
                                    <Stat label={t('feas.payback')} value={rec.paybackYears ? t('feas.years', { n: rec.paybackYears }) : '—'} />
                                </div>
                            </div>
                        )}

                        {/* All options */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            {res.options.map((o) => (
                                <div key={o.id} className="card" style={{ opacity: o.eligible === false ? 0.85 : 1 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                                        <div style={{ fontWeight: 700, fontSize: '0.875rem' }}>{o.title}</div>
                                        <span style={badge(o.eligible)}>{o.eligible === false ? t('feas.notEligible') : o.eligible ? t('feas.eligible') : t('feas.check')}</span>
                                    </div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', margin: '0.25rem 0 0.625rem' }}>
                                        {o.sizing.pumpHp ? `${o.sizing.pumpHp} HP · ${o.sizing.pvKw} kWp` : `${num(o.sizing.capacityKw, 1)} kW`}{o.sizing.dailyWaterM3 ? ` · ${num(o.sizing.dailyWaterM3)} m³/${t('feas.day')}` : ''}
                                    </div>
                                    <Row k={t('feas.cost')} v={`₹${num(o.capexInr)}`} />
                                    <Row k={t('feas.subsidy')} v={`₹${num(o.subsidyInr)} (${o.subsidyPct}%)`} />
                                    <Row k={t('feas.youPay')} v={`₹${num(o.farmerShareInr)}`} />
                                    {o.loanInr > 0 && <Row k={t('feas.emi')} v={`₹${num(o.emiInr)}/${t('feas.month')}`} />}
                                    {o.annual.dieselSavedL ? <Row k={t('feas.diesel')} v={`${num(o.annual.dieselSavedL)} L`} /> : null}
                                    {o.annual.energyKwh ? <Row k={t('feas.energy')} v={`${num(o.annual.energyKwh)} kWh`} /> : null}
                                    <Row k={t('feas.yearly')} v={`₹${num(o.annual.savingsInr ?? o.annual.saleInr)}`} />
                                    <Row k={t('feas.payback')} v={o.paybackYears ? t('feas.years', { n: o.paybackYears }) : '—'} />
                                    {o.registrationFeeInr ? <Row k={t('feas.regFee')} v={`₹${num(o.registrationFeeInr)} (${t('feas.refundable')})`} /> : null}
                                    {o.warrantyYears ? <Row k={t('feas.warranty')} v={t('feas.years', { n: o.warrantyYears })} /> : null}
                                    <Row k="CO₂" v={`${num(o.annual.co2AvoidedT, 1)} t/${t('feas.yr')}`} />
                                    {o.reasons.filter(Boolean).map((r, i) => <div key={i} style={{ fontSize: '0.6875rem', color: o.eligible === false ? 'var(--color-red-600)' : 'var(--color-gray-500)', marginTop: '0.375rem', display: 'flex', gap: '0.25rem' }}>{o.eligible === false && <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} />}{r}</div>)}
                                    <button className="btn-primary" onClick={() => makeDpr(o.id)} disabled={!!making} style={{ marginTop: '0.75rem', width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', fontSize: '0.8125rem' }}>
                                        {making === o.id ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />} {t('feas.makeDpr')}
                                    </button>
                                </div>
                            ))}
                        </div>

                        {/* Solar & shadow */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div className="card">
                                <h2 style={h2}><Sun size={18} /> {t('feas.solarRes')}</h2>
                                <p style={sub}>{t('feas.solarResSub', { kwh: num(res.solar.kwhPerKwpYear), tilt: res.solar.tiltDeg })}</p>
                                <div style={{ height: 170 }}>
                                    <ResponsiveContainer><BarChart data={res.solar.monthlyKwhPerKwp.map((v, i) => ({ m: MONTHS[i], v }))}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="m" fontSize={11} /><YAxis fontSize={11} width={32} /><Tooltip formatter={(v) => [`${v} kWh/kWp`, '']} /><Bar dataKey="v" fill="#059669" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
                                </div>
                                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{res.solar.source}</div>
                            </div>
                            <div className="card">
                                <h2 style={h2}><Sun size={18} /> {t('feas.shadow')}</h2>
                                <p style={sub}>{t('feas.shadowSub', { pct: Math.round(res.geometry.lightFractionAnnual * 100), pitch: res.geometry.pitchM, h: res.geometry.heightM, gcr: res.geometry.gcr })}</p>
                                <div style={{ height: 170 }}>
                                    <ResponsiveContainer><BarChart data={res.geometry.monthlyLight.map((v, i) => ({ m: MONTHS[i], v: Math.round(v * 100) }))}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="m" fontSize={11} /><YAxis fontSize={11} width={32} domain={[0, 100]} /><Tooltip formatter={(v) => [`${v}%`, t('feas.lightAtCrop')]} /><Bar dataKey="v" fill="#f59e0b" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
                                </div>
                                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{t('feas.minPitch', { m: res.geometry.minPitchNoShadingM })}</div>
                            </div>
                        </div>

                        {/* Crop plan */}
                        <div className="card">
                            <h2 style={h2}><Sprout size={18} /> {t('feas.cropPlan')}</h2>
                            <p style={sub}>{t('feas.cropPlanSub', { soil: t('soil.' + res.input.soilType), pct: Math.round(res.crops.lightFraction * 100) })}</p>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {(['kharif', 'rabi', 'zaid'] as const).map((s) => (
                                    <div key={s} style={{ background: s === res.crops.season ? 'var(--color-green-50)' : 'var(--color-gray-50)', borderRadius: 'var(--radius-lg)', padding: '0.75rem' }}>
                                        <div style={{ fontWeight: 700, fontSize: '0.8125rem', marginBottom: '0.375rem' }}>{t('season.' + s)}{s === res.crops.season ? ` · ${t('feas.now')}` : ''}</div>
                                        {(res.crops.bySeason[s] || []).map((c) => (
                                            <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '0.25rem 0', borderBottom: '1px solid var(--color-gray-200)' }}>
                                                <span>{lang === 'hi' ? c.hi || c.name : t('crop.' + c.name)} <span style={{ color: 'var(--color-gray-500)' }}>· {c.relYieldPct}%</span></span>
                                                <b>₹{num(c.profitPerAcre)}</b>
                                            </div>
                                        ))}
                                    </div>
                                ))}
                            </div>
                            <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{t('feas.cropNote')}</div>
                        </div>

                        {/* Wash water */}
                        <div className="card">
                            <h2 style={h2}><Recycle size={18} /> {t('feas.wash')}</h2>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <Stat label={t('feas.washes')} value={String(res.washWater.washesPerYear)} />
                                <Stat label={t('feas.perWash')} value={`${num(res.washWater.litresPerWash)} L`} />
                                <Stat label={t('feas.recover')} value={`${num(res.washWater.recoverableLitresPerYear)} L`} good />
                                <Stat label={t('feas.restored')} value={`+${res.washWater.outputRestoredPerWashPct}%`} />
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-600)', marginTop: '0.625rem', display: 'flex', gap: '0.35rem' }}><Droplets size={14} style={{ flexShrink: 0 }} /> {t('feas.washHow')}</div>
                        </div>
                    </>
                )}

                {/* DPRs */}
                <div className="card">
                    <h2 style={h2}><ShieldCheck size={18} /> {t('feas.myDprs')}</h2>
                    {!dprs.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('feas.noDprs')}</div>}
                    {dprs.map((d) => (
                        <div key={d.id} style={landRow}>
                            <CheckCircle2 size={16} color="var(--color-green-600)" />
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{d.option}</div>
                                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{d.code} · {date(d.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })} · {t('feas.youPay')} ₹{num(d.farmerShareInr)}</div>
                            </div>
                            <Link href={`/v/${d.code}`} className="btn-secondary" style={{ fontSize: '0.75rem' }}>{t('feas.verify')}</Link>
                            <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={() => downloadFile(feasibilityAPI.dprPdfPath(d.id), `AgroVolt-DPR-${d.code}.pdf`)}><FileDown size={13} /></button>
                        </div>
                    ))}
                    <div style={{ fontSize: '0.6875rem', marginTop: '0.5rem', padding: '0.4rem 0.6rem', borderRadius: 6, background: 'var(--color-solar-50)', color: 'var(--color-solar-700)', fontWeight: 600 }}>⚠ {t('common.indicative')}</div>
                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.25rem' }}>{t('feas.disclaimer')}</div>
                </div>
            </div>
        </div>
    );
}

export default function FeasibilityRoute() {
    return <Suspense fallback={null}><FeasibilityPage /></Suspense>;
}

function Stat({ label, value, hint, good }: { label: string; value: string; hint?: string; good?: boolean }) {
    return (
        <div style={{ background: 'var(--color-gray-50)', borderRadius: 'var(--radius-lg)', padding: '0.625rem 0.75rem' }}>
            <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{label}</div>
            <div style={{ fontSize: '1rem', fontWeight: 700, color: good ? 'var(--color-green-700)' : 'var(--color-gray-900)' }}>{value} {hint && <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{hint}</span>}</div>
        </div>
    );
}
function Row({ k, v }: { k: string; v: string }) {
    return <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '0.2rem 0', borderBottom: '1px dashed var(--color-gray-200)' }}><span style={{ color: 'var(--color-gray-500)' }}>{k}</span><b>{v}</b></div>;
}
const badge = (e: boolean | null): React.CSSProperties => ({
    fontSize: '0.625rem', fontWeight: 700, padding: '0.15rem 0.45rem', borderRadius: '999px', whiteSpace: 'nowrap', height: 'fit-content',
    background: e === false ? 'var(--color-red-50)' : e ? 'var(--color-green-50)' : 'var(--color-solar-50)',
    color: e === false ? 'var(--color-red-600)' : e ? 'var(--color-green-700)' : 'var(--color-solar-700)',
});
const h2: React.CSSProperties = { fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' };
const sub: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--color-gray-500)', marginBottom: '0.75rem' };
const landRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0', borderBottom: '1px solid var(--color-gray-100)', marginBottom: '0.5rem' };
