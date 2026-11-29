'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { useFarm } from '@/lib/farm';
import { packAPI, farmAPI } from '@/lib/api';
import { Globe2 } from 'lucide-react';

interface Pack { id: string; name: { en: string; hi: string; or: string }; states: string[]; agroClimate: string }

/** Regional pack (agro-climatic zone): auto-detected from the state, overridable. */
export default function PackSwitcher() {
    const { t, lang } = useI18n();
    const { farm, refresh } = useFarm();
    const [packs, setPacks] = useState<Pack[]>([]);
    const [mine, setMine] = useState<string>('');
    useEffect(() => { packAPI.list().then((r) => setPacks(r.data.data)).catch(() => { }); packAPI.mine().then((r) => setMine(r.data.data.id)).catch(() => { }); }, [farm?._id]);
    const override = (farm as unknown as { packId?: string })?.packId || '';
    const cur = packs.find((p) => p.id === mine);
    return (
        <div className="card">
            <div style={{ fontWeight: 700, display: 'flex', gap: '0.35rem', alignItems: 'center' }}><Globe2 size={16} /> {t('pack.title')}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--color-gray-500)', margin: '0.25rem 0 0.5rem' }}>{cur ? `${cur.name[lang] || cur.name.en} — ${cur.agroClimate}` : ''}</div>
            <select className="select" value={override} onChange={async (e) => { await farmAPI.update({ packId: e.target.value }); await refresh(); setMine((await packAPI.mine()).data.data.id); }}>
                <option value="">{t('pack.auto')}</option>
                {packs.map((p) => <option key={p.id} value={p.id}>{p.name[lang] || p.name.en} ({p.states.slice(0, 3).join(', ')}{p.states.length > 3 ? '…' : ''})</option>)}
            </select>
            <div style={{ fontSize: '0.6875rem', color: 'var(--color-gray-500)', marginTop: '0.375rem' }}>{t('pack.note')}</div>
        </div>
    );
}
