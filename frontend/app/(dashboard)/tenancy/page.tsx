'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import VoiceConsent from '@/components/VoiceConsent';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { tenancyAPI, docAPI, downloadFile, apiError, type Splits } from '@/lib/api';
import { Handshake, Plus, ShieldCheck, FileDown, Share2, Loader2, Ban, Copy, IndianRupee } from 'lucide-react';

interface Agreement { _id: string; status: string; role: 'cultivator' | 'landowner'; landowner: { name: string }; cultivator: { name: string }; khasraNumbers: string[]; village?: string; areaAcres?: number; splits: Record<string, { cultivator: number; landowner: number }>; verifyCode?: string; consents: { party: string; method: string; verifiedAt?: string; voice: boolean }[]; statement: { en: string; hi: string } }
interface Land { _id: string; khasraNumbers: string[]; village?: string; areaAcres?: number; ownerNames: string[] }
interface LedgerRow { kind: string; at: string; ref: string; totalInr: number; splits: { party: string; amountInr: number; pct: number }[] }

export default function TenancyPage() {
    const { t, num, date, lang } = useI18n();
    const { user } = useAuth();
    const [list, setList] = useState<Agreement[]>([]);
    const [lands, setLands] = useState<Land[]>([]);
    const [ledger, setLedger] = useState<{ rows: LedgerRow[]; myShareInr: number }>({ rows: [], myShareInr: 0 });
    const [show, setShow] = useState(false);
    const [f, setF] = useState({ name: '', email: '', phone: '', landRecordId: '', khasra: '', village: '', areaAcres: '', carbon: 70, solar: 70, mandi: 80, endDate: '' });
    const [pending, setPending] = useState<Agreement | null>(null);
    const [code, setCode] = useState('');
    const [voice, setVoice] = useState<{ mimeType: string; data: string } | null>(null);
    const [invite, setInvite] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const load = useCallback(() => {
        tenancyAPI.list().then((r) => setList(r.data.data)).catch(() => { });
        tenancyAPI.ledger().then((r) => setLedger(r.data.data)).catch(() => { });
    }, []);
    useEffect(() => { load(); docAPI.lands().then((r) => setLands(r.data.data)).catch(() => { }); }, [load]);

    const create = async () => {
        setBusy(true); setErr(null);
        try {
            const splits: Splits = { carbon: { cultivator: f.carbon }, solar: { cultivator: f.solar }, mandi: { cultivator: f.mandi } };
            const r = await tenancyAPI.create({ landowner: { name: f.name, email: f.email || undefined, phone: f.phone || undefined }, landRecordId: f.landRecordId || undefined, khasraNumbers: f.khasra ? f.khasra.split(',').map((x) => x.trim()) : undefined, village: f.village || undefined, areaAcres: Number(f.areaAcres) || undefined, splits, endDate: f.endDate || undefined });
            setPending(r.data.data); setShow(false); load();
        } catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };
    const consent = async () => {
        if (!pending || !voice) return;
        setBusy(true); setErr(null);
        try { const r = await tenancyAPI.consent(pending._id, code, voice); setInvite(r.data.data.invite.link); setPending(null); setCode(''); setVoice(null); load(); }
        catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };
    const share = (link: string) => {
        const text = t('ten.shareText', { link });
        if (navigator.share) navigator.share({ text }).catch(() => { }); else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    };

    const Slider = ({ k, label }: { k: 'carbon' | 'solar' | 'mandi'; label: string }) => (
        <div>
            <label className="label">{label}: {t('ten.you')} {f[k]}% · {t('ten.owner')} {100 - f[k]}%</label>
            <input type="range" min={0} max={100} step={5} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} style={{ width: '100%' }} />
        </div>
    );

    return (
        <div>
            <Navbar title={t('nav.tenancy')} subtitle={t('ten.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="card" style={{ background: 'var(--color-solar-50)', fontSize: '0.8125rem' }}>🛡️ {t('ten.why')}</div>
                {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem' }}>{err}</div>}

                {invite && (
                    <div className="card" style={{ borderLeft: '4px solid var(--color-green-600)' }}>
                        <div style={{ fontWeight: 700 }}>{t('ten.inviteReady')}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', wordBreak: 'break-all', margin: '0.25rem 0 0.5rem' }}>{invite}</div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button className="btn-primary" onClick={() => share(invite)} style={btn}><Share2 size={14} /> {t('ten.share')}</button>
                            <button className="btn-secondary" onClick={() => navigator.clipboard?.writeText(invite)} style={btn}><Copy size={14} /> {t('ten.copy')}</button>
                        </div>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{t('ten.cscHint')}</div>
                    </div>
                )}

                {pending && (
                    <div className="card">
                        <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('ten.yourConsent')}</div>
                        <div style={{ fontSize: '0.8125rem', marginBottom: '0.5rem' }}>{t('ten.codeSent', { email: user?.email || '' })}</div>
                        <input className="input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="••••••" style={{ maxWidth: 160, letterSpacing: '0.3em', marginBottom: '0.5rem' }} />
                        <VoiceConsent statement={lang === 'en' ? pending.statement.en : pending.statement.hi} onVoice={setVoice} />
                        <button className="btn-primary" disabled={busy || code.length !== 6 || !voice} onClick={consent} style={{ ...btn, marginTop: '0.75rem' }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} {t('ten.confirm')}</button>
                    </div>
                )}

                {!show ? (
                    <button className="btn-primary" onClick={() => setShow(true)} style={{ ...btn, alignSelf: 'flex-start' }}><Plus size={15} /> {t('ten.new')}</button>
                ) : (
                    <div className="card">
                        <div style={{ fontWeight: 700, marginBottom: '0.75rem' }}>{t('ten.new')}</div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div><label className="label">{t('ten.ownerName')}</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
                            <div><label className="label">{t('ten.ownerEmail')}</label><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
                            <div><label className="label">{t('ten.ownerPhone')}</label><input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+91" /></div>
                            <div><label className="label">{t('ten.land')}</label>
                                <select className="select" value={f.landRecordId} onChange={(e) => setF({ ...f, landRecordId: e.target.value })}>
                                    <option value="">{t('ten.typeLand')}</option>
                                    {lands.map((l) => <option key={l._id} value={l._id}>{t('feas.khasra')} {l.khasraNumbers.join(', ')} · {l.village} · {l.ownerNames.join(', ')}</option>)}
                                </select></div>
                            {!f.landRecordId && <><div><label className="label">{t('feas.khasra')}</label><input className="input" value={f.khasra} onChange={(e) => setF({ ...f, khasra: e.target.value })} /></div>
                                <div><label className="label">{t('docf.village')}</label><input className="input" value={f.village} onChange={(e) => setF({ ...f, village: e.target.value })} /></div>
                                <div><label className="label">{t('feas.area')}</label><input className="input" type="number" value={f.areaAcres} onChange={(e) => setF({ ...f, areaAcres: e.target.value })} /></div></>}
                            <div><label className="label">{t('ten.endDate')}</label><input className="input" type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3" style={{ marginTop: '0.75rem' }}>
                            <Slider k="carbon" label={t('ten.carbon')} />
                            <Slider k="solar" label={t('ten.solar')} />
                            <Slider k="mandi" label={t('ten.mandi')} />
                        </div>
                        <button className="btn-primary" disabled={busy || !f.name || !(f.email || f.phone)} onClick={create} style={{ ...btn, marginTop: '0.75rem' }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Handshake size={14} />} {t('ten.create')}</button>
                    </div>
                )}

                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('ten.mine')}</div>
                    {!list.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {list.map((a) => (
                        <div key={a._id} style={{ padding: '0.75rem 0', borderBottom: '1px solid var(--color-gray-100)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <Handshake size={16} color="var(--color-green-700)" />
                                <b style={{ fontSize: '0.875rem' }}>{a.role === 'cultivator' ? a.landowner.name : a.cultivator.name}</b>
                                <span style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>({t('ten.role.' + a.role)}) · {t('feas.khasra')} {a.khasraNumbers.join(', ')} · {a.village}</span>
                                <span style={st(a.status)}>{t('ten.st.' + a.status)}</span>
                            </div>
                            <div style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>{['carbon', 'solar', 'mandi'].map((k) => `${t('ten.' + k)} ${a.splits[k].cultivator}/${a.splits[k].landowner}`).join(' · ')}</div>
                            <div style={{ display: 'flex', gap: '0.375rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                                {a.status === 'pending_cultivator' && a.role === 'cultivator' && <button className="btn-primary" style={sm} onClick={() => setPending(a)}>{t('ten.giveConsent')}</button>}
                                {a.status === 'pending_landowner' && a.role === 'cultivator' && <button className="btn-secondary" style={sm} onClick={async () => { await tenancyAPI.resend(a._id); }}>{t('ten.resend')}</button>}
                                {a.verifyCode && <Link href={`/v/${a.verifyCode}`} className="btn-secondary" style={sm}><ShieldCheck size={12} /> {a.verifyCode}</Link>}
                                <button className="btn-secondary" style={sm} onClick={() => downloadFile(tenancyAPI.pdfPath(a._id), `AgroVolt-Agreement-${a.verifyCode || a._id}.pdf`)}><FileDown size={12} /> PDF</button>
                                {['pending_cultivator', 'pending_landowner', 'active'].includes(a.status) && <button className="btn-secondary" style={{ ...sm, color: 'var(--color-red-600)' }} onClick={async () => { if (confirm(t('ten.confirmEnd'))) { await tenancyAPI.revoke(a._id); load(); } }}><Ban size={12} /> {t('ten.end')}</button>}
                            </div>
                        </div>
                    ))}
                </div>

                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><IndianRupee size={16} /> {t('ten.ledger')} · {t('ten.myShare')} ₹{num(ledger.myShareInr)}</div>
                    {!ledger.rows.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {ledger.rows.map((r, i) => (
                        <div key={i} style={{ display: 'flex', gap: '0.5rem', fontSize: '0.75rem', padding: '0.4rem 0', borderBottom: '1px dashed var(--color-gray-200)' }}>
                            <span style={{ width: 70, fontWeight: 600 }}>{t('ten.' + r.kind)}</span>
                            <span style={{ flex: 1 }}>{r.ref} · {date(r.at)}</span>
                            <span>₹{num(r.totalInr)} → {r.splits.map((s) => `${t('ten.role.' + (s.party === 'landowner' ? 'landowner' : 'cultivator'))} ₹${num(s.amountInr)}`).join(' · ')}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8125rem' };
const sm: React.CSSProperties = { fontSize: '0.6875rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', padding: '0.3rem 0.6rem' };
const st = (s: string): React.CSSProperties => ({ fontSize: '0.625rem', fontWeight: 700, padding: '0.1rem 0.45rem', borderRadius: 999, background: s === 'active' ? 'var(--color-green-50)' : s === 'revoked' ? 'var(--color-red-50)' : 'var(--color-solar-50)', color: s === 'active' ? 'var(--color-green-700)' : s === 'revoked' ? 'var(--color-red-600)' : 'var(--color-solar-700)' });
