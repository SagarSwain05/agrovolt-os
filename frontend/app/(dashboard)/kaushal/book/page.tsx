'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { useI18n } from '@/lib/i18n';
import { kaushalAPI, jobsAPI, apiError } from '@/lib/api';
import { Wrench, ShieldCheck, Star, Loader2, MapPin, Phone } from 'lucide-react';

interface Tech { userId: string; name: string; itiTrade?: string; distanceKm: number; ratingAvg: number; ratingCount: number; jobsDone: number; passportCode?: string }
interface Job { _id: string; title: string; status: string; note?: string; offeredInr?: number; createdAt: string; rating?: number; technicianId?: { name: string; phone?: string }; proof?: { soilingPctAfter?: number }; notifiedCount?: number }

/** "Book a verified local technician" — from a soiling alert, a Lens scan or Sahayak. */
function BookPage() {
    const { t, num, date } = useI18n();
    const params = useSearchParams();
    const [skills, setSkills] = useState<{ id: string; label: string }[]>([]);
    const [skill, setSkill] = useState(params.get('skill') || 'panel_cleaning');
    const [note, setNote] = useState('');
    const [offer, setOffer] = useState('');
    const [techs, setTechs] = useState<Tech[]>([]);
    const [jobs, setJobs] = useState<Job[]>([]);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const { lang } = useI18n();

    useEffect(() => { kaushalAPI.tracks(lang).then((r) => setSkills(r.data.data.jobSkills)).catch(() => { }); }, [lang]);
    useEffect(() => { kaushalAPI.technicians(skill).then((r) => setTechs(r.data.data)).catch(() => setTechs([])); }, [skill]);
    const load = useCallback(() => jobsAPI.mine().then((r) => setJobs(r.data.data.requested)).catch(() => { }), []);
    useEffect(() => { load(); }, [load]);

    const book = async () => {
        setBusy(true); setErr(null); setMsg(null);
        try {
            const r = await jobsAPI.create({ skill, note, offeredInr: Number(offer) || undefined, source: params.get('source') || 'manual' });
            setMsg(r.data.data.notifiedCount ? t('book.sent', { n: r.data.data.notifiedCount }) : t('book.queued'));
            setNote(''); load();
        } catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };

    return (
        <div>
            <Navbar title={t('book.title')} subtitle={t('book.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="card">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div><label className="label">{t('book.skill')}</label><select className="select" value={skill} onChange={(e) => setSkill(e.target.value)}>{skills.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></div>
                        <div><label className="label">{t('book.offer')}</label><input className="input" type="number" value={offer} onChange={(e) => setOffer(e.target.value)} placeholder="₹" /></div>
                        <div><label className="label">{t('book.note')}</label><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('book.notePh')} /></div>
                    </div>
                    <button className="btn-primary" onClick={book} disabled={busy} style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Wrench size={15} />} {t('book.go')}</button>
                    {msg && <div style={{ marginTop: '0.5rem', fontSize: '0.8125rem', color: 'var(--color-green-700)' }}>{msg}</div>}
                    {err && <div style={{ marginTop: '0.5rem', fontSize: '0.8125rem', color: 'var(--color-red-600)' }}>{err}</div>}
                </div>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('book.near')}</div>
                    {!techs.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('book.none')}</div>}
                    {techs.map((x) => (
                        <div key={x.userId} style={row}>
                            <ShieldCheck size={16} color="var(--color-green-600)" />
                            <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{x.name}{x.itiTrade ? ` · ${x.itiTrade}` : ''}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}><MapPin size={10} /> {x.distanceKm} km · {x.ratingCount ? `${x.ratingAvg.toFixed(1)}★ (${x.ratingCount})` : t('book.new')} · {t('book.jobs', { n: x.jobsDone })}</div></div>
                            {x.passportCode && <Link href={`/v/${x.passportCode}`} className="btn-secondary" style={{ fontSize: '0.75rem' }}>{t('book.passport')}</Link>}
                        </div>
                    ))}
                </div>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('book.mine')}</div>
                    {!jobs.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {jobs.map((j) => (
                        <div key={j._id} style={row}>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{j.title}{j.offeredInr ? ` · ₹${num(j.offeredInr)}` : ''}</div>
                                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{t('kv.jst.' + j.status)} · {date(j.createdAt)}{j.technicianId ? ` · ${j.technicianId.name}` : ''}{j.proof?.soilingPctAfter != null ? ` · ${t('book.after', { pct: j.proof.soilingPctAfter })}` : ''}</div>
                            </div>
                            {j.technicianId?.phone && <a href={`tel:${j.technicianId.phone}`} className="btn-secondary" style={{ fontSize: '0.75rem' }}><Phone size={13} /></a>}
                            {j.status === 'completed' && !j.rating && [1, 2, 3, 4, 5].map((n) => <button key={n} onClick={async () => { await jobsAPI.rate(j._id, { rating: n }); load(); }} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#f59e0b', padding: 0 }}><Star size={16} /></button>)}
                            {j.rating && <span style={{ color: '#f59e0b', fontSize: '0.8125rem' }}>{'★'.repeat(j.rating)}</span>}
                            {['open', 'assigned'].includes(j.status) && <button className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={async () => { await jobsAPI.status(j._id, { status: 'cancelled' }); load(); }}>{t('common.cancel')}</button>}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.625rem 0', borderBottom: '1px solid var(--color-gray-100)' };

export default function BookRoute() {
    return <Suspense fallback={null}><BookPage /></Suspense>;
}
