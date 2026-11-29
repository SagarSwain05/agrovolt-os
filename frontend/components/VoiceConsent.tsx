'use client';

import React, { useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { startRecording } from '@/lib/speech';
import { Mic, Square, CheckCircle2 } from 'lucide-react';

/** Records a ≤ 15 s spoken consent statement (16 kbps Opus). */
export default function VoiceConsent({ statement, onVoice }: { statement: string; onVoice: (v: { mimeType: string; data: string } | null) => void }) {
    const { t } = useI18n();
    const rec = useRef<{ stop: () => Promise<{ mimeType: string; data: string } | null> } | null>(null);
    const [state, setState] = useState<'idle' | 'rec' | 'done'>('idle');
    const [err, setErr] = useState('');
    const start = async () => {
        setErr('');
        try { rec.current = await startRecording(15000); setState('rec'); setTimeout(() => { if (rec.current) stop(); }, 15000); }
        catch { setErr(t('ten.micErr')); }
    };
    const stop = async () => {
        const r = rec.current; rec.current = null;
        if (!r) return;
        const v = await r.stop();
        onVoice(v); setState(v ? 'done' : 'idle');
    };
    return (
        <div style={{ background: 'var(--color-gray-50)', borderRadius: 'var(--radius-lg)', padding: '0.75rem' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('ten.sayThis')}</div>
            <div style={{ fontSize: '0.9375rem', fontWeight: 600, margin: '0.25rem 0 0.5rem' }}>“{statement}”</div>
            {state !== 'rec' ? (
                <button type="button" className={state === 'done' ? 'btn-secondary' : 'btn-primary'} onClick={start} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8125rem' }}>
                    {state === 'done' ? <><CheckCircle2 size={15} color="var(--color-green-600)" /> {t('ten.recordAgain')}</> : <><Mic size={15} /> {t('ten.record')}</>}
                </button>
            ) : (
                <button type="button" className="btn-primary" onClick={stop} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8125rem', background: 'var(--color-red-600)' }}><Square size={15} /> {t('ten.stop')}</button>
            )}
            {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.75rem', marginTop: '0.25rem' }}>{err}</div>}
        </div>
    );
}
