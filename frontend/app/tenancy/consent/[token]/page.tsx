'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import VoiceConsent from '@/components/VoiceConsent';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { useI18n } from '@/lib/i18n';
import { tenancyAPI, apiError } from '@/lib/api';
import { Zap, ShieldCheck, Loader2, Handshake } from 'lucide-react';

interface Invite { cultivator: { name: string }; landowner: { name: string }; khasraNumbers: string[]; village?: string; district?: string; areaAcres?: number; splits: Record<string, { cultivator: number; landowner: number }>; clause: { en: string; hi: string }; statement: { en: string; hi: string }; startDate: string; endDate?: string }

/** Public page the landowner opens from the e-mail / WhatsApp link. */
export default function LandownerConsentPage() {
    const { token } = useParams<{ token: string }>();
    const { t, lang, date } = useI18n();
    const [inv, setInv] = useState<Invite | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [code, setCode] = useState('');
    const [voice, setVoice] = useState<{ mimeType: string; data: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState<string | null>(null);
    useEffect(() => { tenancyAPI.invite(token).then((r) => setInv(r.data.data)).catch((e) => setErr(apiError(e))); }, [token]);

    const submit = async () => {
        if (!voice) return;
        setBusy(true); setErr(null);
        try { const r = await tenancyAPI.landownerConsent(token, code, voice); setDone(r.data.data.verifyCode); }
        catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };
    const hi = lang !== 'en';
    return (
        <div style={{ minHeight: '100vh', background: 'var(--color-gray-50)', display: 'flex', justifyContent: 'center', padding: '1rem' }}>
            <div className="card" style={{ maxWidth: 600, width: '100%', alignSelf: 'flex-start' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none', color: 'var(--color-green-800)', fontWeight: 700 }}><Zap size={16} /> AgroVolt OS</Link>
                    <LanguageSwitcher />
                </div>
                {!inv && !err && <div><Loader2 size={16} className="animate-spin" /> {t('common.loading')}</div>}
                {err && !inv && <div style={{ color: 'var(--color-red-600)' }}>{err}</div>}
                {done && <div style={{ textAlign: 'center', padding: '1rem' }}><ShieldCheck size={40} color="var(--color-green-600)" /><div style={{ fontWeight: 800, fontSize: '1.125rem', marginTop: '0.5rem' }}>{t('ten.doneTitle')}</div><Link href={`/v/${done}`} style={{ color: 'var(--color-green-700)', fontWeight: 600 }}>{done}</Link></div>}
                {inv && !done && (
                    <>
                        <h1 style={{ fontSize: '1.125rem', fontWeight: 800, display: 'flex', gap: '0.4rem', alignItems: 'center' }}><Handshake size={20} /> {t('ten.inviteTitle', { name: inv.landowner.name })}</h1>
                        <p style={{ fontSize: '0.875rem', margin: '0.5rem 0' }}>{t('ten.inviteBody', { cultivator: inv.cultivator.name, khasra: inv.khasraNumbers.join(', '), village: inv.village || '' })}</p>
                        <table style={{ width: '100%', fontSize: '0.8125rem', borderCollapse: 'collapse', margin: '0.5rem 0' }}>
                            <thead><tr style={{ textAlign: 'left', color: 'var(--color-gray-500)' }}><th>{t('ten.income')}</th><th>{inv.cultivator.name}</th><th>{t('ten.youOwner')}</th></tr></thead>
                            <tbody>{['carbon', 'solar', 'mandi'].map((k) => <tr key={k} style={{ borderTop: '1px solid var(--color-gray-100)' }}><td>{t('ten.' + k)}</td><td>{inv.splits[k].cultivator}%</td><td><b>{inv.splits[k].landowner}%</b></td></tr>)}</tbody>
                        </table>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('ten.period')}: {date(inv.startDate)} → {inv.endDate ? date(inv.endDate) : t('ten.untilEnded')}</div>
                        <div style={{ background: 'var(--color-green-50)', borderRadius: 'var(--radius-lg)', padding: '0.75rem', margin: '0.75rem 0', fontSize: '0.8125rem', lineHeight: 1.6 }}>🛡️ {hi ? inv.clause.hi : inv.clause.en}</div>
                        <label className="label">{t('ten.enterCode')}</label>
                        <input className="input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="••••••" style={{ maxWidth: 160, letterSpacing: '0.3em', marginBottom: '0.75rem' }} />
                        <VoiceConsent statement={hi ? inv.statement.hi : inv.statement.en} onVoice={setVoice} />
                        {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
                        <button className="btn-primary" disabled={busy || code.length !== 6 || !voice} onClick={submit} style={{ marginTop: '0.75rem', width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.35rem' }}>{busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} {t('ten.iAgree')}</button>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{t('ten.noEmail')}</div>
                    </>
                )}
            </div>
        </div>
    );
}
