'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { useI18n } from '@/lib/i18n';
import { kaushalAPI, hiringAPI, apiError } from '@/lib/api';
import { Briefcase, ShieldCheck, Plus, MapPin } from 'lucide-react';

interface Tech { userId: string; name: string; itiTrade?: string; distanceKm: number; ratingAvg: number; ratingCount: number; jobsDone: number; passportCode?: string; skills: string[] }
interface Applicant { technicianId: { _id: string; name: string; phone?: string }; status: string; note?: string }
interface Post { _id: string; title: string; skill: string; type: string; wageInr?: number; wagePeriod: string; status: string; applicants: Applicant[] }

/** Hiring board for MSMEs, EPCs, FPOs: browse vision-verified technicians and post openings. */
export default function HirePage() {
    const { t, lang, num } = useI18n();
    const [skills, setSkills] = useState<{ id: string; label: string }[]>([]);
    const [skill, setSkill] = useState('solar_repair');
    const [techs, setTechs] = useState<Tech[]>([]);
    const [posts, setPosts] = useState<Post[]>([]);
    const [f, setF] = useState({ title: '', type: 'full_time', wageInr: '', wagePeriod: 'month', description: '' });
    const [err, setErr] = useState<string | null>(null);

    useEffect(() => { kaushalAPI.tracks(lang).then((r) => setSkills(r.data.data.jobSkills)).catch(() => { }); }, [lang]);
    useEffect(() => { kaushalAPI.technicians(skill).then((r) => setTechs(r.data.data)).catch(() => setTechs([])); }, [skill]);
    const load = useCallback(() => hiringAPI.list(true).then((r) => setPosts(r.data.data)).catch(() => { }), []);
    useEffect(() => { load(); }, [load]);

    return (
        <div>
            <Navbar title={t('nav.hire')} subtitle={t('hire.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="card">
                    <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '0.75rem' }}>
                        <div><label className="label">{t('book.skill')}</label><select className="select" value={skill} onChange={(e) => setSkill(e.target.value)}>{skills.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></div>
                    </div>
                    {!techs.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('book.none')}</div>}
                    {techs.map((x) => (
                        <div key={x.userId} style={row}>
                            <ShieldCheck size={16} color="var(--color-green-600)" />
                            <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{x.name}{x.itiTrade ? ` · ${x.itiTrade}` : ''}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}><MapPin size={10} /> {x.distanceKm} km · {x.skills.map((s) => skills.find((k) => k.id === s)?.label || s).join(', ')} · {x.ratingCount ? `${x.ratingAvg.toFixed(1)}★` : t('book.new')}</div></div>
                            {x.passportCode && <Link href={`/v/${x.passportCode}`} className="btn-secondary" style={{ fontSize: '0.75rem' }}>{t('book.passport')}</Link>}
                        </div>
                    ))}
                </div>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem', display: 'flex', gap: '0.3rem', alignItems: 'center' }}><Plus size={15} /> {t('hire.post')}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input className="input" placeholder={t('hire.titlePh')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
                        <select className="select" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{['full_time', 'contract', 'gig', 'apprentice'].map((x) => <option key={x} value={x}>{t('kv.ptype.' + x)}</option>)}</select>
                        <input className="input" type="number" placeholder="₹" value={f.wageInr} onChange={(e) => setF({ ...f, wageInr: e.target.value })} />
                        <select className="select" value={f.wagePeriod} onChange={(e) => setF({ ...f, wagePeriod: e.target.value })}>{['month', 'day', 'job'].map((x) => <option key={x} value={x}>{t('kv.per.' + x)}</option>)}</select>
                    </div>
                    <button className="btn-primary" style={{ marginTop: '0.5rem', fontSize: '0.8125rem' }} disabled={!f.title} onClick={async () => { try { await hiringAPI.create({ ...f, skill, wageInr: Number(f.wageInr) || undefined }); setF({ ...f, title: '' }); load(); } catch (e) { setErr(apiError(e)); } }}>{t('hire.publish')}</button>
                    {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
                </div>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('hire.mine')}</div>
                    {!posts.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {posts.map((p) => (
                        <div key={p._id} style={{ padding: '0.625rem 0', borderBottom: '1px solid var(--color-gray-100)' }}>
                            <div style={{ fontWeight: 600, fontSize: '0.8125rem', display: 'flex', gap: '0.35rem', alignItems: 'center' }}><Briefcase size={14} /> {p.title} · {t('kv.ptype.' + p.type)}{p.wageInr ? ` · ₹${num(p.wageInr)}/${t('kv.per.' + p.wagePeriod)}` : ''} · {p.status}</div>
                            {p.applicants.map((a) => (
                                <div key={a.technicianId._id} style={{ ...row, paddingLeft: '1.25rem' }}>
                                    <span style={{ flex: 1, fontSize: '0.75rem' }}>{a.technicianId.name} {a.technicianId.phone && <a href={`tel:${a.technicianId.phone}`}>{a.technicianId.phone}</a>} · {a.status}</span>
                                    {a.status !== 'hired' && ['shortlisted', 'hired', 'rejected'].map((s) => <button key={s} className={s === 'hired' ? 'btn-primary' : 'btn-secondary'} style={{ fontSize: '0.6875rem' }} onClick={async () => { await hiringAPI.decide(p._id, a.technicianId._id, s); load(); }}>{t('hire.st.' + s)}</button>)}
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0', borderBottom: '1px solid var(--color-gray-100)' };
