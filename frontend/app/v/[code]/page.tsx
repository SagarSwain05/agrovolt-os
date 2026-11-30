'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { verifyCodeAPI, apiError } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { ShieldCheck, ShieldX, ShieldAlert, Loader2, Zap } from 'lucide-react';

interface Rec { code: string; kind: string; title: string; subject?: string; public: Record<string, unknown>; hash: string; prevHash?: string; issuedAt: string; status: 'valid' | 'revoked' | 'expired'; revokedReason?: string }

const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;
function fmt(v: unknown, num: (n: number, d?: number) => string, date?: (d: string) => string): string {
    if (v == null || v === '') return '—';
    if (typeof v === 'string' && ISO.test(v) && date) return date(v);
    if (typeof v === 'number') return num(v, 2);
    if (typeof v === 'boolean') return v ? '✓' : '✗';
    if (Array.isArray(v)) return v.map((x) => fmt(x, num, date)).join(', ');
    if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).filter(([, x]) => x != null).map(([k, x]) => `${k}: ${fmt(x, num, date)}`).join(' · ');
    return String(v);
}

export default function VerifyCodePage() {
    const { code } = useParams<{ code: string }>();
    const { t, num, date } = useI18n();
    const [r, setR] = useState<Rec | null>(null);
    const [err, setErr] = useState<string | null>(null);
    useEffect(() => { verifyCodeAPI.get(code).then((x) => setR(x.data.data)).catch((e) => setErr(apiError(e))); }, [code]);

    const ok = r?.status === 'valid';
    return (
        <div style={{ minHeight: '100vh', background: 'var(--color-gray-50)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <div className="card" style={{ maxWidth: 560, width: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                    <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none', color: 'var(--color-green-800)', fontWeight: 700 }}><Zap size={16} /> AgroVolt OS</Link>
                    <LanguageSwitcher />
                </div>
                {!r && !err && <div style={{ display: 'flex', gap: '0.5rem' }}><Loader2 className="animate-spin" size={16} /> {t('common.loading')}</div>}
                {err && <div style={{ display: 'flex', gap: '0.5rem', color: 'var(--color-red-600)', alignItems: 'center' }}><ShieldX size={20} /> {t('verify.invalid')}</div>}
                {r && (
                    <>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontWeight: 700, fontSize: '1.125rem', color: ok ? 'var(--color-green-700)' : 'var(--color-red-600)' }}>
                            {ok ? <ShieldCheck size={22} /> : <ShieldAlert size={22} />} {t('vrec.status.' + r.status)}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginTop: '0.25rem' }}>{t('vrec.kind.' + r.kind)}</div>
                        <div style={{ fontSize: '1rem', fontWeight: 700, marginTop: '0.75rem' }}>{r.title}</div>
                        {r.subject && <div style={{ fontSize: '0.875rem' }}>{t('vrec.issuedTo')}: <b>{r.subject}</b></div>}
                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-600)' }}>{t('verify.issued')}: {date(r.issuedAt, { day: 'numeric', month: 'long', year: 'numeric' })}</div>
                        {r.revokedReason && <div style={{ fontSize: '0.8125rem', color: 'var(--color-red-600)' }}>{r.revokedReason}</div>}
                        <div style={{ marginTop: '0.875rem', borderTop: '1px solid var(--color-gray-200)', paddingTop: '0.625rem' }}>
                            {Object.entries(r.public || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => {
                                const label = t('vrec.f.' + k);
                                const shown = label.startsWith('f.') ? k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) : label;
                                const value = fmt(v, num, (d) => date(d, { day: 'numeric', month: 'short', year: 'numeric' }));
                                const long = value.length > 32;
                                return (
                                    <div key={k} style={{ display: 'flex', flexDirection: long ? 'column' : 'row', justifyContent: 'space-between', gap: long ? '0.15rem' : '1rem', fontSize: '0.8125rem', padding: '0.35rem 0', borderBottom: '1px dashed var(--color-gray-200)' }}>
                                        <span style={{ color: 'var(--color-gray-500)', flexShrink: 0 }}>{shown}</span>
                                        <b style={{ textAlign: long ? 'left' : 'right', fontWeight: long ? 500 : 700, lineHeight: 1.5, overflowWrap: 'anywhere', minWidth: 0 }}>{value}</b>
                                    </div>
                                );
                            })}
                        </div>
                        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginTop: '0.875rem' }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={verifyCodeAPI.qrUrl(r.code)} alt="QR" width={96} height={96} />
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6875rem', color: 'var(--color-gray-500)', wordBreak: 'break-all' }}>
                                {r.code}<br />SHA-256 {r.hash}{r.prevHash ? <><br />← {r.prevHash.slice(0, 16)}…</> : null}
                            </div>
                        </div>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.625rem' }}>{t('vrec.note')}</div>
                    </>
                )}
            </div>
        </div>
    );
}
