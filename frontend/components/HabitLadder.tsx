'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n';
import { habitAPI } from '@/lib/api';
import { Flame, CheckCircle2, Circle, IndianRupee } from 'lucide-react';

interface Ladder { streak: number; best: number; items: { freq: string; key: string; done: boolean; href: string; crop?: string; count?: number }[]; money: { total: number; parts: Record<string, number> } }

/** Frequency ladder: what to do today / this week / this season / this year, streak and ₹ this month. */
export default function HabitLadder() {
    const { t, num } = useI18n();
    const [l, setL] = useState<Ladder | null>(null);
    useEffect(() => { habitAPI.ladder(true).then((r) => setL(r.data.data)).catch(() => { }); }, []);
    if (!l) return null;
    return (
        <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Flame size={22} color={l.streak ? '#f97316' : 'var(--color-gray-300)'} />
                    <div><div style={{ fontWeight: 800, fontSize: '1.125rem' }}>{t('habit.streak', { n: l.streak })}</div><div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}>{t('habit.best', { n: l.best })}</div></div>
                </div>
                {l.money.total > 0 && (
                    <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)' }}><IndianRupee size={11} /> {t('habit.money')}</div>
                        <div style={{ fontWeight: 800, fontSize: '1.125rem', color: 'var(--color-green-700)' }}>₹{num(l.money.total)}</div>
                        <div style={{ fontSize: '0.625rem', color: 'var(--color-gray-500)' }}>{Object.entries(l.money.parts).map(([k, v]) => `${t('habit.part.' + k)} ₹${num(v)}`).join(' · ')}</div>
                    </div>
                )}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2" style={{ marginTop: '0.75rem' }}>
                {['daily', 'weekly', 'seasonal', 'annual'].map((f) => {
                    const items = l.items.filter((i) => i.freq === f);
                    return (
                        <div key={f} style={{ background: 'var(--color-gray-50)', borderRadius: 'var(--radius-lg)', padding: '0.5rem 0.625rem' }}>
                            <div style={{ fontSize: '0.625rem', fontWeight: 700, color: 'var(--color-gray-500)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{t('habit.f.' + f)}</div>
                            {!items.length && <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-400)' }}>—</div>}
                            {items.map((i) => (
                                <Link key={i.key} href={i.href} style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', fontSize: '0.75rem', color: 'var(--color-gray-800)', textDecoration: 'none', padding: '0.15rem 0' }}>
                                    {i.done ? <CheckCircle2 size={13} color="var(--color-green-600)" /> : <Circle size={13} color="var(--color-gray-400)" />}
                                    {t('habit.k.' + i.key, { crop: i.crop ? t('crop.' + i.crop) : '', n: i.count ?? '' })}
                                </Link>
                            ))}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
