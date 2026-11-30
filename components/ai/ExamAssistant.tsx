'use client';

import React, { useState } from 'react';
import { ExternalLink, Loader2, MessageCircleQuestion, Send } from 'lucide-react';
import { aiCall, useAiStatus } from '@/components/ai/AiGate';

interface A { q: string; answer: string; found: boolean; sources: { label: string; url: string }[] }

/** Ask about NET/SET dates or funding calls — answered only from the checked data on this page, with sources. */
export default function ExamAssistant({ scope, examples }: { scope: 'exams' | 'funding'; examples: string[] }) {
  const { st } = useAiStatus('exam_assistant');
  const [q, setQ] = useState('');
  const [list, setList] = useState<A[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ask = async (text: string) => {
    const t = text.trim();
    if (t.length < 4 || busy) return;
    setBusy(true); setErr('');
    try { const d = await aiCall<Omit<A, 'q'>>('exam_assistant', { question: t, scope: 'both' }); setList(l => [{ q: t, ...d }, ...l].slice(0, 5)); setQ(''); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (st && !st.enabled) return null;
  return (
    <section className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-brand-50 to-white border border-brand-100 space-y-3" aria-labelledby="ask-h">
      <h2 id="ask-h" className="font-serif text-xl font-bold text-slate-900 flex items-center gap-2"><MessageCircleQuestion className="w-5 h-5 text-brand-700" /> Ask a question</h2>
      <form onSubmit={e => { e.preventDefault(); ask(q); }} className="flex gap-2">
        <input className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white" value={q} onChange={e => setQ(e.target.value)} maxLength={500} placeholder={examples[0]} aria-label="Your question" />
        <button className="px-4 rounded-xl bg-brand-900 hover:bg-brand-800 text-white disabled:opacity-50" disabled={busy || q.trim().length < 4} aria-label="Ask">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}</button>
      </form>
      <div className="flex flex-wrap gap-1.5">{examples.map(x => <button key={x} type="button" disabled={busy} onClick={() => ask(x)} className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs text-slate-700 hover:border-brand-300">{x}</button>)}</div>
      {err && <p className="text-sm text-crimson-700" role="alert">{err}</p>}
      <ul className="space-y-3" aria-live="polite">
        {list.map((a, i) => (
          <li key={i} className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2 text-sm">
            <p className="font-semibold text-slate-900">{a.q}</p>
            <p className="text-slate-700 whitespace-pre-wrap">{a.answer}</p>
            {!!a.sources.length && <p className="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-1">Source: {a.sources.map(s => <a key={s.url + s.label} href={s.url} target="_blank" rel="noopener noreferrer" className="text-brand-800 hover:underline inline-flex items-center gap-0.5">{s.label} <ExternalLink className="w-3 h-3" /></a>)}</p>}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-slate-500">Answers come only from the checked {scope === 'exams' ? 'exam dates and notices' : 'funding calls'} on AcadeXMatch (AI-written, so confirm on the official site). {st && !st.admin ? `${Math.max(0, st.perDay - st.usedToday)} questions left today.` : ''}</p>
    </section>
  );
}
