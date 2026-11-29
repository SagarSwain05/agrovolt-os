'use client';

import React, { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { PlugZap } from 'lucide-react';

export type IntegrationKey = 'agristack' | 'enam' | 'p2p' | 'dmrv' | 'arrivals' | 'voice';

/** Subtle status pill for partner-dependent modules: hover (desktop) or tap (mobile) shows the integration status. */
export default function IntegrationBadge({ k }: { k: IntegrationKey }) {
    const { t } = useI18n();
    const [open, setOpen] = useState(false);
    const text = t('integ.' + k);
    return (
        <span style={{ position: 'relative', display: 'inline-flex', verticalAlign: 'middle' }}>
            <button type="button" title={text} aria-label={text} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open); }} onBlur={() => setOpen(false)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', border: '1px solid #c7d2fe', background: '#eef2ff', color: '#4338ca', borderRadius: 999, fontSize: '0.5625rem', fontWeight: 700, padding: '0.1rem 0.45rem', cursor: 'help', letterSpacing: '0.02em', lineHeight: 1.4, whiteSpace: 'nowrap' }}>
                <PlugZap size={10} /> {t('integ.label')}
            </button>
            {open && (
                <span role="tooltip" style={{ position: 'absolute', top: '130%', left: 0, zIndex: 60, width: 250, background: '#1e1b4b', color: 'white', fontSize: '0.6875rem', fontWeight: 500, lineHeight: 1.45, padding: '0.5rem 0.625rem', borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,0.2)' }}>{text}</span>
            )}
        </span>
    );
}
