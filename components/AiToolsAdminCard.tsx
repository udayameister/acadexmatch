'use client';

import React, { useEffect, useState } from 'react';
import { BookCheck, Loader2, Save, Sparkles, Upload } from 'lucide-react';

interface F { key: string; name: string; short: string; audience: string; enabled: boolean; price: number; perDay: number; unit: string; stats: { runs: number; failures: number; tokensIn: number; tokensOut: number } }
interface L { key: string; name: string; uploaded: boolean; uploadedAt: string; source: string; count: number }
const WHO: Record<string, string> = { candidate: 'Candidates', institution: 'Institutions', everyone: 'Everyone (free tools)' };

/** Administrator: AI features — on/off, price per use, daily limit, usage — and the official journal lists. */
export default function AiToolsAdminCard() {
  const [d, setD] = useState<{ configured: boolean; problem?: { at: string; message: string } | null; features: F[]; lists: L[] } | null>(null);
  const [edit, setEdit] = useState<Record<string, { price: string; perDay: string }>>({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [src, setSrc] = useState<Record<string, string>>({});
  useEffect(() => { fetch('/api/admin/ai-tools', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(setD); }, []);
  const post = async (body: Record<string, unknown>, note: string) => {
    setBusy(String(body.feature)); setMsg('');
    const r = await fetch('/api/admin/ai-tools', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy('');
    if (r.ok) { setD(j); setMsg(note); setEdit({}); } else setMsg(j.error || 'Could not save.');
  };
  const upload = async (list: string, file: File | undefined) => {
    if (!file) return;
    setBusy(`list-${list}`); setMsg('');
    const fd = new FormData(); fd.append('list', list); fd.append('file', file); fd.append('source', src[list] || '');
    const r = await fetch('/api/admin/ai-tools', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    setBusy('');
    if (r.ok) { setD(x => (x ? { ...x, lists: j.lists } : x)); setMsg(`Loaded ${j.count.toLocaleString('en-IN')} journals.`); } else setMsg(j.error || 'Upload failed.');
  };
  if (!d) return <section className="p-5 rounded-2xl bg-white border border-slate-200"><Loader2 className="w-5 h-5 animate-spin text-brand-700" /></section>;
  const inp = 'w-20 px-2 py-1.5 rounded-lg border border-slate-200 text-sm';
  return (
    <section className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Sparkles className="w-5 h-5 text-gold-500" /> AI features</h3>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${d.configured ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-gold-50 text-gold-900 border-gold-200'}`}>{d.configured ? 'AI key set' : 'Waiting for ANTHROPIC_API_KEY'}</span>
      </div>
      {d.problem && <p role="alert" className="text-sm p-3 rounded-xl bg-crimson-50 border border-crimson-100 text-crimson-800"><strong>AI requests are failing</strong> (since {new Date(d.problem.at).toLocaleString('en-IN')}): {d.problem.message} Every AI feature, including the AI resume builder, is affected until this is fixed.</p>}
      <p className="text-xs text-slate-500">Price 0 = free with the daily limit. Paid features are bought one use at a time (valid 30 days); refunding the payment in Transactions takes the use back. Institution features are included in the institution plan. You can test everything free (10 a day).</p>
      {msg && <p role="status" className="text-sm text-emerald-800">{msg}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead><tr className="text-left text-xs text-slate-500"><th className="p-2">Feature</th><th className="p-2">For</th><th className="p-2">On</th><th className="p-2">Price ₹</th><th className="p-2">Free / day</th><th className="p-2">Use</th><th className="p-2" /></tr></thead>
          <tbody>
            {d.features.map(f => { const e = edit[f.key]; return (
              <tr key={f.key} className="border-t border-slate-100 align-top">
                <td className="p-2"><span className="font-medium text-slate-900">{f.name}</span><span className="block text-xs text-slate-500">{f.unit}</span></td>
                <td className="p-2 text-xs text-slate-600">{WHO[f.audience]}</td>
                <td className="p-2"><input type="checkbox" className="w-4 h-4" checked={f.enabled} disabled={busy === f.key} onChange={ev => post({ feature: f.key, enabled: ev.target.checked }, `${f.name} switched ${ev.target.checked ? 'on' : 'off'}.`)} aria-label={`${f.name} on`} /></td>
                <td className="p-2">{f.audience === 'candidate' ? <input className={inp} inputMode="numeric" value={e?.price ?? String(f.price)} onChange={ev => setEdit(x => ({ ...x, [f.key]: { price: ev.target.value.replace(/\D/g, ''), perDay: x[f.key]?.perDay ?? String(f.perDay) } }))} aria-label={`${f.name} price`} /> : <span className="text-xs text-slate-500">{f.audience === 'institution' ? 'in plan' : 'free'}</span>}</td>
                <td className="p-2"><input className={inp} inputMode="numeric" value={e?.perDay ?? String(f.perDay)} onChange={ev => setEdit(x => ({ ...x, [f.key]: { perDay: ev.target.value.replace(/\D/g, ''), price: x[f.key]?.price ?? String(f.price) } }))} aria-label={`${f.name} daily limit`} /></td>
                <td className="p-2 text-xs text-slate-600 whitespace-nowrap">{f.stats.runs} runs · {f.stats.failures} errors<br />{(f.stats.tokensIn / 1000).toFixed(0)}k in / {(f.stats.tokensOut / 1000).toFixed(0)}k out</td>
                <td className="p-2">{e && <button className="px-3 py-1.5 rounded-lg bg-brand-900 text-white text-xs font-semibold inline-flex items-center gap-1" disabled={busy === f.key} onClick={() => post({ feature: f.key, priceInr: Number(e.price || 0), perDay: Number(e.perDay || 1) }, `${f.name} saved.`)}><Save className="w-3.5 h-3.5" /> Save</button>}</td>
              </tr>
            ); })}
          </tbody>
        </table>
      </div>
      <div className="pt-3 border-t border-slate-100 space-y-3">
        <h4 className="font-semibold text-slate-900 flex items-center gap-2"><BookCheck className="w-4 h-4 text-brand-700" /> Official journal lists (for the ORCID journal check)</h4>
        <p className="text-xs text-slate-500">Upload the latest export as CSV or Excel with a title column (and ISSN if available): the Scopus source list from Elsevier, and the UGC-CARE list. Without a list, candidates see “not checked” — the AI never guesses.</p>
        {d.lists.map(l => (
          <div key={l.key} className="flex flex-wrap items-center gap-3 text-sm">
            <span className="w-44 font-medium text-slate-800">{l.name}</span>
            <span className="text-xs text-slate-600 flex-1 min-w-[200px]">{l.uploaded ? `${l.count.toLocaleString('en-IN')} journals · ${new Date(l.uploadedAt).toLocaleDateString('en-IN')}${l.source ? ` · ${l.source}` : ''}` : 'Not loaded'}</span>
            <input className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs w-56" placeholder="Source and date, e.g. Elsevier, Oct 2026" value={src[l.key] || ''} onChange={e => setSrc(s => ({ ...s, [l.key]: e.target.value }))} />
            <label className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-slate-50">{busy === `list-${l.key}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Upload<input type="file" className="sr-only" accept=".csv,.xlsx,.tsv,.txt" onChange={e => upload(l.key, e.target.files?.[0])} /></label>
          </div>
        ))}
      </div>
    </section>
  );
}
