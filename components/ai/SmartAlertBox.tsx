'use client';

import React, { useState } from 'react';
import { BellPlus, Loader2, Sparkles } from 'lucide-react';
import { StorageService } from '@/lib/storage';
import { DEFAULT_FILTERS } from '@/lib/jobFilter';
import { INDIAN_STATES, DESIGNATIONS, INSTITUTE_TYPES } from '@/components/FacetedFilter';
import { aiCall, AiAccess, useAiStatus } from '@/components/ai/AiGate';
import type { AlertFrequency, JobSearchFilters } from '@/types';

const CATEGORIES = ['Unreserved (UR / General)', 'OBC - Non Creamy Layer', 'Scheduled Caste (SC)', 'Scheduled Tribe (ST)', 'Economically Weaker Section (EWS)', 'Persons with Benchmark Disabilities (PwD)', 'Open to All Categories'];
interface Proposal { name: string; keywords: string[]; state: string; designation: string; instituteType: string; reservationCategory: string; netSletOnly: boolean; phdOnly: boolean; frequency: AlertFrequency }

/** "Describe the posts you want" → job alerts the candidate reviews and creates. */
export default function SmartAlertBox({ slots, onDone }: { slots: number; onDone: (msg: string) => void }) {
  const { st, reload } = useAiStatus('smart_alert');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<{ alerts: Proposal[]; notSupported: string[] } | null>(null);
  const [pick, setPick] = useState<boolean[]>([]);
  const ask = async () => {
    setBusy(true); setErr(''); setRes(null);
    try {
      const opts = { states: INDIAN_STATES.filter(x => x !== DEFAULT_FILTERS.state), designations: DESIGNATIONS.filter(x => x !== DEFAULT_FILTERS.designation), instituteTypes: INSTITUTE_TYPES.filter(x => x !== DEFAULT_FILTERS.instituteType), categories: CATEGORIES };
      const d = await aiCall<{ alerts: Proposal[]; notSupported: string[] }>('smart_alert', { text, options: opts });
      setRes(d); setPick(d.alerts.map((_, i) => i < slots)); reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const create = () => {
    if (!res) return;
    let n = 0;
    for (const [i, a] of res.alerts.entries()) {
      if (!pick[i]) continue;
      const filters: JobSearchFilters = { search: a.keywords.join(', '), state: a.state || DEFAULT_FILTERS.state, designation: a.designation || DEFAULT_FILTERS.designation, instituteType: a.instituteType || DEFAULT_FILTERS.instituteType, reservationCategory: a.reservationCategory || DEFAULT_FILTERS.reservationCategory, netSletOnly: a.netSletOnly, phdOnly: a.phdOnly };
      const r = StorageService.saveJobAlert({ name: a.name, filters, frequency: a.frequency });
      if (r.success) n++; else { setErr(r.error || 'Could not save an alert.'); break; }
    }
    if (n) { onDone(`${n} alert${n === 1 ? '' : 's'} created from your description.`); setRes(null); setText(''); }
  };
  const row = (a: Proposal) => [a.keywords.join(', '), a.designation, a.state, a.instituteType, a.reservationCategory, a.netSletOnly && 'NET/SET required', a.phdOnly && 'Ph.D. required', a.frequency].filter(Boolean).join(' · ');
  return (
    <section id="ai" className="p-6 rounded-2xl bg-gradient-to-br from-white to-gold-50/60 border border-gold-200 shadow-sm space-y-3 scroll-mt-20">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><Sparkles className="w-4 h-4 text-gold-600" /> Describe it in your own words</h2>
      <textarea className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-sm" rows={2} maxLength={600} value={text} onChange={e => setText(e.target.value)} placeholder="e.g. Assistant Professor CSE posts in Tamil Nadu or Kerala, government-aided, weekly email" />
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy || text.trim().length < 5 || slots < 1} onClick={ask} className="px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Make my alerts</button>
        <div className="flex-1 min-w-[200px]"><AiAccess st={st} onPaid={reload} compact /></div>
      </div>
      {err && <p className="text-sm text-crimson-700" role="alert">{err}</p>}
      {res && (
        <div className="space-y-2">
          <p className="text-sm text-slate-700">Check these before creating them:</p>
          <ul className="space-y-2">{res.alerts.map((a, i) => (
            <li key={i}><label className="flex items-start gap-2 p-3 rounded-xl bg-white border border-slate-200 text-sm"><input type="checkbox" className="mt-1" checked={!!pick[i]} onChange={e => setPick(p => p.map((x, k) => (k === i ? e.target.checked : x)))} /><span><strong className="text-slate-900">{a.name}</strong><span className="block text-xs text-slate-600">{row(a)}</span></span></label></li>
          ))}</ul>
          {!!res.notSupported.length && <p className="text-xs text-gold-900 bg-gold-50 border border-gold-200 rounded-lg p-2">Alerts can’t filter on: {res.notSupported.join('; ')}. Check these in each vacancy.</p>}
          <button disabled={!pick.some(Boolean)} onClick={create} className="px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"><BellPlus className="w-4 h-4" /> Create {pick.filter(Boolean).length} alert{pick.filter(Boolean).length === 1 ? '' : 's'}</button>
        </div>
      )}
    </section>
  );
}
