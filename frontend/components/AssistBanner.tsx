'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { assistState, endAssist } from '@/lib/assist';
import { UserCheck } from 'lucide-react';

export default function AssistBanner() {
    const { t } = useI18n();
    const [a, setA] = useState<{ name: string; farmer: string } | null>(null);
    useEffect(() => { setA(assistState()); }, []);
    if (!a) return null;
    return (
        <div style={{ background: '#1e3a8a', color: 'white', fontSize: '0.8125rem', padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <UserCheck size={15} /> {t('assist.banner', { op: a.name, farmer: a.farmer })}
            <button onClick={endAssist} style={{ marginLeft: 'auto', background: 'white', color: '#1e3a8a', border: 'none', borderRadius: 999, padding: '0.2rem 0.75rem', fontWeight: 700, cursor: 'pointer' }}>{t('assist.end')}</button>
        </div>
    );
}
