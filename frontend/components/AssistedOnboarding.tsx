'use client';

import React, { useCallback, useEffect, useState } from 'react';
import VoiceConsent from '@/components/VoiceConsent';
import { useI18n } from '@/lib/i18n';
import { assistAPI, apiError } from '@/lib/api';
import { startAssist } from '@/lib/assist';
import { UserPlus, Loader2, LogIn } from 'lucide-react';

interface Farmer { _id: string; name: string; phone?: string; email?: string | null; createdAt: string }

/** CSC / FPO desk: register farmers with their recorded consent, then work for them at the kiosk. */
export default function AssistedOnboarding() {
    const { t, lang, date } = useI18n();
    const [list, setList] = useState<Farmer[]>([]);
    const [f, setF] = useState({ name: '', phone: '', email: '', district: '', state: 'Madhya Pradesh', farmSize: '2', agristackId: '', language: 'hi' });
    const [voice, setVoice] = useState<{ mimeType: string; data: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const load = useCallback(() => assistAPI.list().then((r) => setList(r.data.data)).catch(() => { }), []);
    useEffect(() => { load(); }, [load]);
    const statement = lang === 'en' ? 'I agree to be registered on AgroVolt by this centre and to share my farm data for advice and schemes.' : 'मैं इस केंद्र द्वारा AgroVolt पर पंजीकरण और सलाह व योजनाओं के लिए अपने खेत की जानकारी साझा करने के लिए सहमत हूँ।';
    const submit = async () => {
        setBusy(true); setErr(null);
        try { await assistAPI.register({ ...f, farmSize: Number(f.farmSize), email: f.email || undefined, agristackId: f.agristackId || undefined, voice }); setF({ ...f, name: '', phone: '', email: '', agristackId: '' }); setVoice(null); load(); }
        catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };
    const inp = (k: keyof typeof f, label: string, type = 'text') => <div><label className="label">{label}</label><input className="input" type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>;
    return (
        <div className="card">
            <div style={{ fontWeight: 700, display: 'flex', gap: '0.35rem', alignItems: 'center', marginBottom: '0.5rem' }}><UserPlus size={17} /> {t('assist.title')}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginBottom: '0.75rem' }}>{t('assist.sub')}</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {inp('name', t('settings.name'))}{inp('phone', t('settings.phone'), 'tel')}{inp('email', `${t('settings.email')} (${t('assist.optional')})`, 'email')}{inp('agristackId', t('feas.agristack'))}
                {inp('district', t('settings.district'))}{inp('state', t('settings.state'))}{inp('farmSize', t('settings.farmSize'), 'number')}
                <div><label className="label">{t('common.language')}</label><select className="select" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}><option value="hi">हिन्दी</option><option value="en">English</option><option value="or">ଓଡ଼ିଆ</option></select></div>
            </div>
            <div style={{ marginTop: '0.75rem' }}><VoiceConsent statement={statement} onVoice={setVoice} /></div>
            <button className="btn-primary" disabled={busy || !f.name || !f.district || !voice} onClick={submit} style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} {t('assist.register')}</button>
            {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
            {list.length > 0 && <div style={{ fontWeight: 600, fontSize: '0.8125rem', margin: '1rem 0 0.25rem' }}>{t('assist.mine', { n: list.length })}</div>}
            {list.map((x) => (
                <div key={x._id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.4rem 0', borderBottom: '1px solid var(--color-gray-100)', fontSize: '0.8125rem' }}>
                    <span style={{ flex: 1 }}>{x.name}{x.phone ? ` · ${x.phone}` : ''} · {date(x.createdAt)}</span>
                    <button className="btn-secondary" style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }} onClick={async () => { try { const s = await assistAPI.session(x._id); startAssist(s.data.data); } catch (e) { setErr(apiError(e)); } }}><LogIn size={13} /> {t('assist.actFor')}</button>
                </div>
            ))}
        </div>
    );
}
