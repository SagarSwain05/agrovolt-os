'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Navbar from '@/components/Navbar';
import { useI18n } from '@/lib/i18n';
import { udyogAPI, apiError } from '@/lib/api';
import { Play, Square, CheckCircle2, XCircle, Camera, Loader2 } from 'lucide-react';

interface Batch { _id: string; product: string; qcKind: string; line?: string; status: string; counts: { inspected: number; passed: number; rejected: number; unclear: number }; rejectRatePct: number; createdAt: string; defects?: Record<string, number> }
interface Reject { at: number; thumb: string; defects: { type: string; severity: string }[] }

/** Zero-hardware Visual QC: a phone on a stand over the packing / stitching line inspects one item every few seconds. */
export default function QcStationPage() {
    const { t, num, date } = useI18n();
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const busyRef = useRef(false);
    const [f, setF] = useState({ product: '', qcKind: 'seal_label', line: 'L1', every: 5 });
    const [batch, setBatch] = useState<Batch | null>(null);
    const [last, setLast] = useState<{ verdict: string; defects?: { type: string; severity: string }[] } | null>(null);
    const [rejects, setRejects] = useState<Reject[]>([]);
    const [history, setHistory] = useState<Batch[]>([]);
    const [err, setErr] = useState<string | null>(null);
    const [analysing, setAnalysing] = useState(false);

    const loadHistory = useCallback(() => udyogAPI.qcBatches().then((r) => setHistory(r.data.data)).catch(() => { }), []);
    useEffect(() => { loadHistory(); return () => stop(); }, [loadHistory]); // eslint-disable-line react-hooks/exhaustive-deps

    const beep = (ok: boolean) => {
        try { const ctx = new AudioContext(); const o = ctx.createOscillator(); o.frequency.value = ok ? 880 : 220; o.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (ok ? 0.08 : 0.35)); } catch { /* no audio */ }
    };
    const snap = (): { full: string; thumb: string } | null => {
        const v = videoRef.current;
        if (!v || !v.videoWidth) return null;
        const c = document.createElement('canvas');
        const scale = Math.min(1, 1024 / Math.max(v.videoWidth, v.videoHeight));
        c.width = v.videoWidth * scale; c.height = v.videoHeight * scale;
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
        const full = c.toDataURL('image/jpeg', 0.8).split(',')[1];
        const tc = document.createElement('canvas'); tc.width = 120; tc.height = Math.round(120 * c.height / c.width);
        tc.getContext('2d')!.drawImage(c, 0, 0, tc.width, tc.height);
        return { full, thumb: tc.toDataURL('image/jpeg', 0.6) };
    };
    const inspect = async (id: string) => {
        if (busyRef.current) return;
        const s = snap(); if (!s) return;
        busyRef.current = true; setAnalysing(true);
        try {
            const r = await udyogAPI.frame(id, s.full);
            const d = r.data.data;
            setLast({ verdict: d.verdict, defects: d.defects });
            setBatch((b) => (b ? { ...b, counts: d.counts } : b));
            if (d.verdict !== 'unclear') beep(d.verdict === 'pass');
            if (d.verdict === 'reject') setRejects((x) => [{ at: Date.now(), thumb: s.thumb, defects: d.defects || [] }, ...x].slice(0, 24));
        } catch (e) { setErr(apiError(e)); stop(); } finally { busyRef.current = false; setAnalysing(false); }
    };
    const start = async () => {
        setErr(null);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
            streamRef.current = stream;
            if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
            const b = (await udyogAPI.startQc({ product: f.product, qcKind: f.qcKind, line: f.line })).data.data;
            setBatch(b); setRejects([]); setLast(null);
            timerRef.current = setInterval(() => inspect(b._id), Math.max(3, f.every) * 1000);
        } catch (e) { setErr(apiError(e, t('qc.camErr'))); }
    };
    function stop() {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        streamRef.current?.getTracks().forEach((x) => x.stop());
        streamRef.current = null;
    }
    const end = async () => { stop(); if (batch) await udyogAPI.closeQc(batch._id).catch(() => { }); setBatch(null); loadHistory(); };
    const c = batch?.counts;
    const rate = c && c.inspected ? Math.round((c.rejected / c.inspected) * 1000) / 10 : 0;

    return (
        <div>
            <Navbar title={t('nav.qc')} subtitle={t('qc.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {!batch && (
                    <div className="card">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div><label className="label">{t('qc.product')}</label><input className="input" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })} placeholder={t('qc.productPh')} /></div>
                            <div><label className="label">{t('lens.qcKind')}</label><select className="select" value={f.qcKind} onChange={(e) => setF({ ...f, qcKind: e.target.value })}>{['seal_label', 'fabric', 'generic'].map((k) => <option key={k} value={k}>{t('lens.qc.' + k)}</option>)}</select></div>
                            <div><label className="label">{t('qc.line')}</label><input className="input" value={f.line} onChange={(e) => setF({ ...f, line: e.target.value })} /></div>
                            <div><label className="label">{t('qc.every')}</label><input className="input" type="number" min="3" max="60" value={f.every} onChange={(e) => setF({ ...f, every: Number(e.target.value) })} /></div>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-600)', margin: '0.625rem 0' }}>📱 {t('qc.setup')}</div>
                        <button className="btn-primary" disabled={!f.product} onClick={start} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}><Play size={15} /> {t('qc.start')}</button>
                        {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
                    </div>
                )}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4" style={{ display: batch ? undefined : 'none' }}>
                    <div className="card lg:col-span-2" style={{ padding: '0.5rem', position: 'relative' }}>
                        <video ref={videoRef} muted playsInline style={{ width: '100%', borderRadius: 'var(--radius-lg)', background: '#111', maxHeight: 420, objectFit: 'cover' }} />
                        {last && <div style={{ position: 'absolute', top: 16, left: 16, padding: '0.4rem 0.9rem', borderRadius: 999, fontWeight: 800, color: 'white', background: last.verdict === 'pass' ? 'rgba(22,163,74,0.92)' : last.verdict === 'reject' ? 'rgba(220,38,38,0.92)' : 'rgba(107,114,128,0.9)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            {last.verdict === 'pass' ? <CheckCircle2 size={18} /> : last.verdict === 'reject' ? <XCircle size={18} /> : <Camera size={18} />} {t('qc.v.' + last.verdict)}{last.defects?.length ? ` · ${last.defects.map((d) => d.type).join(', ')}` : ''}
                        </div>}
                        {analysing && <div style={{ position: 'absolute', top: 16, right: 16, color: 'white' }}><Loader2 size={18} className="animate-spin" /></div>}
                    </div>
                    <div className="card">
                        <div style={{ fontWeight: 700 }}>{batch?.product} · {batch?.line}</div>
                        <div className="grid grid-cols-2 gap-2" style={{ margin: '0.75rem 0' }}>
                            <Stat k={t('qc.inspected')} v={num(c?.inspected)} />
                            <Stat k={t('qc.rejectRate')} v={`${rate}%`} bad={rate > 5} />
                            <Stat k={t('qc.passed')} v={num(c?.passed)} />
                            <Stat k={t('qc.rejected')} v={num(c?.rejected)} bad />
                        </div>
                        <button className="btn-primary" onClick={end} style={{ width: '100%', background: 'var(--color-red-600)', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.35rem' }}><Square size={14} /> {t('qc.end')}</button>
                        {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.75rem', marginTop: '0.5rem' }}>{err}</div>}
                    </div>
                </div>
                {rejects.length > 0 && (
                    <div className="card">
                        <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('qc.gallery')}</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                            {rejects.map((r) => <div key={r.at} style={{ width: 120, fontSize: '0.625rem' }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={r.thumb} alt="" style={{ width: '100%', borderRadius: 6, border: '2px solid var(--color-red-400)' }} />{r.defects.map((d) => d.type).join(', ')}</div>)}
                        </div>
                    </div>
                )}
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('qc.history')}</div>
                    {!history.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {history.map((b) => (
                        <div key={b._id} style={{ display: 'flex', gap: '0.5rem', fontSize: '0.8125rem', padding: '0.4rem 0', borderBottom: '1px dashed var(--color-gray-200)' }}>
                            <span style={{ flex: 1 }}>{b.product} · {b.line} · {date(b.createdAt)}</span>
                            <span>{num(b.counts.inspected)} {t('qc.inspected')}</span>
                            <b style={{ color: b.rejectRatePct > 5 ? 'var(--color-red-600)' : 'var(--color-green-700)' }}>{b.rejectRatePct}%</b>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
function Stat({ k, v, bad }: { k: string; v: string; bad?: boolean }) {
    return <div style={{ background: 'var(--color-gray-50)', borderRadius: 'var(--radius-lg)', padding: '0.5rem' }}><div style={{ fontSize: '0.625rem', color: 'var(--color-gray-500)' }}>{k}</div><div style={{ fontWeight: 800, fontSize: '1.125rem', color: bad ? 'var(--color-red-600)' : undefined }}>{v}</div></div>;
}
