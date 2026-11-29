'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { Leaf, SunMedium, Layers, Wheat, Factory } from 'lucide-react';

// One camera, many modes: the switcher shown on top of every Lens screen.
const MODES = [
    { id: 'crop', href: '/scan?mode=crop', icon: Leaf, label: 'lens.mode.crop' },
    { id: 'panel', href: '/scan?mode=panel', icon: SunMedium, label: 'lens.mode.panel' },
    { id: 'dual', href: '/lens?mode=dual', icon: Layers, label: 'lens.mode.dual' },
    { id: 'grain', href: '/lens?mode=grain', icon: Wheat, label: 'lens.mode.grain' },
    { id: 'qc', href: '/lens?mode=qc', icon: Factory, label: 'lens.mode.qc' },
];

export default function LensModes({ hide = [] as string[] }) {
    const { t } = useI18n();
    const path = usePathname();
    const params = useSearchParams();
    const current = path.startsWith('/scan') ? (params.get('mode') === 'panel' ? 'panel' : 'crop') : params.get('mode') || 'dual';
    return (
        <div className="scrollbar-hide" style={{ display: 'flex', gap: '0.375rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
            {MODES.filter((m) => !hide.includes(m.id)).map((m) => {
                const on = current === m.id;
                return (
                    <Link key={m.id} href={m.href} style={{
                        display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0, padding: '0.45rem 0.85rem', borderRadius: '999px', fontSize: '0.8125rem', fontWeight: 600, textDecoration: 'none',
                        background: on ? 'var(--color-green-600)' : 'white', color: on ? 'white' : 'var(--color-gray-700)', border: on ? 'none' : '1px solid var(--color-gray-200)',
                    }}><m.icon size={15} /> {t(m.label)}</Link>
                );
            })}
        </div>
    );
}
