'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { Video, Square, Upload, RotateCcw } from 'lucide-react';

const MAX_SEC = 60;

/** Records ≤ 60 s from the rear camera at a low bitrate (≈ 0.6 Mbps) for the AI practical exam. */
export default function VideoRecorder({ onDone, disabled }: { onDone: (v: { mimeType: string; data: string; durationSec: number }) => void; disabled?: boolean }) {
    const { t } = useI18n();
    const videoRef = useRef<HTMLVideoElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const recRef = useRef<MediaRecorder | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [sec, setSec] = useState(0);
    const [recording, setRecording] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    useEffect(() => () => streamRef.current?.getTracks().forEach((x) => x.stop()), []);

    const toB64 = (blob: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });

    const start = async () => {
        setErr(null);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
            streamRef.current = stream;
            if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => { }); }
            const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
            const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 600_000, audioBitsPerSecond: 24_000 });
            const chunks: Blob[] = [];
            const t0 = Date.now();
            rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
            rec.onstop = async () => {
                stream.getTracks().forEach((x) => x.stop());
                setRecording(false);
                const blob = new Blob(chunks, { type: (rec.mimeType || 'video/webm').split(';')[0] });
                onDone({ mimeType: blob.type, data: await toB64(blob), durationSec: Math.round((Date.now() - t0) / 1000) });
            };
            rec.start(1000);
            recRef.current = rec;
            setRecording(true); setSec(0);
            const timer = setInterval(() => setSec((s) => { if (s + 1 >= MAX_SEC) { clearInterval(timer); rec.state === 'recording' && rec.stop(); } return s + 1; }), 1000);
            rec.addEventListener('stop', () => clearInterval(timer));
        } catch { setErr(t('kv.camErr')); }
    };
    const stop = () => recRef.current?.state === 'recording' && recRef.current.stop();

    const onFile = async (f?: File | null) => {
        if (!f) return;
        if (f.size > 15 * 1024 * 1024) { setErr(t('kv.tooBig')); return; }
        const dur = await new Promise<number>((res) => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => res(Math.round(v.duration)); v.onerror = () => res(0); v.src = URL.createObjectURL(f); });
        if (dur > 75) { setErr(t('kv.tooLong')); return; }
        onDone({ mimeType: f.type || 'video/mp4', data: await toB64(f), durationSec: dur });
    };

    return (
        <div>
            <div style={{ position: 'relative', background: '#111', borderRadius: 'var(--radius-lg)', overflow: 'hidden', aspectRatio: '4 / 3', maxHeight: 320, display: recording ? 'block' : 'none' }}>
                <video ref={videoRef} muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <div style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(220,38,38,0.9)', color: 'white', fontSize: '0.75rem', fontWeight: 700, padding: '0.2rem 0.5rem', borderRadius: 999 }}>● {sec}s / {MAX_SEC}s</div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                {!recording ? <button className="btn-primary" onClick={start} disabled={disabled} style={btn}><Video size={15} /> {t('kv.record')}</button>
                    : <button className="btn-primary" onClick={stop} style={{ ...btn, background: 'var(--color-red-600)' }}><Square size={15} /> {t('kv.stopSubmit')}</button>}
                {!recording && <button className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={disabled} style={btn}><Upload size={15} /> {t('kv.uploadVideo')}</button>}
                <input ref={fileRef} type="file" accept="video/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
            {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.75rem', marginTop: '0.375rem', display: 'flex', gap: '0.25rem', alignItems: 'center' }}><RotateCcw size={12} /> {err}</div>}
        </div>
    );
}

const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8125rem' };
