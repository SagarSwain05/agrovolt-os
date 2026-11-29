'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useI18n, LANGS } from '@/lib/i18n';
import AuthShell from '@/components/AuthShell';
import CodeEntry from '@/components/CodeEntry';
import type { Lang } from '@/lib/api';
import { REG_ROLES, type RegRole } from '@/lib/roles';
import { homeFor } from '@/lib/nav';
import { UserPlus, Loader2, AlertCircle, Crosshair, CheckCircle2 } from 'lucide-react';

export default function RegisterPage() {
    const { register, verifyEmail, waking } = useAuth();
    const [pending, setPending] = useState<string | null>(null);
    const { t, lang, setLang } = useI18n();
    const router = useRouter();
    const [f, setF] = useState({ name: '', email: '', phone: '', password: '', district: '', state: '', farmSize: '2', organization: '', agristackId: '' });
    const [role, setRole] = useState<RegRole>('farmer');
    const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null);
    const [gpsMsg, setGpsMsg] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

    const useGps = () => {
        if (!navigator.geolocation) return setGpsMsg(t('settings.noGps'));
        setGpsMsg(t('common.loading'));
        navigator.geolocation.getCurrentPosition(
            (p) => { setGps({ latitude: p.coords.latitude, longitude: p.coords.longitude }); setGpsMsg(''); },
            () => setGpsMsg(t('settings.gpsDenied')),
            { enableHighAccuracy: true, timeout: 15000 },
        );
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const r = await register({ ...f, role, farmSize: parseFloat(f.farmSize) || 2, language: lang, ...(gps || {}) });
            if (r.needsVerification) { setPending(r.email); return; }
            router.push(role === 'farmer' ? '/feasibility?welcome=1' : homeFor(role));
        } catch (err) {
            setError((err as Error).message || t('auth.registerFailed'));
        } finally {
            setLoading(false);
        }
    };

    if (pending) {
        return (
            <AuthShell title={t('otp.verifyTitle')} subtitle={t('otp.verifySub')}>
                <CodeEntry email={pending} purpose="verify" onBack={() => setPending(null)}
                    onSubmit={async (code) => { await verifyEmail(pending, code); router.push(role === 'farmer' ? '/feasibility?welcome=1' : homeFor(role)); }} />
            </AuthShell>
        );
    }

    return (
        <AuthShell title={t('auth.createAccount')} subtitle={t('auth.createSub')} wide>
            {error && <div style={errBox}><AlertCircle size={16} /> {error}</div>}
            <form onSubmit={submit}>
                <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: '0.375rem', marginBottom: '0.875rem' }}>
                    {REG_ROLES.map((r) => (
                        <button type="button" key={r} role="radio" aria-checked={role === r} onClick={() => setRole(r)} style={{
                            padding: '0.5rem', borderRadius: 'var(--radius-lg)', fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer',
                            border: role === r ? '2px solid var(--color-green-600)' : '1px solid var(--color-gray-200)',
                            background: role === r ? 'var(--color-green-50)' : 'white', color: 'var(--color-gray-800)',
                        }}>{t('auth.role.' + r)}</button>
                    ))}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginTop: '-0.5rem', marginBottom: '0.75rem' }}>{t('auth.roleHint.' + role)}</div>
                {['epc', 'fpo', 'csc', 'msme', 'insurer'].includes(role) && (
                    <div style={{ marginBottom: '0.75rem' }}><label className="label">{t(role === 'msme' ? 'auth.unitName' : 'auth.organization')}</label><input className="input" value={f.organization} onChange={set('organization')} required /></div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div><label className="label">{t('settings.name')}</label><input className="input" value={f.name} onChange={set('name')} required /></div>
                    <div><label className="label">{t('settings.phone')}</label><input className="input" type="tel" value={f.phone} onChange={set('phone')} placeholder="+91" /></div>
                    <div><label className="label">{t('settings.email')}</label><input className="input" type="email" value={f.email} onChange={set('email')} required autoComplete="email" /></div>
                    <div><label className="label">{t('auth.password')}</label><input className="input" type="password" value={f.password} onChange={set('password')} required minLength={6} autoComplete="new-password" /></div>
                    <div><label className="label">{t('settings.district')}</label><input className="input" value={f.district} onChange={set('district')} placeholder="Indore" required /></div>
                    <div><label className="label">{t('settings.state')}</label><input className="input" list="in-states" value={f.state} onChange={set('state')} placeholder="Madhya Pradesh" required />
                        <datalist id="in-states">{STATES.map((s) => <option key={s} value={s} />)}</datalist></div>
                    {role === 'farmer' && <div><label className="label">{t('settings.farmSize')}</label><input className="input" type="number" step="0.1" min="0.1" value={f.farmSize} onChange={set('farmSize')} /></div>}
                    {role === 'farmer' && <div><label className="label">{t('feas.agristack')}</label><input className="input" value={f.agristackId} onChange={(e) => setF({ ...f, agristackId: e.target.value.toUpperCase() })} placeholder={t('feas.agristackOptional')} /></div>}
                    <div>
                        <label className="label">{t('auth.preferredLang')}</label>
                        <select className="select" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
                            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                        </select>
                    </div>
                </div>
                <button type="button" onClick={useGps} className="btn-secondary" style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8125rem' }}>
                    {gps ? <CheckCircle2 size={14} color="var(--color-green-600)" /> : <Crosshair size={14} />} {gps ? t('auth.gpsSet', { lat: gps.latitude.toFixed(3), lon: gps.longitude.toFixed(3) }) : t('auth.useGps')}
                </button>
                {gpsMsg && <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginTop: '0.25rem' }}>{gpsMsg}</div>}
                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.375rem' }}>{t('auth.locationNote')}</div>
                <button type="submit" className="btn-primary" disabled={loading} style={{ width: '100%', marginTop: '1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.75rem' }}>
                    {loading ? <><Loader2 size={16} className="animate-spin" /> {t('auth.creating')}</> : <><UserPlus size={16} /> {t('auth.createAccount')}</>}
                </button>
                {waking && <div style={{ padding: '0.625rem', background: 'var(--color-solar-50)', borderRadius: 'var(--radius-lg)', color: 'var(--color-solar-700)', fontSize: '0.75rem', marginTop: '0.75rem' }}>{t('common.waking')}</div>}
            </form>
            <p style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>
                {t('auth.haveAccount')} <Link href="/login" style={{ color: 'var(--color-green-700)', fontWeight: 600 }}>{t('auth.signIn')}</Link>
            </p>
        </AuthShell>
    );
}

const STATES = ['Madhya Pradesh', 'Chhattisgarh', 'Odisha', 'Rajasthan', 'Gujarat', 'Maharashtra', 'Uttar Pradesh', 'Bihar', 'Jharkhand', 'West Bengal', 'Andhra Pradesh', 'Telangana', 'Karnataka', 'Tamil Nadu', 'Kerala', 'Punjab', 'Haryana', 'Assam', 'Himachal Pradesh', 'Uttarakhand'];

const errBox: React.CSSProperties = { padding: '0.75rem', background: 'var(--color-red-50)', borderRadius: 'var(--radius-lg)', color: 'var(--color-red-600)', fontSize: '0.8125rem', marginBottom: '1rem', borderLeft: '3px solid var(--color-red-400)', display: 'flex', alignItems: 'center', gap: '0.5rem' };
