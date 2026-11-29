'use client';

import IntegrationBadge from '@/components/IntegrationBadge';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { mandiAPI, downloadFile, apiError } from '@/lib/api';
import { speak } from '@/lib/speech';
import { Scale, Store, Award, Warehouse, Package, Loader2, TrendingUp, Clock, MapPin, ShieldCheck, FileDown, Volume2, Snowflake, Sun, Plus, ExternalLink } from 'lucide-react';

const CROPS = ['Wheat', 'Soybean', 'Chickpea', 'Garlic', 'Onion', 'Maize', 'Tomato', 'Turmeric', 'Rice', 'Mustard'];
const TABS = ['hold', 'prices', 'certs', 'storage', 'lots'] as const;
type Tab = typeof TABS[number];
const OPERATOR = ['fpo', 'csc', 'epc', 'admin', 'msme'];

interface PriceRow { mandi: string; hi?: string; district: string; enam: boolean; price: number; source: string; asOf?: string; distanceKm: number | null; transportInrPerQtl: number | null; netInrPerQtl: number; arrivals?: string | null; reports: number }
interface Option { days: number; storage: string; storageName: string; expectedPrice: number; spoilagePct: number; rentInrPerQtl: number; netInrPerQtl: number }
interface StorageRow { id: string; name: string; type: string; district?: string; distanceKm: number | null; ratePerQtlPerMonth: number; availableT: number; lossPctPerMonth: number; wdra: boolean; solar: boolean; sample: boolean; listed: boolean }
interface HoldSell {
    decision: 'hold' | 'sell_now' | 'no_price'; quantityQtl: number;
    sellNow: { mandi: string; enam: boolean; price: number; netInrPerQtl: number; totalInr: number; source: string };
    hold: null | { days: number; storage: string; storageName: string; storageId?: string; expectedPrice: number; netInrPerQtl: number; gainPerQtl: number; gainTotalInr: number; spoilagePct: number };
    options: Option[]; storage: StorageRow[]; reasons: { code: string; pct?: number; mm?: number; grade?: string; reports?: number }[]; glut: string;
}
interface Grade { _id: string; commodity: string; grade: string; createdAt: string; verifyCode?: string; quantityQtl?: number; priceImpactPct: number }
interface Booking { _id: string; facilityName: string; commodity: string; quantityQtl: number; months: number; estCostInr: number; status: string; createdAt: string; note?: string; userId?: { name: string; phone?: string } }
interface Lot { _id: string; commodity: string; quantityQtl: number; grade?: string; qualityCode?: string; mandi?: string; enam: boolean; status: string; soldPricePerQtl?: number; payoutInr?: number; splits?: { party: string; amountInr: number }[] }

function MandiPage() {
    const { t, num, date, lang } = useI18n();
    const { user } = useAuth();
    const params = useSearchParams();
    const [tab, setTab] = useState<Tab>((TABS as readonly string[]).includes(params.get('tab') || '') ? params.get('tab') as Tab : 'hold');
    const [crop, setCrop] = useState(params.get('crop') || 'Wheat');
    const [qty, setQty] = useState(20);
    const [grade, setGrade] = useState(params.get('grade') || '');
    const [hs, setHs] = useState<HoldSell | null>(null);
    const [prices, setPrices] = useState<PriceRow[]>([]);
    const [grades, setGrades] = useState<Grade[]>([]);
    const [storage, setStorage] = useState<StorageRow[]>([]);
    const [bookings, setBookings] = useState<{ mine: Booking[]; incoming: Booking[] }>({ mine: [], incoming: [] });
    const [lots, setLots] = useState<Lot[]>([]);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [report, setReport] = useState({ mandi: '', price: '', arrivals: 'normal' });
    const [fac, setFac] = useState({ name: '', type: 'solar_cold_room', capacityT: '', ratePerQtlPerMonth: '', commodities: '', wdraRegistered: false, solarPowered: true });

    const loadHold = useCallback(async () => {
        setBusy(true); setErr(null);
        try { const r = await mandiAPI.holdSell(crop, qty, grade || undefined); setHs(r.data.data); } catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    }, [crop, qty, grade]);
    const loadPrices = useCallback(() => mandiAPI.prices(crop).then((r) => setPrices(r.data.data.rows)).catch((e) => setErr(apiError(e))), [crop]);
    const loadGrades = useCallback(() => mandiAPI.grades().then((r) => setGrades(r.data.data)).catch(() => { }), []);
    const loadStorage = useCallback(() => { mandiAPI.storage(crop).then((r) => setStorage(r.data.data)).catch(() => { }); mandiAPI.bookings().then((r) => setBookings(r.data.data)).catch(() => { }); }, [crop]);
    const loadLots = useCallback(() => mandiAPI.lots().then((r) => setLots(r.data.data)).catch(() => { }), []);

    useEffect(() => {
        if (tab === 'hold') loadHold();
        if (tab === 'prices') loadPrices();
        if (tab === 'certs') loadGrades();
        if (tab === 'storage') loadStorage();
        if (tab === 'lots') { loadLots(); loadGrades(); }
    }, [tab, loadHold, loadPrices, loadGrades, loadStorage, loadLots]);

    const book = async (id: string, months = 1) => {
        try { await mandiAPI.book(id, { commodity: crop, quantityQtl: qty, months, qualityCode: grades.find((g) => g.commodity === crop && g.verifyCode)?.verifyCode }); loadStorage(); setTab('storage'); }
        catch (e) { setErr(apiError(e)); }
    };
    const say = () => {
        if (!hs) return;
        const text = hs.decision === 'hold' && hs.hold
            ? t('mandi.sayHold', { crop: t('crop.' + crop), days: hs.hold.days, place: hs.hold.storage === 'home' ? t('mandi.atHome') : hs.hold.storageName, gain: num(hs.hold.gainTotalInr) })
            : t('mandi.saySell', { crop: t('crop.' + crop), mandi: hs.sellNow.mandi, price: num(hs.sellNow.price), total: num(hs.sellNow.totalInr) });
        speak(text, lang);
    };

    return (
        <div>
            <Navbar title={t('nav.mandi')} subtitle={t('mandi.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
                    <div><label className="label">{t('lens.commodity')}</label><select className="select" value={crop} onChange={(e) => setCrop(e.target.value)}>{CROPS.map((c) => <option key={c} value={c}>{t('crop.' + c)}</option>)}</select></div>
                    <div><label className="label">{t('mandi.qty')}</label><input className="input" type="number" min="1" value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value)))} style={{ width: 110 }} /></div>
                    <div><label className="label">{t('mandi.grade')}</label><select className="select" value={grade} onChange={(e) => setGrade(e.target.value)}><option value="">{t('mandi.ungraded')}</option>{['A', 'FAQ', 'B', 'C'].map((g) => <option key={g} value={g}>{g}</option>)}</select></div>
                    <Link href={`/lens?mode=grain&crop=${crop}`} className="btn-secondary" style={{ fontSize: '0.8125rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Award size={14} /> {t('mandi.gradeNow')}</Link>
                </div>
                <div className="scrollbar-hide" style={{ display: 'flex', gap: '0.375rem', overflowX: 'auto' }}>
                    {TABS.map((k) => {
                        const Icon = { hold: Scale, prices: Store, certs: Award, storage: Warehouse, lots: Package }[k];
                        return <button key={k} onClick={() => setTab(k)} style={{ ...pill, background: tab === k ? 'var(--color-green-600)' : 'white', color: tab === k ? 'white' : 'var(--color-gray-700)', border: tab === k ? 'none' : '1px solid var(--color-gray-200)' }}><Icon size={14} /> {t('mandi.tab.' + k)}</button>;
                    })}
                </div>
                {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem' }}>{err}</div>}

                {tab === 'hold' && (
                    <div className="card">
                        {busy && <div style={{ display: 'flex', gap: '0.5rem' }}><Loader2 size={16} className="animate-spin" /> {t('common.loading')}</div>}
                        {hs && hs.decision !== 'no_price' && !busy && (
                            <>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                                    <div>
                                        <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-gray-500)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{t('mandi.advice')}</div>
                                        <div style={{ fontSize: '1.375rem', fontWeight: 800, color: hs.decision === 'hold' ? 'var(--color-solar-700)' : 'var(--color-green-700)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            {hs.decision === 'hold' ? <Clock size={22} /> : <TrendingUp size={22} />}
                                            {hs.decision === 'hold' && hs.hold ? t('mandi.holdDays', { n: hs.hold.days }) : t('mandi.sellToday')}
                                        </div>
                                    </div>
                                    <button className="btn-secondary" onClick={say} style={{ display: 'inline-flex', gap: '0.3rem', alignItems: 'center', fontSize: '0.8125rem' }}><Volume2 size={14} /> {t('feas.listen')}</button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3" style={{ marginTop: '0.875rem' }}>
                                    <div style={box}>
                                        <div style={boxTitle}>{t('mandi.ifSellNow')}</div>
                                        <div style={{ fontSize: '0.8125rem' }}>{hs.sellNow.mandi}{hs.sellNow.enam && <span style={tag}>e-NAM</span>}</div>
                                        <div style={{ fontSize: '1.125rem', fontWeight: 700 }}>₹{num(hs.sellNow.totalInr)}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>₹{num(hs.sellNow.price)}/{t('mandi.qtl')} · {t('mandi.net')} ₹{num(hs.sellNow.netInrPerQtl)} · {t('mandi.src.' + hs.sellNow.source)}</div>
                                    </div>
                                    {hs.hold && (
                                        <div style={{ ...box, background: 'var(--color-solar-50)' }}>
                                            <div style={boxTitle}>{t('mandi.ifHold', { n: hs.hold.days })}</div>
                                            <div style={{ fontSize: '0.8125rem' }}>{hs.hold.storage === 'home' ? t('mandi.atHome') : hs.hold.storageName}</div>
                                            <div style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--color-green-700)' }}>+₹{num(hs.hold.gainTotalInr)}</div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('mandi.expect', { p: num(hs.hold.expectedPrice) })} · {t('mandi.spoil', { pct: hs.hold.spoilagePct })}</div>
                                            {hs.hold.storageId && <button className="btn-primary" style={{ marginTop: '0.5rem', fontSize: '0.75rem' }} onClick={() => book(hs.hold!.storageId!, Math.max(1, Math.round(hs.hold!.days / 30)))}>{t('mandi.bookThis')}</button>}
                                        </div>
                                    )}
                                </div>
                                <div style={{ marginTop: '0.75rem', fontSize: '0.8125rem' }}>
                                    {hs.reasons.map((r, i) => <div key={i} style={{ padding: '0.15rem 0' }}>• {t('mandi.r.' + r.code, { pct: r.pct ?? '', mm: r.mm ?? '', grade: r.grade ?? '', n: r.reports ?? '' })}</div>)}
                                </div>
                                <details style={{ marginTop: '0.75rem' }}>
                                    <summary style={{ fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer' }}>{t('mandi.allOptions')}</summary>
                                    <table style={{ width: '100%', fontSize: '0.75rem', marginTop: '0.5rem', borderCollapse: 'collapse' }}>
                                        <thead><tr style={{ textAlign: 'left', color: 'var(--color-gray-500)' }}><th>{t('mandi.when')}</th><th>{t('mandi.where')}</th><th style={{ textAlign: 'right' }}>{t('mandi.expPrice')}</th><th style={{ textAlign: 'right' }}>{t('mandi.spoilCol')}</th><th style={{ textAlign: 'right' }}>{t('mandi.netQtl')}</th></tr></thead>
                                        <tbody>{hs.options.map((o, i) => <tr key={i} style={{ borderTop: '1px solid var(--color-gray-100)' }}><td>{o.days ? t('mandi.inDays', { n: o.days }) : t('common.today')}</td><td>{o.storage === 'home' ? t('mandi.atHome') : o.storageName}</td><td style={{ textAlign: 'right' }}>₹{num(o.expectedPrice)}</td><td style={{ textAlign: 'right' }}>{o.spoilagePct}%</td><td style={{ textAlign: 'right', fontWeight: 700 }}>₹{num(o.netInrPerQtl)}</td></tr>)}</tbody>
                                    </table>
                                </details>
                                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.625rem' }}>{t('mandi.disclaimer')}</div>
                            </>
                        )}
                        {hs?.decision === 'no_price' && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('mandi.noPrice')}</div>}
                    </div>
                )}

                {tab === 'prices' && (
                    <div className="card">
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.25rem' }}><IntegrationBadge k="arrivals" /></div>
                        {prices.map((p) => (
                            <div key={p.mandi} style={row}>
                                <MapPin size={15} color="var(--color-green-700)" />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{lang === 'hi' && p.hi ? p.hi : p.mandi}{p.enam && <span style={tag}>e-NAM</span>}{p.arrivals && <span style={{ ...tag, background: p.arrivals === 'heavy' ? 'var(--color-red-50)' : 'var(--color-gray-100)', color: p.arrivals === 'heavy' ? 'var(--color-red-600)' : 'var(--color-gray-600)' }}>{t('mandi.arr.' + p.arrivals)}</span>}</div>
                                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{p.distanceKm != null ? `${p.distanceKm} km · ${t('mandi.transport')} ₹${p.transportInrPerQtl}/${t('mandi.qtl')} · ` : ''}{t('mandi.src.' + p.source)}{p.asOf ? ` · ${String(p.asOf).slice(0, 10)}` : ''}</div>
                                </div>
                                <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 700 }}>₹{num(p.price)}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-green-700)' }}>{t('mandi.net')} ₹{num(p.netInrPerQtl)}</div></div>
                            </div>
                        ))}
                        <div style={{ marginTop: '1rem', borderTop: '1px solid var(--color-gray-200)', paddingTop: '0.75rem' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.875rem', marginBottom: '0.5rem' }}>{t('mandi.reportTitle')}</div>
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <select className="select" value={report.mandi} onChange={(e) => setReport({ ...report, mandi: e.target.value })}><option value="">{t('mandi.pickMandi')}</option>{prices.map((p) => <option key={p.mandi} value={p.mandi}>{p.mandi}</option>)}</select>
                                <input className="input" type="number" placeholder={t('mandi.pricePh')} value={report.price} onChange={(e) => setReport({ ...report, price: e.target.value })} />
                                <select className="select" value={report.arrivals} onChange={(e) => setReport({ ...report, arrivals: e.target.value })}>{['light', 'normal', 'heavy'].map((a) => <option key={a} value={a}>{t('mandi.arr.' + a)}</option>)}</select>
                                <button className="btn-primary" disabled={!report.mandi || !(Number(report.price) > 0)} onClick={async () => { await mandiAPI.report({ crop, mandi: report.mandi, price: Number(report.price), arrivals: report.arrivals }); setReport({ mandi: '', price: '', arrivals: 'normal' }); loadPrices(); }}>{t('mandi.send')}</button>
                            </div>
                        </div>
                    </div>
                )}

                {tab === 'certs' && (
                    <div className="card">
                        {!grades.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('mandi.noGrades')} <Link href={`/lens?mode=grain&crop=${crop}`} style={{ color: 'var(--color-green-700)', fontWeight: 600 }}>{t('mandi.gradeNow')}</Link></div>}
                        {grades.map((g) => (
                            <div key={g._id} style={row}>
                                <div style={{ fontSize: '1.25rem', fontWeight: 800, width: 48, color: g.grade === 'C' ? 'var(--color-red-600)' : 'var(--color-green-700)' }}>{g.grade}</div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{t('crop.' + g.commodity)}{g.quantityQtl ? ` · ${g.quantityQtl} ${t('mandi.qtl')}` : ''}</div>
                                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{date(g.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}{g.verifyCode ? ` · ${g.verifyCode}` : ` · ${t('mandi.notIssued')}`}</div>
                                </div>
                                {g.verifyCode ? (
                                    <>
                                        <Link href={`/v/${g.verifyCode}`} className="btn-secondary" style={{ fontSize: '0.75rem' }}><ShieldCheck size={13} /></Link>
                                        <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={() => downloadFile(mandiAPI.certPdfPath(g._id), `AgroVolt-Quality-${g.verifyCode}.pdf`)}><FileDown size={13} /></button>
                                    </>
                                ) : (
                                    <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={async () => { const q = Number(prompt(t('lens.lotQty')) || 0); if (q > 0) { await mandiAPI.certify(g._id, q).catch((e) => setErr(apiError(e))); loadGrades(); } }}>{t('lens.issueCert')}</button>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {tab === 'storage' && (
                    <>
                        <div className="card">
                            <div style={{ fontWeight: 700, fontSize: '0.9375rem', marginBottom: '0.5rem' }}>{t('mandi.nearStorage', { crop: t('crop.' + crop) })}</div>
                            {!storage.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                            {storage.map((s) => (
                                <div key={s.id} style={row}>
                                    {s.solar ? <Sun size={16} color="var(--color-solar-600)" /> : s.type.includes('cold') ? <Snowflake size={16} color="#3b82f6" /> : <Warehouse size={16} color="var(--color-gray-600)" />}
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{s.name}{s.wdra && <span style={tag}>WDRA · e-NWR</span>}{s.sample && <span style={{ ...tag, background: 'var(--color-gray-100)', color: 'var(--color-gray-600)' }}>{t('mandi.sample')}</span>}</div>
                                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{t('mandi.storeType.' + s.type)} · {s.distanceKm ?? '—'} km · ₹{s.ratePerQtlPerMonth}/{t('mandi.qtl')}/{t('feas.month')} · {t('mandi.lossMo', { pct: s.lossPctPerMonth })} · {num(s.availableT)} t {t('mandi.free')}</div>
                                    </div>
                                    <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={() => book(s.id)}>{t('mandi.book')}</button>
                                </div>
                            ))}
                        </div>
                        <div className="card">
                            <div style={{ fontWeight: 700, fontSize: '0.9375rem', marginBottom: '0.5rem' }}>{t('mandi.myBookings')}</div>
                            {!bookings.mine.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                            {bookings.mine.map((b) => (
                                <div key={b._id} style={row}>
                                    <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{b.facilityName}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{b.quantityQtl} {t('mandi.qtl')} {t('crop.' + b.commodity)} · {b.months} {t('feas.month')} · ₹{num(b.estCostInr)}{b.note ? ` · ${t('mandi.sampleNote')}` : ''}</div></div>
                                    <span style={statusTag(b.status)}>{t('mandi.st.' + b.status)}</span>
                                    {b.status === 'requested' && <button className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={async () => { await mandiAPI.updateBooking(b._id, 'cancelled'); loadStorage(); }}>{t('common.cancel')}</button>}
                                </div>
                            ))}
                        </div>
                        {user && OPERATOR.includes(user.role) && (
                            <div className="card">
                                <div style={{ fontWeight: 700, fontSize: '0.9375rem', marginBottom: '0.5rem' }}>{t('mandi.incoming')}</div>
                                {!bookings.incoming.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                                {bookings.incoming.map((b) => (
                                    <div key={b._id} style={row}>
                                        <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{b.userId?.name} · {b.quantityQtl} {t('mandi.qtl')} {t('crop.' + b.commodity)}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{b.facilityName} · {b.months} {t('feas.month')} · ₹{num(b.estCostInr)}</div></div>
                                        <span style={statusTag(b.status)}>{t('mandi.st.' + b.status)}</span>
                                        {b.status === 'requested' && <><button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={async () => { await mandiAPI.updateBooking(b._id, 'accepted'); loadStorage(); }}>{t('mandi.accept')}</button><button className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={async () => { await mandiAPI.updateBooking(b._id, 'rejected'); loadStorage(); }}>{t('mandi.reject')}</button></>}
                                    </div>
                                ))}
                                <div style={{ fontWeight: 700, fontSize: '0.875rem', margin: '1rem 0 0.5rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}><Plus size={15} /> {t('mandi.listFacility')}</div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <input className="input" placeholder={t('mandi.facName')} value={fac.name} onChange={(e) => setFac({ ...fac, name: e.target.value })} />
                                    <select className="select" value={fac.type} onChange={(e) => setFac({ ...fac, type: e.target.value })}>{['solar_cold_room', 'cold_storage', 'warehouse_wdra', 'warehouse', 'ventilated_store'].map((x) => <option key={x} value={x}>{t('mandi.storeType.' + x)}</option>)}</select>
                                    <input className="input" type="number" placeholder={t('mandi.capacityT')} value={fac.capacityT} onChange={(e) => setFac({ ...fac, capacityT: e.target.value })} />
                                    <input className="input" type="number" placeholder={t('mandi.rate')} value={fac.ratePerQtlPerMonth} onChange={(e) => setFac({ ...fac, ratePerQtlPerMonth: e.target.value })} />
                                    <input className="input" placeholder={t('mandi.commodities')} value={fac.commodities} onChange={(e) => setFac({ ...fac, commodities: e.target.value })} />
                                    <label style={{ fontSize: '0.75rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                                        <span><input type="checkbox" checked={fac.solarPowered} onChange={(e) => setFac({ ...fac, solarPowered: e.target.checked })} /> {t('mandi.solarPowered')}</span>
                                        <span><input type="checkbox" checked={fac.wdraRegistered} onChange={(e) => setFac({ ...fac, wdraRegistered: e.target.checked })} /> WDRA</span>
                                    </label>
                                </div>
                                <button className="btn-primary" style={{ marginTop: '0.5rem', fontSize: '0.8125rem' }} onClick={async () => {
                                    try { await mandiAPI.listFacility({ ...fac, capacityT: Number(fac.capacityT), ratePerQtlPerMonth: Number(fac.ratePerQtlPerMonth), commodities: fac.commodities.split(',').map((x) => x.trim()).filter(Boolean) }); setFac({ ...fac, name: '', capacityT: '', ratePerQtlPerMonth: '', commodities: '' }); loadStorage(); }
                                    catch (e) { setErr(apiError(e)); }
                                }}>{t('mandi.list')}</button>
                            </div>
                        )}
                    </>
                )}

                {tab === 'lots' && (
                    <div className="card">
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.75rem' }}>
                            <button className="btn-primary" style={{ fontSize: '0.8125rem' }} onClick={async () => {
                                const cert = grades.find((g) => g.commodity === crop && g.verifyCode);
                                await mandiAPI.createLot({ commodity: crop, quantityQtl: qty, qualityCode: cert?.verifyCode, enam: true }).catch((e) => setErr(apiError(e)));
                                loadLots();
                            }}><Plus size={14} /> {t('mandi.newLot', { qty, crop: t('crop.' + crop) })}</button>
                            <a href="https://enam.gov.in/web/" target="_blank" rel="noreferrer" style={{ fontSize: '0.8125rem', color: 'var(--color-green-700)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>e-NAM <ExternalLink size={13} /></a>
                            <IntegrationBadge k="enam" />
                        </div>
                        {!lots.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                        {lots.map((l) => (
                            <div key={l._id} style={row}>
                                <Package size={16} color="var(--color-green-700)" />
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{l.quantityQtl} {t('mandi.qtl')} {t('crop.' + l.commodity)}{l.grade ? ` · ${t('mandi.grade')} ${l.grade}` : ''}{l.enam && <span style={tag}>e-NAM</span>}</div>
                                    <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{l.qualityCode || t('mandi.noCert')}{l.status === 'sold' ? ` · ₹${num(l.soldPricePerQtl)}/${t('mandi.qtl')} → ₹${num(l.payoutInr)}` : ''}{l.splits?.length ? ` · ${l.splits.map((s) => `${s.party} ₹${num(s.amountInr)}`).join(', ')}` : ''}</div>
                                </div>
                                <span style={statusTag(l.status)}>{t('mandi.lot.' + l.status)}</span>
                                {l.status !== 'sold' && <button className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={async () => { const p = Number(prompt(t('mandi.soldPrice')) || 0); if (p > 0) { await mandiAPI.sold(l._id, p); loadLots(); } }}>{t('mandi.markSold')}</button>}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

const pill: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0, padding: '0.45rem 0.85rem', borderRadius: '999px', fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer' };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.625rem', padding: '0.625rem 0', borderBottom: '1px solid var(--color-gray-100)' };
const box: React.CSSProperties = { background: 'var(--color-gray-50)', borderRadius: 'var(--radius-lg)', padding: '0.75rem' };
const boxTitle: React.CSSProperties = { fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-gray-500)', textTransform: 'uppercase', marginBottom: '0.25rem' };
const tag: React.CSSProperties = { marginLeft: '0.375rem', fontSize: '0.5625rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: '999px', background: 'var(--color-green-50)', color: 'var(--color-green-700)' };
const statusTag = (s: string): React.CSSProperties => ({ ...tag, marginLeft: 0, background: ['accepted', 'stored', 'sold', 'listed'].includes(s) ? 'var(--color-green-50)' : ['rejected', 'cancelled'].includes(s) ? 'var(--color-red-50)' : 'var(--color-solar-50)', color: ['accepted', 'stored', 'sold', 'listed'].includes(s) ? 'var(--color-green-700)' : ['rejected', 'cancelled'].includes(s) ? 'var(--color-red-600)' : 'var(--color-solar-700)' });

export default function MandiRoute() {
    return <Suspense fallback={null}><MandiPage /></Suspense>;
}
