'use client';

import React, { useState } from 'react';
import { Check, Copy, FileText, Loader2 } from 'lucide-react';
import { aiCall, AiAccess, useAiStatus } from '@/components/ai/AiGate';

export interface AccPayload {
  institution: string; programme: string; course: string; year: string; method: string;
  cos: { co: string; statement?: string; final: number | null; target: number; met: boolean | null }[];
  pos: { code: string; title?: string; value: number | null }[];
}
type Sec = { heading: string; text: string };

function Block({ s }: { s: Sec }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-1">
      <div className="flex justify-between gap-2"><h4 className="font-semibold text-slate-900 text-sm">{s.heading}</h4><button className="text-xs font-semibold text-brand-800 inline-flex items-center gap-1" onClick={async () => { try { await navigator.clipboard.writeText(`${s.heading}\n${s.text}`); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* blocked */ } }}>{ok ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {ok ? 'Copied' : 'Copy'}</button></div>
      <p className="text-sm text-slate-700 whitespace-pre-wrap">{s.text}</p>
    </div>
  );
}

/** NBA SAR Criterion 3 / NAAC 2.6 draft paragraphs from the CO–PO results (numbers only, no student data). */
export default function AccreditationDrafts({ payload }: { payload: AccPayload }) {
  const { st, reload } = useAiStatus('accreditation');
  const [actions, setActions] = useState('');
  const [res, setRes] = useState<{ nba: Sec[]; naac: Sec[]; gaps: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); try { setRes(await aiCall('accreditation', { ...payload, actions })); reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <div className="rounded-2xl border border-brand-100 bg-brand-50/50 p-4 space-y-3">
      <h3 className="font-semibold text-slate-900 flex items-center gap-2"><FileText className="w-5 h-5 text-brand-700" /> Draft the NBA / NAAC write-up</h3>
      <p className="text-xs text-slate-600">AI turns these results into draft paragraphs for NBA SAR Criterion 3 and NAAC SSR 2.6. Only the course details, CO/PO numbers and your notes below are sent — no student names or marks.</p>
      <textarea className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white" rows={3} maxLength={2000} value={actions} onChange={e => setActions(e.target.value)} placeholder="Actions taken for COs below target (e.g. “CO3: two remedial sessions on tree traversal; revised assignment”). The draft uses only what you write here." />
      <div className="flex flex-wrap items-center gap-3"><button onClick={go} disabled={busy} className="px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">{busy && <Loader2 className="w-4 h-4 animate-spin" />} Draft the write-up</button><div className="flex-1 min-w-[200px]"><AiAccess st={st} onPaid={reload} compact /></div></div>
      {err && <p className="text-sm text-crimson-700" role="alert">{err}</p>}
      {res && (
        <div className="space-y-3">
          {!!res.nba.length && <div className="space-y-2"><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">NBA SAR</h4>{res.nba.map((s, i) => <Block key={i} s={s} />)}</div>}
          {!!res.naac.length && <div className="space-y-2"><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">NAAC SSR</h4>{res.naac.map((s, i) => <Block key={i} s={s} />)}</div>}
          {!!res.gaps.length && <div className="p-3 rounded-xl bg-gold-50 border border-gold-200 text-sm text-gold-900"><p className="font-semibold">Still to add</p><ul className="list-disc pl-5">{res.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>}
          <p className="text-[11px] text-slate-500">AI-written draft: check every number and statement against your records, and add the evidence your IQAC keeps.</p>
        </div>
      )}
    </div>
  );
}
