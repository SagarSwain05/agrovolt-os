'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import LensModes from '@/components/LensModes';
import { useI18n } from '@/lib/i18n';
import { lensAPI, mandiAPI, verifyCodeAPI, fileToBase64, tileImage, apiError, type LensImage, type LensMode } from '@/lib/api';
import { speak } from '@/lib/speech';
import { Camera, ImageUp, Loader2, Plane, SunMedium, Sprout, AlertTriangle, CheckCircle2, XCircle, Award, Volume2, ShieldCheck, RotateCcw } from 'lucide-react';

// Open-licensed aerial agrivoltaic photos for the drone demo (CC BY-SA 4.0, Tobi Kellner / Wikimedia Commons)
const DRONE_SAMPLES = [
    { src: '/samples/agrivoltaic-heggelbach-1.jpg', label: 'lens.sample1' },
    { src: '/samples/agrivoltaic-heggelbach-4.jpg', label: 'lens.sample2' },
    { src: '/samples/agrivoltaic-aerial-aasen.jpg', label: 'lens.sample3' },
];

const COMMODITIES = ['Wheat', 'Soybean', 'Chickpea', 'Maize', 'Garlic', 'Onion', 'Rice', 'Mustard'];
const QC_KINDS = ['fabric', 'seal_label', 'generic'];

interface PanelR { isSolarPanel: boolean; soilingPct: number; soilingType: string; hotspotSigns: boolean; crackSigns: boolean; shadingSigns: boolean; vegetationOvergrowth?: boolean; notes?: string; confidence: number }
interface CropR { cropVisible: boolean; cropName: string; stressSigns: string[]; pestSigns: string[]; diseaseSuspected: string; severity: string; confidence: number }
interface Result {
    mode: LensMode; scanId: string; gradeReportId?: string; summary?: string;
    panel?: PanelR; economics?: { energyLossPct: number; inrPerDay: number; action: 'ok' | 'clean' | 'inspect' }; crop?: CropR;
    commodity?: string; grade?: 'A' | 'FAQ' | 'B' | 'C' | null; needsRetake?: boolean; issues?: string[]; priceImpactPct?: number;
    metrics?: Record<string, number | string | boolean | string[]>; checks?: { metric: string; value: number | string; limit: number | string; ok: boolean }[];
    pass?: boolean; defects?: { type: string; severity: string; where?: string }[]; notes?: string;
}

function LensPage() {
    const { t, lang, num } = useI18n();
    const params = useSearchParams();
    const mode = (['dual', 'grain', 'qc'].includes(params.get('mode') || '') ? params.get('mode') : 'dual') as LensMode;
    const camRef = useRef<HTMLInputElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [commodity, setCommodity] = useState(params.get('crop') || 'Wheat');
    const [qcKind, setQcKind] = useState('seal_label');
    const [drone, setDrone] = useState(false);
    const [droneMeta, setDroneMeta] = useState({ operatorName: '', droneUin: '', altitudeM: '' });
    const [preview, setPreview] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [r, setR] = useState<Result | null>(null);
    const [qty, setQty] = useState('');
    const [cert, setCert] = useState<{ code: string; id: string } | null>(null);

    useEffect(() => { setR(null); setPreview(null); setCert(null); setErr(null); }, [mode]);

    const loadSample = async (src: string) => {
        try {
            const blob = await (await fetch(src)).blob();
            setDrone(true);
            setDroneMeta((m) => ({ ...m, operatorName: m.operatorName || 'Sample (Wikimedia Commons)', altitudeM: m.altitudeM || '40' }));
            await onFile(new File([blob], src.split('/').pop() || 'sample.jpg', { type: 'image/jpeg' }), true);
        } catch (e) { setErr(apiError(e)); }
    };

    const onFile = async (file?: File | null, forceDrone = false) => {
        if (!file) return;
        setErr(null); setR(null); setCert(null); setBusy(true);
        setPreview(URL.createObjectURL(file));
        try {
            const isDrone = forceDrone || drone;
            const images: LensImage[] = isDrone && mode !== 'grain' && mode !== 'qc' ? await tileImage(file) : [await fileToBase64(file, mode === 'grain' ? 2000 : 1600)];
            const loc = await new Promise<{ latitude: number; longitude: number } | undefined>((res) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => res({ latitude: p.coords.latitude, longitude: p.coords.longitude }), () => res(undefined), { timeout: 4000 }) : res(undefined));
            const out = await lensAPI.analyse(mode, {
                images, lang, location: loc,
                ...(mode === 'grain' ? { commodity } : {}), ...(mode === 'qc' ? { qcKind } : {}),
                ...(isDrone ? { drone: { ...droneMeta, operatorName: droneMeta.operatorName || (forceDrone ? 'Sample (Wikimedia Commons)' : undefined), altitudeM: Number(droneMeta.altitudeM) || (forceDrone ? 40 : undefined) } } : {}),
            });
            setR(out.data.data);
        } catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };

    const issue = async () => {
        if (!r?.gradeReportId) return;
        try { const c = await mandiAPI.certify(r.gradeReportId, Number(qty)); setCert({ code: c.data.data.code, id: r.gradeReportId }); } catch (e) { setErr(apiError(e)); }
    };

    const tip = t(`lens.tip.${mode}`);
    return (
        <div>
            <Navbar title={t('nav.lens')} subtitle={t('lens.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <LensModes />
                <div className="card">
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
                        {mode === 'grain' && (
                            <div><label className="label">{t('lens.commodity')}</label>
                                <select className="select" value={commodity} onChange={(e) => setCommodity(e.target.value)}>{COMMODITIES.map((c) => <option key={c} value={c}>{t('crop.' + c)}</option>)}</select></div>
                        )}
                        {mode === 'qc' && (
                            <div><label className="label">{t('lens.qcKind')}</label>
                                <select className="select" value={qcKind} onChange={(e) => setQcKind(e.target.value)}>{QC_KINDS.map((k) => <option key={k} value={k}>{t('lens.qc.' + k)}</option>)}</select></div>
                        )}
                        {mode === 'dual' && (
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer' }}>
                                <input type="checkbox" checked={drone} onChange={(e) => setDrone(e.target.checked)} /> <Plane size={15} /> {t('lens.drone')}
                            </label>
                        )}
                    </div>
                    {drone && mode === 'dual' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" style={{ marginTop: '0.625rem' }}>
                            <div><label className="label">{t('lens.droneOperator')}</label><input className="input" value={droneMeta.operatorName} onChange={(e) => setDroneMeta({ ...droneMeta, operatorName: e.target.value })} /></div>
                            <div><label className="label">{t('lens.droneUin')}</label><input className="input" value={droneMeta.droneUin} onChange={(e) => setDroneMeta({ ...droneMeta, droneUin: e.target.value.toUpperCase() })} placeholder="UA…" /></div>
                            <div><label className="label">{t('lens.altitude')}</label><input className="input" type="number" value={droneMeta.altitudeM} onChange={(e) => setDroneMeta({ ...droneMeta, altitudeM: e.target.value })} /></div>
                            <div style={{ gridColumn: '1 / -1', fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{t('lens.droneNote')}</div>
                        </div>
                    )}
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-600)', margin: '0.75rem 0' }}>💡 {tip}</div>
                    <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button className="btn-primary" onClick={() => camRef.current?.click()} disabled={busy} style={btn}><Camera size={16} /> {t('lens.capture')}</button>
                        <button className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={busy} style={btn}><ImageUp size={16} /> {t('lens.gallery')}</button>
                    </div>
                    {mode === 'dual' && (
                        <div style={{ marginTop: '0.75rem', paddingTop: '0.625rem', borderTop: '1px dashed var(--color-gray-200)' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.375rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}><Plane size={13} /> {t('lens.trySample')}</div>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                {DRONE_SAMPLES.map((d) => (
                                    <button key={d.src} type="button" onClick={() => loadSample(d.src)} disabled={busy} style={{ border: '1px solid var(--color-gray-200)', borderRadius: 'var(--radius-lg)', background: 'white', padding: 0, cursor: 'pointer', overflow: 'hidden', width: 112, textAlign: 'left' }}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={d.src} alt="" style={{ width: '100%', height: 63, objectFit: 'cover', display: 'block' }} />
                                        <span style={{ display: 'block', fontSize: '0.625rem', padding: '0.25rem 0.375rem', color: 'var(--color-gray-700)' }}>{t(d.label)}</span>
                                    </button>
                                ))}
                            </div>
                            <div style={{ fontSize: '0.5625rem', color: 'var(--color-gray-400)', marginTop: '0.25rem' }}>Photos: Tobi Kellner, CC BY-SA 4.0, via Wikimedia Commons</div>
                        </div>
                    )}
                    {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
                </div>

                {(preview || busy) && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="card" style={{ padding: '0.5rem' }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {preview && <img src={preview} alt="" style={{ width: '100%', borderRadius: 'var(--radius-lg)', maxHeight: 360, objectFit: 'cover' }} />}
                        </div>
                        <div className="card">
                            {busy && <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', color: 'var(--color-green-700)' }}><Loader2 size={16} className="animate-spin" /> {t('lens.analysing')}</div>}
                            {r && (mode === 'dual') && <DualResult r={r} t={t} num={num} lang={lang} />}
                            {r && mode === 'grain' && (
                                r.needsRetake ? (
                                    <div>
                                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontWeight: 700, color: 'var(--color-solar-700)' }}><RotateCcw size={18} /> {t('lens.retake')}</div>
                                        <ul style={{ fontSize: '0.8125rem', marginTop: '0.5rem', paddingLeft: '1.1rem' }}>{(r.issues || []).map((i) => <li key={i}>{i === 'low_confidence' ? t('lens.lowConf') : i}</li>)}</ul>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{t('lens.tip.grain')}</div>
                                    </div>
                                ) : (
                                    <div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                            <div style={{ fontSize: '2.25rem', fontWeight: 800, color: r.grade === 'C' ? 'var(--color-red-600)' : 'var(--color-green-700)' }}>{r.grade}</div>
                                            <div><div style={{ fontWeight: 700 }}>{t('crop.' + (r.commodity || commodity))} · {t('lens.grade.' + r.grade)}</div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('lens.priceEffect', { pct: `${(r.priceImpactPct ?? 0) > 0 ? '+' : ''}${r.priceImpactPct}` })}</div></div>
                                        </div>
                                        <div style={{ marginTop: '0.625rem' }}>
                                            {(r.checks || []).map((c) => (
                                                <div key={c.metric} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '0.2rem 0', borderBottom: '1px dashed var(--color-gray-200)' }}>
                                                    <span>{c.ok ? <CheckCircle2 size={12} color="var(--color-green-600)" /> : <XCircle size={12} color="var(--color-red-600)" />} {t('lens.m.' + c.metric)}</span>
                                                    <b>{String(c.value)}{typeof c.value === 'number' ? '%' : ''} <span style={{ color: 'var(--color-gray-400)', fontWeight: 400 }}>/ {String(c.limit)}</span></b>
                                                </div>
                                            ))}
                                        </div>
                                        {!cert ? (
                                            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', alignItems: 'flex-end' }}>
                                                <div style={{ flex: 1 }}><label className="label">{t('lens.lotQty')}</label><input className="input" type="number" min="0.1" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
                                                <button className="btn-primary" onClick={issue} disabled={!(Number(qty) > 0)} style={btn}><Award size={15} /> {t('lens.issueCert')}</button>
                                            </div>
                                        ) : (
                                            <div style={{ marginTop: '0.75rem', padding: '0.625rem', background: 'var(--color-green-50)', borderRadius: 'var(--radius-lg)', fontSize: '0.8125rem' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img src={verifyCodeAPI.qrUrl(cert.code)} alt={cert.code} width={96} height={96} style={{ background: '#fff', borderRadius: 8, padding: 4, flexShrink: 0 }} />
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, color: 'var(--color-green-700)' }}><ShieldCheck size={15} /> {cert.code}</div>
                                                </div>
                                                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.375rem', flexWrap: 'wrap' }}>
                                                    <Link href={`/v/${cert.code}`} className="btn-secondary" style={{ fontSize: '0.75rem' }}>{t('feas.verify')}</Link>
                                                    <Link href={`/mandi?crop=${r.commodity}&grade=${r.grade}&tab=hold`} className="btn-primary" style={{ fontSize: '0.75rem' }}>{t('lens.holdOrSell')}</Link>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )
                            )}
                            {r && mode === 'qc' && (
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.5rem', fontWeight: 800, color: r.pass ? 'var(--color-green-700)' : 'var(--color-red-600)' }}>{r.pass ? <CheckCircle2 size={26} /> : <XCircle size={26} />} {r.pass ? t('lens.pass') : t('lens.reject')}</div>
                                    {(r.defects || []).map((d, i) => <div key={i} style={{ fontSize: '0.8125rem', marginTop: '0.25rem' }}>• {d.type} <span style={{ color: 'var(--color-gray-500)' }}>({d.severity}{d.where ? ` · ${d.where}` : ''})</span></div>)}
                                    {r.notes && <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{r.notes}</div>}
                                    <Link href="/udyog/qc" style={{ display: 'inline-block', marginTop: '0.75rem', fontSize: '0.8125rem', color: 'var(--color-green-700)', fontWeight: 600 }}>{t('lens.qcStation')} →</Link>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function DualResult({ r, t, num, lang }: { r: Result; t: (k: string, p?: Record<string, string | number>) => string; num: (v: number, d?: number) => string; lang: 'en' | 'hi' | 'or' }) {
    const p = r.panel, c = r.crop, e = r.economics;
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {r.summary && (
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', fontSize: '0.875rem' }}>
                    <span style={{ flex: 1 }}>{r.summary}</span>
                    <button onClick={() => speak(r.summary!, lang)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-green-700)' }}><Volume2 size={16} /></button>
                </div>
            )}
            <div style={{ background: 'var(--color-solar-50)', borderRadius: 'var(--radius-lg)', padding: '0.75rem' }}>
                <div style={{ fontWeight: 700, display: 'flex', gap: '0.35rem', alignItems: 'center' }}><SunMedium size={16} /> {t('lens.panels')}</div>
                {p?.isSolarPanel ? (
                    <div style={{ fontSize: '0.8125rem', marginTop: '0.375rem', lineHeight: 1.7 }}>
                        {t('lens.soiling', { pct: num(p.soilingPct), type: p.soilingType })} · {t('lens.loss', { pct: e?.energyLossPct ?? 0, inr: e?.inrPerDay ?? 0 })}
                        {(p.hotspotSigns || p.crackSigns || p.shadingSigns) && <div style={{ color: 'var(--color-red-600)', display: 'flex', gap: '0.3rem', alignItems: 'center' }}><AlertTriangle size={13} /> {[p.hotspotSigns && t('lens.hotspot'), p.crackSigns && t('lens.crack'), p.shadingSigns && t('lens.shading')].filter(Boolean).join(' · ')}</div>}
                        {e && e.action !== 'ok' && <Link href={`/kaushal/book?skill=${e.action === 'inspect' ? 'solar_repair' : 'panel_cleaning'}&source=lens_scan`} style={{ fontWeight: 600, color: 'var(--color-green-700)' }}>{t(e.action === 'inspect' ? 'lens.actInspect' : 'lens.actClean')} →</Link>}
                    </div>
                ) : <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('lens.noPanels')}</div>}
            </div>
            <div style={{ background: 'var(--color-green-50)', borderRadius: 'var(--radius-lg)', padding: '0.75rem' }}>
                <div style={{ fontWeight: 700, display: 'flex', gap: '0.35rem', alignItems: 'center' }}><Sprout size={16} /> {t('lens.cropBelow')} {c?.cropVisible ? `· ${c.cropName}` : ''}</div>
                {c?.cropVisible ? (
                    <div style={{ fontSize: '0.8125rem', marginTop: '0.375rem', lineHeight: 1.7 }}>
                        <div>{t('lens.health')}: <b>{t('lens.sev.' + (c.severity || 'none'))}</b>{c.diseaseSuspected && !/^none$/i.test(c.diseaseSuspected) ? ` · ${c.diseaseSuspected}` : ''}</div>
                        {c.stressSigns?.length > 0 && <div>{t('lens.stress')}: {c.stressSigns.join(', ')}</div>}
                        {c.pestSigns?.length > 0 && <div>{t('lens.pests')}: {c.pestSigns.join(', ')}</div>}
                        {c.severity !== 'none' && <Link href="/scan?mode=crop" style={{ fontWeight: 600, color: 'var(--color-green-700)' }}>{t('lens.actTreat')} →</Link>}
                    </div>
                ) : <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('lens.noCrop')}</div>}
            </div>
        </div>
    );
}

const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.875rem' };

export default function LensRoute() {
    return <Suspense fallback={null}><LensPage /></Suspense>;
}
