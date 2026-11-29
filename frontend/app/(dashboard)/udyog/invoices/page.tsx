'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Navbar from '@/components/Navbar';
import { useI18n } from '@/lib/i18n';
import { udyogAPI, passportAPI, downloadFile, apiError } from '@/lib/api';
import { Receipt, Plus, Trash2, FileDown, Loader2 } from 'lucide-react';

interface Item { description: string; hsn: string; qty: string; unit: string; rate: string; gstPct: string }
interface Inv { _id: string; number: string; date: string; buyer: { name: string; gstin?: string }; interState: boolean; totals: { taxable: number; cgst: number; sgst: number; igst: number; total: number }; status: string }
interface Month { month: string; invoices: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }
const blank: Item = { description: '', hsn: '', qty: '', unit: 'kg', rate: '', gstPct: '12' };

/** Simple GST invoicing for small units: CGST+SGST within the state, IGST across states, monthly register. */
export default function InvoicesPage() {
    const { t, num, date } = useI18n();
    const [buyer, setBuyer] = useState({ name: '', gstin: '', state: '', address: '' });
    const [items, setItems] = useState<Item[]>([{ ...blank }]);
    const [passport, setPassport] = useState('');
    const [passports, setPassports] = useState<{ verifyCode: string; productName: string }[]>([]);
    const [list, setList] = useState<{ invoices: Inv[]; monthly: Month[] }>({ invoices: [], monthly: [] });
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const load = useCallback(() => udyogAPI.invoices().then((r) => setList(r.data.data)).catch(() => { }), []);
    useEffect(() => { load(); passportAPI.list().then((r) => setPassports(r.data.data)).catch(() => { }); }, [load]);
    const set = (i: number, k: keyof Item, v: string) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
    const preview = items.reduce((s, it) => { const tx = (Number(it.qty) || 0) * (Number(it.rate) || 0); return { taxable: s.taxable + tx, tax: s.tax + tx * (Number(it.gstPct) || 0) / 100 }; }, { taxable: 0, tax: 0 });
    const create = async () => {
        setBusy(true); setErr(null);
        try {
            const r = await udyogAPI.createInvoice({ buyer: { name: buyer.name, gstin: buyer.gstin || undefined, state: buyer.state || undefined, address: buyer.address || undefined }, items: items.filter((x) => x.description).map((x) => ({ ...x, qty: Number(x.qty), rate: Number(x.rate), gstPct: Number(x.gstPct) })), passportCode: passport || undefined });
            await downloadFile(udyogAPI.invoicePdfPath(r.data.data._id), `${r.data.data.number.replace(/\//g, '-')}.pdf`);
            setItems([{ ...blank }]); setBuyer({ name: '', gstin: '', state: '', address: '' }); load();
        } catch (e) { setErr(apiError(e)); } finally { setBusy(false); }
    };
    return (
        <div>
            <Navbar title={t('nav.invoices')} subtitle={t('inv.subtitle')} />
            <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="card">
                    <div style={{ fontWeight: 700, marginBottom: '0.75rem', display: 'flex', gap: '0.35rem', alignItems: 'center' }}><Plus size={16} /> {t('inv.new')}</div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        <div><label className="label">{t('inv.buyer')}</label><input className="input" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} /></div>
                        <div><label className="label">{t('inv.buyerGstin')}</label><input className="input" value={buyer.gstin} onChange={(e) => setBuyer({ ...buyer, gstin: e.target.value.toUpperCase() })} placeholder={t('inv.b2c')} /></div>
                        <div><label className="label">{t('settings.state')}</label><input className="input" value={buyer.state} onChange={(e) => setBuyer({ ...buyer, state: e.target.value })} /></div>
                        <div><label className="label">{t('docf.address')}</label><input className="input" value={buyer.address} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} /></div>
                    </div>
                    <div style={{ marginTop: '0.75rem' }}>
                        {items.map((it, i) => (
                            <div key={i} className="grid grid-cols-6 md:grid-cols-12 gap-2" style={{ marginBottom: '0.375rem' }}>
                                <input className="input col-span-6 md:col-span-4" placeholder={t('inv.item')} value={it.description} onChange={(e) => set(i, 'description', e.target.value)} />
                                <input className="input col-span-2 md:col-span-2" placeholder="HSN" value={it.hsn} onChange={(e) => set(i, 'hsn', e.target.value)} />
                                <input className="input col-span-2 md:col-span-1" type="number" placeholder={t('gp.qty')} value={it.qty} onChange={(e) => set(i, 'qty', e.target.value)} />
                                <input className="input col-span-2 md:col-span-1" placeholder={t('gp.unit')} value={it.unit} onChange={(e) => set(i, 'unit', e.target.value)} />
                                <input className="input col-span-3 md:col-span-2" type="number" placeholder={t('inv.rate')} value={it.rate} onChange={(e) => set(i, 'rate', e.target.value)} />
                                <select className="select col-span-2 md:col-span-1" value={it.gstPct} onChange={(e) => set(i, 'gstPct', e.target.value)}>{['0', '0.25', '3', '5', '12', '18', '28'].map((g) => <option key={g} value={g}>{g}%</option>)}</select>
                                <button className="col-span-1" onClick={() => setItems(items.filter((_, j) => j !== i))} disabled={items.length === 1} style={{ border: 'none', background: 'none', color: 'var(--color-gray-400)' }}><Trash2 size={14} /></button>
                            </div>
                        ))}
                        <button className="btn-secondary" style={{ fontSize: '0.75rem' }} onClick={() => setItems([...items, { ...blank }])}>+ {t('inv.addItem')}</button>
                    </div>
                    <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', marginTop: '0.75rem', flexWrap: 'wrap' }}>
                        <div><label className="label">{t('nav.passport')}</label><select className="select" value={passport} onChange={(e) => setPassport(e.target.value)}><option value="">—</option>{passports.map((p) => <option key={p.verifyCode} value={p.verifyCode}>{p.verifyCode} · {p.productName}</option>)}</select></div>
                        <div style={{ fontSize: '0.875rem' }}>{t('inv.taxable')} ₹{num(preview.taxable, 2)} + GST ₹{num(preview.tax, 2)} = <b>₹{num(preview.taxable + preview.tax, 2)}</b></div>
                        <button className="btn-primary" disabled={busy || !buyer.name || !items.some((x) => x.description && Number(x.qty) > 0)} onClick={create} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Receipt size={14} />} {t('inv.issue')}</button>
                    </div>
                    {err && <div style={{ color: 'var(--color-red-600)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{err}</div>}
                </div>
                {list.monthly.length > 0 && (
                    <div className="card">
                        <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{t('inv.register')}</div>
                        <table style={{ width: '100%', fontSize: '0.75rem', borderCollapse: 'collapse' }}>
                            <thead><tr style={{ textAlign: 'right', color: 'var(--color-gray-500)' }}><th style={{ textAlign: 'left' }}>{t('inv.month')}</th><th>#</th><th>{t('inv.taxable')}</th><th>CGST</th><th>SGST</th><th>IGST</th><th>{t('inv.total')}</th></tr></thead>
                            <tbody>{list.monthly.map((m) => <tr key={m.month} style={{ textAlign: 'right', borderTop: '1px solid var(--color-gray-100)' }}><td style={{ textAlign: 'left' }}>{m.month}</td><td>{m.invoices}</td><td>{num(m.taxable, 2)}</td><td>{num(m.cgst, 2)}</td><td>{num(m.sgst, 2)}</td><td>{num(m.igst, 2)}</td><td><b>{num(m.total, 2)}</b></td></tr>)}</tbody>
                        </table>
                    </div>
                )}
                <div className="card">
                    {!list.invoices.length && <div style={{ fontSize: '0.8125rem', color: 'var(--color-gray-500)' }}>{t('common.none')}</div>}
                    {list.invoices.map((v) => (
                        <div key={v._id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', padding: '0.45rem 0', borderBottom: '1px solid var(--color-gray-100)', fontSize: '0.8125rem' }}>
                            <span style={{ flex: 1 }}><b>{v.number}</b> · {v.buyer.name} · {date(v.date)} · {v.interState ? 'IGST' : 'CGST+SGST'}</span>
                            <b>₹{num(v.totals.total, 2)}</b>
                            <select className="select" value={v.status} onChange={async (e) => { await udyogAPI.invoiceStatus(v._id, e.target.value); load(); }} style={{ width: 110, fontSize: '0.75rem' }}>{['issued', 'paid', 'cancelled'].map((s) => <option key={s} value={s}>{t('inv.st.' + s)}</option>)}</select>
                            <button className="btn-primary" style={{ fontSize: '0.75rem' }} onClick={() => downloadFile(udyogAPI.invoicePdfPath(v._id), `${v.number.replace(/\//g, '-')}.pdf`)}><FileDown size={13} /></button>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
