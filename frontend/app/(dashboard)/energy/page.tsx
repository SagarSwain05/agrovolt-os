'use client';

import IntegrationBadge from '@/components/IntegrationBadge';
import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import { useI18n } from '@/lib/i18n';
import { energyAPI, apiError } from '@/lib/api';
import { Plug, Sun, ShoppingCart, FileCheck2, Loader2, Check, X, IndianRupee, MapPin } from 'lucide-react';

interface Quote { pricePerKwh: number; band: { min: number; max: number; commercial: number; feedIn: number }; peakSunHours: number; localSupplyKwh: number; localDemandKwh: number; buyerSavingVsCommercial: number; buyerSavingVsDiesel: number; sellerGainVsFeedIn: number; canSell: boolean; suggestedSurplusKwh: number; note: string }
interface Offer { _id: string; kwhPerDay: number; pricePerKwh: number; window: string; distanceKm?: number; status: string; sellerId?: { name: string } }
interface Demand { _id: string; buyerType: string; kwhPerDay: number; distanceKm?: number; buyerId?: { name: string; organization?: string } }
interface Contract { _id: string; kwhPerDay: number; pricePerKwh: number; startDate: string; endDate: string; status: string; distanceKm: number; sellerId: { _id: string; name: string }; buyerId: { _id: string; name: string; organization?: string } }
interface Settlement { _id: string; day: string; kwh: number; amountInr: number; source: string; status: string; sellerId: string; buyerId: string; upiRef?: string; splits: { party: string; amountInr: number }[] }

const BUYER_TYPES = ['cold_storage', 'atta_chakki', 'dairy_chiller', 'ev_charging', 'msme', 'household', 'other'];

/** "UPI for Kilowatts": sell surplus solar to neighbours within 5 km, or buy it. */
export default function EnergyPage() {
    const { t, num, date } = useI18n();
    const [q, setQ] = useState<Quote | null>(null);
    const [mkt, setMkt] = useState<{ offers: Offer[]; demands: Demand[]; myOffers: Offer[] }>({ offers: [], demands: [], myOffers: [] });
    const [c, setC] = useState<{ contracts: Contract[]; settlements: Settlement[]; totals: { earnedInr: number; spentInr: number; kwhBought: number } }>({ contracts: [], settlements: [], totals: { earnedInr: 0, spentInr: 0, kwhBought: 0 } });
    const [me, setMe] = useState<string>('');
    const [offer, setOffer] = useState({ kwh: '', price: '' });
    const [demand, setDemand] = useState({ type: 'cold_storage', kwh: '' });
    const [err, setErr] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const [a, b, d] = await Promise.all([energyAPI.quote().catch(() => null), energyAPI.market().catch(() => null), energyAPI.contracts().catch(() => null)]);
        if (a) { setQ(a.data.data); setOffer((o) => ({ ...o, kwh: o.kwh || String(a.data.data.suggestedSurplusKwh || '') })); }
        if (b) setMkt(b.data.data);
        if (d) setC(d.data.data);
    }, []);
    useEffect(() => { load(); try { setMe(JSON.parse(localStorage.getItem('agrovolt_user') || '{}')._id || ''); } catch { /* ignore */ } }, [load]);
    const run = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await fn(); await load(); } catch (e) { setErr(apiError(e)); } finally { setBusy(false); } };

    return (
        <div>
            <Navbar title={t('nav.energy')} subtitle={t('p2p.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {q && (
                    <div className="card" style={{ background: 'linear-gradient(135deg,#fffbeb,#ecfdf5)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                            <div>
                                <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--color-solar-700)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.35rem' }}><Plug size={12} /> {t('p2p.todayPrice')} <IntegrationBadge k="p2p" /></div>
                                <div style={{ fontSize: '1.75rem', fontWeight: 800 }}>₹{q.pricePerKwh}<span style={{ fontSize: '0.875rem', fontWeight: 500 }}>/kWh</span></div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-600)' }}>{t('p2p.band', { min: q.band.min, max: q.band.max })} · ☀ {q.peakSunHours} h · {t('p2p.book', { s: num(q.localSupplyKwh), d: num(q.localDemandKwh) })}</div>
                            </div>
                            <div style={{ fontSize: '0.8125rem', lineHeight: 1.8 }}>
                                <div>🏭 {t('p2p.buyerSaves', { a: q.buyerSavingVsCommercial, b: q.buyerSavingVsDiesel })}</div>
                                <div>🌾 {t('p2p.sellerGains', { a: q.sellerGainVsFeedIn })}</div>
                            </div>
                        </div>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.5rem' }}>{q.note}</div>
                    </div>
                )}
                {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem' }}>{err}</div>}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="card">
                        <div style={h}><Sun size={16} /> {t('p2p.sell')}</div>
                        {q?.canSell ? (
                            <>
                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
                                    <div><label className="label">{t('p2p.kwhDay')}</label><input className="input" type="number" value={offer.kwh} onChange={(e) => setOffer({ ...offer, kwh: e.target.value })} /></div>
                                    <div><label className="label">₹/kWh</label><input className="input" type="number" step="0.05" value={offer.price} placeholder={String(q.pricePerKwh)} onChange={(e) => setOffer({ ...offer, price: e.target.value })} /></div>
                                    <button className="btn-primary" disabled={busy || !(Number(offer.kwh) > 0)} onClick={() => run(() => energyAPI.offer({ kwhPerDay: Number(offer.kwh), pricePerKwh: Number(offer.price) || undefined }))}>{t('p2p.list')}</button>
                                </div>
                                <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.25rem' }}>{t('p2p.suggested', { kwh: q.suggestedSurplusKwh })}</div>
                                {mkt.myOffers.map((o) => <div key={o._id} style={row}><span style={{ flex: 1, fontSize: '0.8125rem' }}>{o.kwhPerDay} kWh/{t('feas.day')} · ₹{o.pricePerKwh} · {o.window}</span><button className="btn-secondary" style={sm} onClick={() => run(() => energyAPI.updateOffer(o._id, { status: o.status === 'active' ? 'paused' : 'active' }))}>{o.status === 'active' ? t('p2p.pause') : t('p2p.resume')}</button></div>)}
                                <div style={{ fontWeight: 600, fontSize: '0.8125rem', marginTop: '0.75rem' }}>{t('p2p.buyersNear')}</div>
                                {!mkt.demands.length && <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                                {mkt.demands.map((d) => <div key={d._id} style={row}><MapPin size={13} /><span style={{ fontSize: '0.75rem' }}>{d.buyerId?.organization || d.buyerId?.name} · {t('p2p.type.' + d.buyerType)} · {d.kwhPerDay} kWh/{t('feas.day')} · {d.distanceKm} km</span></div>)}
                            </>
                        ) : <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('p2p.noSolar')}</div>}
                    </div>
                    <div className="card">
                        <div style={h}><ShoppingCart size={16} /> {t('p2p.buy')}</div>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div><label className="label">{t('p2p.iAm')}</label><select className="select" value={demand.type} onChange={(e) => setDemand({ ...demand, type: e.target.value })}>{BUYER_TYPES.map((x) => <option key={x} value={x}>{t('p2p.type.' + x)}</option>)}</select></div>
                            <div><label className="label">{t('p2p.kwhDay')}</label><input className="input" type="number" value={demand.kwh} onChange={(e) => setDemand({ ...demand, kwh: e.target.value })} style={{ width: 100 }} /></div>
                            <button className="btn-secondary" disabled={busy || !(Number(demand.kwh) > 0)} onClick={() => run(() => energyAPI.demand({ buyerType: demand.type, kwhPerDay: Number(demand.kwh) }))}>{t('p2p.post')}</button>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '0.8125rem', marginTop: '0.75rem' }}>{t('p2p.sellersNear')}</div>
                        {!mkt.offers.length && <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)' }}>{t('p2p.noneNear')}</div>}
                        {mkt.offers.map((o) => (
                            <div key={o._id} style={row}>
                                <span style={{ flex: 1, fontSize: '0.8125rem' }}>{o.sellerId?.name} · {o.kwhPerDay} kWh/{t('feas.day')} · <b>₹{o.pricePerKwh}</b> · {o.distanceKm} km</span>
                                <button className="btn-primary" style={sm} disabled={busy} onClick={() => { const k = Number(prompt(t('p2p.howMuch'), String(Math.min(o.kwhPerDay, Number(demand.kwh) || o.kwhPerDay))) || 0); if (k > 0) run(() => energyAPI.propose({ offerId: o._id, kwhPerDay: k, days: 30 })); }}>{t('p2p.propose')}</button>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="card">
                    <div style={h}><FileCheck2 size={16} /> {t('p2p.contracts')} · {t('p2p.earned')} ₹{num(c.totals.earnedInr)} · {t('p2p.spent')} ₹{num(c.totals.spentInr)} ({num(c.totals.kwhBought, 1)} kWh)</div>
                    {!c.contracts.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {c.contracts.map((k) => {
                        const seller = k.sellerId._id === me;
                        return (
                            <div key={k._id} style={row}>
                                <span style={{ flex: 1, fontSize: '0.8125rem' }}>{seller ? `→ ${k.buyerId.organization || k.buyerId.name}` : `← ${k.sellerId.name}`} · {k.kwhPerDay} kWh/{t('feas.day')} @ ₹{k.pricePerKwh} · {k.startDate} → {k.endDate}</span>
                                <span style={{ fontSize: '0.6875rem', fontWeight: 700 }}>{t('p2p.st.' + k.status)}</span>
                                {seller && k.status === 'proposed' && <><button className="btn-primary" style={sm} onClick={() => run(() => energyAPI.decide(k._id, 'active'))}><Check size={12} /></button><button className="btn-secondary" style={sm} onClick={() => run(() => energyAPI.decide(k._id, 'rejected'))}><X size={12} /></button></>}
                                {['proposed', 'active'].includes(k.status) && <button className="btn-secondary" style={sm} onClick={() => run(() => energyAPI.decide(k._id, 'cancelled'))}>{t('common.cancel')}</button>}
                            </div>
                        );
                    })}
                    {c.settlements.length > 0 && <div style={{ fontWeight: 600, fontSize: '0.8125rem', margin: '0.75rem 0 0.25rem' }}><IndianRupee size={13} /> {t('p2p.bills')}</div>}
                    {c.settlements.map((s) => (
                        <div key={s._id} style={{ ...row, fontSize: '0.75rem' }}>
                            <span style={{ flex: 1 }}>{date(s.day)} · {s.kwh} kWh ({t('p2p.src.' + s.source)}) · ₹{num(s.amountInr, 2)}{s.splits.length > 1 ? ` · ${s.splits.map((x) => `${x.party} ₹${num(x.amountInr, 2)}`).join(' / ')}` : ''}</span>
                            <span style={{ fontWeight: 700, color: s.status === 'paid' ? 'var(--color-green-700)' : 'var(--color-solar-700)' }}>{s.status === 'paid' ? `✓ ${s.upiRef}` : t('p2p.due')}</span>
                            {s.status === 'due' && s.buyerId === me && <button className="btn-primary" style={sm} onClick={() => { const ref = prompt(t('p2p.upiRef')); if (ref) run(() => energyAPI.pay(s._id, ref)); }}>{t('p2p.pay')}</button>}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
const h: React.CSSProperties = { fontWeight: 700, fontSize: '0.9375rem', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.625rem', flexWrap: 'wrap' };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.45rem 0', borderBottom: '1px solid var(--color-gray-100)' };
const sm: React.CSSProperties = { fontSize: '0.6875rem', padding: '0.3rem 0.6rem' };
