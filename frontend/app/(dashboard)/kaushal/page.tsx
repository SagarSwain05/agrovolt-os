'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import HabitLadder from '@/components/HabitLadder';
import VideoRecorder from '@/components/VideoRecorder';
import { useI18n } from '@/lib/i18n';
import { kaushalAPI, jobsAPI, hiringAPI, fileToBase64, apiError } from '@/lib/api';
import { speak, stopSpeaking } from '@/lib/speech';
import { GraduationCap, ShieldCheck, Wrench, Briefcase, UserCog, Volume2, CheckCircle2, XCircle, Loader2, MapPin, Camera, ShieldAlert, ChevronLeft, Clock } from 'lucide-react';

interface Track { id: string; jobSkill: string; level: number; minutes: number; passScore: number; title: string; tools: string[]; steps: { id: string; safety: boolean; text: string }[] }
interface Profile { itiTrade?: string; itiYear?: number; serviceRadiusKm: number; available: boolean; bio?: string; ratingAvg: number; ratingCount: number; jobsDone: number; earningsInr: number; passportCode?: string; verifiedTracks: { track: string; score: number; passedAt: string }[]; verifiedSkills: string[] }
interface Attempt { _id: string; track: string; score: number; passed: boolean; needsRetake: boolean; feedback: string; safetyViolations: string[]; steps: { id: string; status: string; note?: string; safety: boolean }[]; createdAt: string; passportCode?: string }
interface Job { _id: string; title: string; skill: string; note?: string; offeredInr?: number; status: string; distanceKm?: number; location?: { district?: string }; requesterId?: { name: string; phone?: string }; createdAt: string }
interface Post { _id: string; organization: string; title: string; skill: string; type: string; wageInr?: number; wagePeriod: string; distanceKm?: number | null; location?: { district?: string }; applied: boolean; requireVerified: boolean; description?: string }

const TABS = ['labs', 'passport', 'jobs', 'hiring', 'profile'] as const;
type Tab = typeof TABS[number];
const CACHE = 'agrovolt_labs';

function KaushalPage() {
    const { t, lang, num, date } = useI18n();
    const params = useSearchParams();
    const [tab, setTab] = useState<Tab>((TABS as readonly string[]).includes(params.get('tab') || '') ? params.get('tab') as Tab : 'labs');
    const [tracks, setTracks] = useState<Track[]>([]);
    const [skills, setSkills] = useState<{ id: string; label: string }[]>([]);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [open, setOpen] = useState<Track | null>(null);
    const [checked, setChecked] = useState<Set<string>>(new Set());
    const [examBusy, setExamBusy] = useState(false);
    const [result, setResult] = useState<Attempt | null>(null);
    const [attempts, setAttempts] = useState<Attempt[]>([]);
    const [jobs, setJobs] = useState<{ open: Job[]; assigned: Job[] }>({ open: [], assigned: [] });
    const [posts, setPosts] = useState<Post[]>([]);
    const [err, setErr] = useState<string | null>(null);
    const [speaking, setSpeaking] = useState<string | null>(null);

    // Labs are cached so they work offline in the field
    useEffect(() => {
        try { const c = JSON.parse(localStorage.getItem(`${CACHE}_${lang}`) || 'null'); if (c) { setTracks(c.tracks); setSkills(c.jobSkills); } } catch { /* ignore */ }
        kaushalAPI.tracks(lang).then((r) => { setTracks(r.data.data.tracks); setSkills(r.data.data.jobSkills); try { localStorage.setItem(`${CACHE}_${lang}`, JSON.stringify(r.data.data)); } catch { /* full */ } }).catch(() => { });
    }, [lang]);
    const loadProfile = useCallback(() => kaushalAPI.profile().then((r) => setProfile(r.data.data)).catch(() => { }), []);
    const loadJobs = useCallback(async () => {
        const [o, m] = await Promise.all([jobsAPI.open().catch(() => null), jobsAPI.mine().catch(() => null)]);
        setJobs({ open: o?.data.data || [], assigned: m?.data.data.assigned || [] });
    }, []);
    useEffect(() => { loadProfile(); kaushalAPI.attempts().then((r) => setAttempts(r.data.data)).catch(() => { }); }, [loadProfile]);
    useEffect(() => { if (tab === 'jobs') loadJobs(); if (tab === 'hiring') hiringAPI.list().then((r) => setPosts(r.data.data)).catch(() => { }); }, [tab, loadJobs]);

    const sayStep = async (id: string, text: string) => {
        if (speaking === id) { stopSpeaking(); setSpeaking(null); return; }
        setSpeaking(id);
        try { await speak(text, lang); } finally { setSpeaking(null); }
    };
    const submitExam = async (v: { mimeType: string; data: string; durationSec: number }) => {
        if (!open) return;
        setExamBusy(true); setErr(null); setResult(null);
        try {
            const r = await kaushalAPI.attempt({ track: open.id, video: { mimeType: v.mimeType, data: v.data }, durationSec: v.durationSec, lang });
            setResult(r.data.data);
            loadProfile();
            kaushalAPI.attempts().then((x) => setAttempts(x.data.data)).catch(() => { });
        } catch (e) { setErr(apiError(e)); } finally { setExamBusy(false); }
    };
    const passed = new Set(profile?.verifiedTracks.map((v) => v.track) || []);

    return (
        <div>
            <Navbar title={t('nav.kaushal')} subtitle={t('kv.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <HabitLadder />
                {profile && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <Stat label={t('kv.verified')} value={String(profile.verifiedTracks.length)} />
                        <Stat label={t('kv.jobsDone')} value={String(profile.jobsDone)} />
                        <Stat label={t('kv.rating')} value={profile.ratingCount ? `${profile.ratingAvg.toFixed(1)} ★` : '—'} />
                        <Stat label={t('kv.earned')} value={`₹${num(profile.earningsInr)}`} />
                    </div>
                )}
                <div className="scrollbar-hide" style={{ display: 'flex', gap: '0.375rem', overflowX: 'auto' }}>
                    {TABS.map((k) => {
                        const Icon = { labs: GraduationCap, passport: ShieldCheck, jobs: Wrench, hiring: Briefcase, profile: UserCog }[k];
                        return <button key={k} onClick={() => { setTab(k); setOpen(null); }} style={{ ...pill, background: tab === k ? 'var(--color-green-600)' : 'white', color: tab === k ? 'white' : 'var(--color-gray-700)', border: tab === k ? 'none' : '1px solid var(--color-gray-200)' }}><Icon size={14} /> {t('kv.tab.' + k)}</button>;
                    })}
                </div>
                {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem' }}>{err}</div>}

                {tab === 'labs' && !open && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {tracks.map((tr) => (
                            <button key={tr.id} onClick={() => { setOpen(tr); setChecked(new Set()); setResult(null); }} className="card" style={{ textAlign: 'left', cursor: 'pointer', border: passed.has(tr.id) ? '2px solid var(--color-green-500)' : undefined }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{tr.title}</div>
                                    {passed.has(tr.id) && <CheckCircle2 size={18} color="var(--color-green-600)" />}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginTop: '0.25rem', display: 'flex', gap: '0.75rem' }}>
                                    <span><Clock size={11} /> {tr.minutes} min</span><span>{t('kv.level', { n: tr.level })}</span><span>{t('kv.pass', { n: tr.passScore })}</span><span>{tr.steps.filter((s) => s.safety).length} {t('kv.safetySteps')}</span>
                                </div>
                            </button>
                        ))}
                    </div>
                )}

                {tab === 'labs' && open && (
                    <div className="card">
                        <button onClick={() => setOpen(null)} style={{ border: 'none', background: 'none', color: 'var(--color-green-700)', cursor: 'pointer', fontSize: '0.8125rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', padding: 0 }}><ChevronLeft size={15} /> {t('kv.allLabs')}</button>
                        <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: '0.5rem 0 0.25rem' }}>{open.title}</h2>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('kv.tools')}: {open.tools.join(', ')}</div>
                        <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {open.steps.map((s, i) => (
                                <div key={s.id} style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start', padding: '0.625rem', borderRadius: 'var(--radius-lg)', background: s.safety ? 'var(--color-red-50)' : 'var(--color-gray-50)' }}>
                                    <input type="checkbox" checked={checked.has(s.id)} onChange={() => { const n = new Set(checked); n.has(s.id) ? n.delete(s.id) : n.add(s.id); setChecked(n); }} style={{ marginTop: 3 }} />
                                    <div style={{ flex: 1, fontSize: '0.875rem', lineHeight: 1.5 }}>
                                        <b>{i + 1}.</b> {s.text} {s.safety && <span style={{ fontSize: '0.625rem', fontWeight: 700, color: 'var(--color-red-600)', marginLeft: 4 }}><ShieldAlert size={11} /> {t('kv.safety')}</span>}
                                    </div>
                                    <button onClick={() => sayStep(s.id, s.text)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-green-700)' }}><Volume2 size={16} /></button>
                                </div>
                            ))}
                        </div>
                        <div style={{ marginTop: '1rem', padding: '0.875rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-gray-200)' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.9375rem' }}>{t('kv.examTitle')}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-600)', margin: '0.25rem 0 0.5rem' }}>{t('kv.examHow')}</div>
                            <VideoRecorder onDone={submitExam} disabled={examBusy} />
                            {examBusy && <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', marginTop: '0.5rem', color: 'var(--color-green-700)', fontSize: '0.8125rem' }}><Loader2 size={15} className="animate-spin" /> {t('kv.scoring')}</div>}
                            {result && <AttemptCard a={result} track={open} t={t} />}
                        </div>
                    </div>
                )}

                {tab === 'passport' && (
                    <div className="card">
                        {profile?.passportCode ? (
                            <>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, fontSize: '1.125rem', color: 'var(--color-green-700)' }}><ShieldCheck size={22} /> {t('vrec.kind.skill')}</div>
                                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8125rem', margin: '0.25rem 0 0.75rem' }}>{profile.passportCode}</div>
                                {profile.verifiedTracks.map((v) => (
                                    <div key={v.track} style={row}><CheckCircle2 size={15} color="var(--color-green-600)" /><span style={{ flex: 1, fontSize: '0.8125rem' }}>{tracks.find((x) => x.id === v.track)?.title || v.track}</span><b>{v.score}%</b><span style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{date(v.passedAt)}</span></div>
                                ))}
                                <Link href={`/v/${profile.passportCode}`} className="btn-primary" style={{ display: 'inline-block', marginTop: '0.75rem', fontSize: '0.8125rem' }}>{t('kv.showQr')}</Link>
                            </>
                        ) : <div style={{ fontSize: '0.875rem', color: 'var(--color-gray-500)' }}>{t('kv.noPassport')}</div>}
                        <div style={{ fontWeight: 700, fontSize: '0.875rem', margin: '1.25rem 0 0.5rem' }}>{t('kv.history')}</div>
                        {attempts.map((a) => <div key={a._id} style={row}>{a.passed ? <CheckCircle2 size={14} color="var(--color-green-600)" /> : <XCircle size={14} color="var(--color-red-600)" />}<span style={{ flex: 1, fontSize: '0.8125rem' }}>{tracks.find((x) => x.id === a.track)?.title || a.track}</span><b style={{ fontSize: '0.8125rem' }}>{a.needsRetake ? t('kv.retake') : `${a.score}%`}</b><span style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{date(a.createdAt)}</span></div>)}
                    </div>
                )}

                {tab === 'jobs' && (
                    <>
                        <div className="card">
                            <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('kv.openJobs')}</div>
                            {!profile?.verifiedSkills.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-solar-700)' }}>{t('kv.verifyFirst')}</div>}
                            {!jobs.open.length && !!profile?.verifiedSkills.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('kv.noJobs')}</div>}
                            {jobs.open.map((j) => (
                                <div key={j._id} style={row}>
                                    <Wrench size={16} color="var(--color-green-700)" />
                                    <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{j.title}{j.offeredInr ? ` · ₹${num(j.offeredInr)}` : ''}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}><MapPin size={10} /> {j.location?.district} · {j.distanceKm ?? '—'} km{j.note ? ` · ${j.note}` : ''}</div></div>
                                    <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={async () => { try { await jobsAPI.accept(j._id); loadJobs(); } catch (e) { setErr(apiError(e)); } }}>{t('kv.accept')}</button>
                                </div>
                            ))}
                        </div>
                        <div className="card">
                            <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('kv.myJobs')}</div>
                            {!jobs.assigned.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                            {jobs.assigned.map((j) => <AssignedJob key={j._id} j={j} t={t} reload={loadJobs} setErr={setErr} />)}
                        </div>
                    </>
                )}

                {tab === 'hiring' && (
                    <div className="card">
                        {!posts.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                        {posts.map((p) => (
                            <div key={p._id} style={row}>
                                <Briefcase size={16} color="var(--color-green-700)" />
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{p.title} · {p.organization}</div>
                                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{t('kv.ptype.' + p.type)}{p.wageInr ? ` · ₹${num(p.wageInr)}/${t('kv.per.' + p.wagePeriod)}` : ''} · {p.location?.district} {p.distanceKm != null ? `· ${p.distanceKm} km` : ''} · {skills.find((s) => s.id === p.skill)?.label}{p.requireVerified ? ` · ${t('kv.needsPassport')}` : ''}</div>
                                </div>
                                {p.applied ? <span style={{ fontSize: '0.75rem', color: 'var(--color-green-700)', fontWeight: 600 }}>{t('kv.applied')}</span>
                                    : <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={async () => { try { await hiringAPI.apply(p._id); setPosts((x) => x.map((y) => y._id === p._id ? { ...y, applied: true } : y)); } catch (e) { setErr(apiError(e)); } }}>{t('kv.apply')}</button>}
                            </div>
                        ))}
                    </div>
                )}

                {tab === 'profile' && profile && <ProfileForm profile={profile} skills={skills} t={t} onSaved={setProfile} />}
            </div>
        </div>
    );
}

type T = (k: string, p?: Record<string, string | number>) => string;

function AttemptCard({ a, track, t }: { a: Attempt; track: Track; t: T }) {
    return (
        <div style={{ marginTop: '0.75rem', padding: '0.75rem', borderRadius: 'var(--radius-lg)', background: a.passed ? 'var(--color-green-50)' : a.needsRetake ? 'var(--color-solar-50)' : 'var(--color-red-50)' }}>
            <div style={{ fontWeight: 800, fontSize: '1.125rem', color: a.passed ? 'var(--color-green-700)' : a.needsRetake ? 'var(--color-solar-700)' : 'var(--color-red-600)' }}>
                {a.passed ? `✓ ${t('kv.passed', { n: a.score })}` : a.needsRetake ? t('kv.retakeTitle') : t('kv.failed', { n: a.score, need: track.passScore })}
            </div>
            <div style={{ fontSize: '0.8125rem', marginTop: '0.25rem' }}>{a.feedback}</div>
            {!a.needsRetake && a.steps.map((s) => {
                const step = track.steps.find((x) => x.id === s.id);
                return <div key={s.id} style={{ fontSize: '0.75rem', marginTop: '0.25rem', display: 'flex', gap: '0.35rem' }}>{s.status === 'done' ? '✅' : s.status === 'partial' ? '🟡' : '❌'} <span>{step?.text.slice(0, 80)}{s.note ? ` — ${s.note}` : ''}</span></div>;
            })}
            {a.safetyViolations?.length > 0 && <div style={{ fontSize: '0.75rem', color: 'var(--color-red-600)', marginTop: '0.375rem' }}>⚠ {a.safetyViolations.join('; ')}</div>}
            {a.passportCode && <Link href={`/v/${a.passportCode}`} style={{ display: 'inline-block', marginTop: '0.5rem', fontWeight: 700, color: 'var(--color-green-700)', fontSize: '0.8125rem' }}>{t('kv.passportReady')} →</Link>}
        </div>
    );
}

function AssignedJob({ j, t, reload, setErr }: { j: Job; t: T; reload: () => void; setErr: (s: string) => void }) {
    const [busy, setBusy] = useState(false);
    const complete = async (f?: File | null) => {
        setBusy(true);
        try { const img = f ? (await fileToBase64(f, 1400)).data : undefined; await jobsAPI.status(j._id, { status: 'completed', proofImage: img }); reload(); }
        catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };
    return (
        <div style={row}>
            <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{j.title} · {j.requesterId?.name} {j.requesterId?.phone && <a href={`tel:${j.requesterId.phone}`}>{j.requesterId.phone}</a>}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{t('kv.jst.' + j.status)}{j.note ? ` · ${j.note}` : ''}</div></div>
            {j.status === 'assigned' && <button className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={async () => { await jobsAPI.status(j._id, { status: 'onsite' }).catch(() => { }); reload(); }}>{t('kv.reached')}</button>}
            {['assigned', 'onsite'].includes(j.status) && (
                <label className="btn-primary" style={{ fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />} {t('kv.doneProof')}
                    <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => complete(e.target.files?.[0])} />
                </label>
            )}
        </div>
    );
}

function ProfileForm({ profile, skills, t, onSaved }: { profile: Profile; skills: { id: string; label: string }[]; t: T; onSaved: (p: Profile) => void }) {
    const [f, setF] = useState({ itiTrade: profile.itiTrade || '', itiYear: profile.itiYear ? String(profile.itiYear) : '', serviceRadiusKm: String(profile.serviceRadiusKm), available: profile.available, bio: profile.bio || '' });
    const [msg, setMsg] = useState('');
    return (
        <div className="card">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className="label">{t('kv.itiTrade')}</label><input className="input" value={f.itiTrade} onChange={(e) => setF({ ...f, itiTrade: e.target.value })} placeholder="Electrician / Fitter / Solar Technician" /></div>
                <div><label className="label">{t('kv.itiYear')}</label><input className="input" type="number" value={f.itiYear} onChange={(e) => setF({ ...f, itiYear: e.target.value })} /></div>
                <div><label className="label">{t('kv.radius')}</label><input className="input" type="number" value={f.serviceRadiusKm} onChange={(e) => setF({ ...f, serviceRadiusKm: e.target.value })} /></div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.875rem', fontWeight: 600 }}><input type="checkbox" checked={f.available} onChange={(e) => setF({ ...f, available: e.target.checked })} /> {t('kv.available')}</label>
                <div style={{ gridColumn: '1 / -1' }}><label className="label">{t('kv.bio')}</label><input className="input" value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></div>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{t('kv.verifiedSkills')}: {profile.verifiedSkills.map((s) => skills.find((x) => x.id === s)?.label || s).join(', ') || '—'}</div>
            <button className="btn-primary" style={{ marginTop: '0.75rem' }} onClick={async () => {
                const r = await kaushalAPI.updateProfile({ ...f, itiYear: Number(f.itiYear) || undefined, serviceRadiusKm: Number(f.serviceRadiusKm) });
                onSaved(r.data.data); setMsg(t('common.saved'));
            }}>{t('common.save')}</button> <span style={{ fontSize: '0.75rem', color: 'var(--color-green-700)' }}>{msg}</span>
        </div>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return <div className="card" style={{ padding: '0.75rem' }}><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{label}</div><div style={{ fontSize: '1.125rem', fontWeight: 700 }}>{value}</div></div>;
}
const pill: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0, padding: '0.45rem 0.85rem', borderRadius: '999px', fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer' };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.625rem', padding: '0.625rem 0', borderBottom: '1px solid var(--color-gray-100)' };

export default function KaushalRoute() {
    return <Suspense fallback={null}><KaushalPage /></Suspense>;
}

