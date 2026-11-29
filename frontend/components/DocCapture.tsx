'use client';

import React, { useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { docAPI, fileToBase64, apiError, type DocRecord, type DocType } from '@/lib/api';
import { Camera, FileUp, Loader2, CheckCircle2, AlertTriangle, Keyboard, ScanText } from 'lucide-react';

// Fields shown for manual entry when OCR is unavailable, per document type
const MANUAL_FIELDS: Record<DocType, string[]> = {
    khasra: ['ownerNames', 'khasraNumbers', 'khataNumber', 'areaValue', 'areaUnit', 'village', 'tehsil', 'district', 'state', 'landType'],
    agristack: ['farmerId', 'name', 'district', 'state'],
    udyam: ['udyamNumber', 'enterpriseName', 'enterpriseType', 'majorActivity', 'incorporationDate', 'district', 'state'],
    electricity_bill: ['discom', 'consumerNumber', 'tariffCategory', 'sanctionedLoadKw', 'billMonth', 'unitsKwh', 'amountInr'],
    invoice: ['sellerName', 'sellerGstin', 'invoiceNumber', 'invoiceDate', 'category', 'taxableValueInr', 'gstInr', 'totalInr'],
    gst: ['gstin', 'legalName', 'tradeName', 'registrationDate', 'state'],
    iec: ['iec', 'firmName', 'issueDate'],
    other: ['title', 'summary'],
};
const ARRAY_FIELDS = new Set(['ownerNames', 'khasraNumbers', 'nicCodes', 'items', 'landParcels', 'keyValues']);
const HIDDEN = new Set(['relativeName', 'patwariHalka', 'effectiveInrPerKwh']);

interface Props {
    type: DocType;
    /** called after the user confirms; `land` is set for Khasra records */
    onConfirmed?: (doc: DocRecord, land?: Record<string, unknown> | null) => void;
    applyToFarm?: boolean;
    relation?: 'owner' | 'co_owner' | 'tenant' | 'family';
}

export default function DocCapture({ type, onConfirmed, applyToFarm, relation }: Props) {
    const { t } = useI18n();
    const camRef = useRef<HTMLInputElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [doc, setDoc] = useState<DocRecord | null>(null);
    const [fields, setFields] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState<'' | 'read' | 'save'>('');
    const [err, setErr] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    const toForm = (f: Record<string, unknown>) => {
        const keys = Array.from(new Set([...MANUAL_FIELDS[type], ...Object.keys(f)])).filter((k) => !HIDDEN.has(k) && !['areaHectare', 'areaAcres'].includes(k));
        return Object.fromEntries(keys.map((k) => [k, Array.isArray(f[k]) ? (f[k] as string[]).join(', ') : f[k] == null ? '' : String(f[k])]));
    };

    const onFile = async (file?: File | null) => {
        if (!file) return;
        setErr(null); setDone(false); setBusy('read');
        try {
            if (file.size > 12 * 1024 * 1024) throw new Error(t('doc.tooBig'));
            const b64 = await fileToBase64(file);
            const r = await docAPI.extract(type, b64);
            const d = r.data.data as DocRecord;
            setDoc(d);
            setFields(toForm(d.fields || {}));
        } catch (e) { setErr(apiError(e)); } finally { setBusy(''); }
    };

    const manual = () => { setDoc(null); setFields(toForm({})); setDone(false); setErr(null); };

    const save = async () => {
        setBusy('save'); setErr(null);
        try {
            const parsed: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(fields)) {
                if (v === '') continue;
                parsed[k] = ARRAY_FIELDS.has(k) ? v.split(',').map((x) => x.trim()).filter(Boolean) : /Inr$|Kwh$|Kw$|areaValue/.test(k) && !isNaN(Number(v)) ? Number(v) : v;
            }
            let id = doc?._id;
            if (!id) { const m = await docAPI.manual(type, parsed); id = m.data.data._id; }
            const r = await docAPI.confirm(id!, { fields: parsed, applyToFarm, relation });
            setDone(true);
            onConfirmed?.(r.data.data.doc, r.data.data.land);
        } catch (e) { setErr(apiError(e)); } finally { setBusy(''); }
    };

    const warn = (w: string) => t('doc.warn.' + w.split(':')[0]);
    const editing = Object.keys(fields).length > 0;

    return (
        <div style={{ border: '1px dashed var(--color-gray-300)', borderRadius: 'var(--radius-lg)', padding: '0.875rem', background: 'white' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
                <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => onFile(e.target.files?.[0])} />
                <button type="button" className="btn-primary" onClick={() => camRef.current?.click()} disabled={!!busy} style={btn}><Camera size={15} /> {t('doc.photo')}</button>
                <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={!!busy} style={btn}><FileUp size={15} /> {t('doc.upload')}</button>
                <button type="button" className="btn-secondary" onClick={manual} disabled={!!busy} style={btn}><Keyboard size={15} /> {t('doc.typeIt')}</button>
            </div>
            <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.375rem' }}>{t('doc.privacy')}</div>
            {busy === 'read' && <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.75rem', fontSize: '0.8125rem', color: 'var(--color-green-700)' }}><Loader2 size={15} className="animate-spin" /> <ScanText size={15} /> {t('doc.reading')}</div>}
            {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
            {doc && doc.engine === 'manual' && !done && <div style={note}>{t('doc.ocrOff')}</div>}
            {doc?.warnings?.length ? (
                <div style={{ ...note, background: 'var(--color-solar-50)', color: 'var(--color-solar-700)' }}>
                    <AlertTriangle size={14} /> {doc.warnings.filter((w) => w !== 'ocr_unavailable').map(warn).join(' · ')}
                </div>
            ) : null}
            {editing && !done && (
                <div style={{ marginTop: '0.75rem' }}>
                    {doc?.confidence != null && <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginBottom: '0.5rem' }}>{t('doc.confidence', { pct: Math.round(doc.confidence * 100) })} · {t('doc.checkFields')}</div>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Object.entries(fields).map(([k, v]) => (
                            <div key={k}>
                                <label className="label">{t('docf.' + k)}</label>
                                <input className="input" value={v} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} />
                            </div>
                        ))}
                    </div>
                    <button type="button" className="btn-primary" onClick={save} disabled={!!busy} style={{ ...btn, marginTop: '0.75rem' }}>
                        {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} {t('doc.confirm')}
                    </button>
                </div>
            )}
            {done && <div style={{ ...note, background: 'var(--color-green-50)', color: 'var(--color-green-700)' }}><CheckCircle2 size={14} /> {t('doc.saved')}</div>}
        </div>
    );
}

const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8125rem' };
const note: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.625rem', padding: '0.5rem 0.625rem', borderRadius: 'var(--radius-md)', background: 'var(--color-gray-100)', fontSize: '0.75rem', color: 'var(--color-gray-700)' };
