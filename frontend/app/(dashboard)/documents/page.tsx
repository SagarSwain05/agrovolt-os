'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import DocCapture from '@/components/DocCapture';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { docAPI, type DocRecord, type DocType } from '@/lib/api';
import { FolderLock, FileText, Trash2, CheckCircle2, Clock, Plus } from 'lucide-react';

const BY_ROLE: Record<string, DocType[]> = {
    msme: ['udyam', 'electricity_bill', 'invoice', 'gst', 'iec', 'other'],
    technician: ['other'],
    default: ['khasra', 'agristack', 'electricity_bill', 'invoice', 'other'],
};

export default function DocumentsPage() {
    const { t, date } = useI18n();
    const { user } = useAuth();
    const types = BY_ROLE[user?.role || 'default'] || BY_ROLE.default;
    const [docs, setDocs] = useState<DocRecord[]>([]);
    const [adding, setAdding] = useState<DocType | null>(null);

    const load = useCallback(() => docAPI.list().then((r) => setDocs(r.data.data)).catch(() => { }), []);
    useEffect(() => { load(); }, [load]);

    const remove = async (id: string) => { if (!confirm(t('doc.confirmDelete'))) return; await docAPI.remove(id); load(); };
    const summary = (d: DocRecord) => {
        const f = d.fields as Record<string, unknown>;
        const pick = ['khasraNumbers', 'udyamNumber', 'enterpriseName', 'consumerNumber', 'unitsKwh', 'invoiceNumber', 'totalInr', 'gstin', 'farmerId', 'iec', 'title', 'areaAcres'];
        return pick.filter((k) => f[k] != null && f[k] !== '').slice(0, 3).map((k) => `${t('docf.' + k)}: ${Array.isArray(f[k]) ? (f[k] as string[]).join(', ') : f[k]}`).join(' · ');
    };

    return (
        <div>
            <Navbar title={t('nav.documents')} subtitle={t('docs.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div className="card">
                    <h2 style={h2}><Plus size={18} /> {t('docs.add')}</h2>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem', marginBottom: '0.75rem' }}>
                        {types.map((ty) => (
                            <button key={ty} onClick={() => setAdding(adding === ty ? null : ty)} style={{
                                padding: '0.4rem 0.75rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                                border: adding === ty ? '2px solid var(--color-green-600)' : '1px solid var(--color-gray-200)', background: adding === ty ? 'var(--color-green-50)' : 'white',
                            }}>{t('doctype.' + ty)}</button>
                        ))}
                    </div>
                    {adding && <DocCapture key={adding} type={adding} applyToFarm={adding === 'khasra'} onConfirmed={() => { setAdding(null); load(); }} />}
                </div>
                <div className="card">
                    <h2 style={h2}><FolderLock size={18} /> {t('docs.vault')}</h2>
                    <p style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginBottom: '0.75rem' }}>{t('doc.privacy')}</p>
                    {!docs.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {docs.map((d) => (
                        <div key={d._id} style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', padding: '0.625rem 0', borderBottom: '1px solid var(--color-gray-100)' }}>
                            <FileText size={18} color="var(--color-green-700)" />
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.8125rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                    {t('doctype.' + d.type)}
                                    {d.status === 'confirmed' ? <CheckCircle2 size={13} color="var(--color-green-600)" /> : <Clock size={13} color="var(--color-solar-600)" />}
                                    <span style={{ fontSize: '0.625rem', color: 'var(--color-gray-500)', fontWeight: 500 }}>{d.engine === 'gemini' ? t('doc.byAi') : t('doc.byHand')}</span>
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-600)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary(d) || '—'}</div>
                                <div style={{ fontSize: '0.625rem', color: 'var(--color-gray-400)', fontFamily: 'var(--font-mono)' }}>{date(d.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })} · #{d.fileHash.slice(0, 12)}</div>
                            </div>
                            <button onClick={() => remove(d._id)} title={t('common.delete')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-gray-400)' }}><Trash2 size={15} /></button>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

const h2: React.CSSProperties = { fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' };
