'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bot, CheckCircle2, Download, Loader2, Save, ScrollText, Send, Sparkles } from 'lucide-react';
import { AiAccess, AiHeader, AI_NOTE, aiCall, btn, btn2, canStart, card, input, useAiStatus, type AiStatus } from '@/components/ai/AiGate';
import { StorageService } from '@/lib/storage';

type Unit = AiStatus['units'][number];
interface Doc { title: string; sections: { heading: string; paragraphs: string[] }[] }

export default function StatementsPage() {
  const { st, reload } = useAiStatus('statements');
  const [unit, setUnit] = useState<Unit | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [docs, setDocs] = useState<{ research?: Doc; teaching?: Doc }>({});
  const [dirty, setDirty] = useState(false);
  const [show, setShow] = useState<'research' | 'teaching'>('research');
  const end = useRef<HTMLDivElement>(null);
  const msgs = (unit?.data.messages as { role: string; content: string }[]) || [];
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [msgs.length, busy]);
  useEffect(() => { setDocs({ research: unit?.data.research as Doc | undefined, teaching: unit?.data.teaching as Doc | undefined }); setDirty(false); }, [unit?.id, unit?.runs]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setErr('');
    try { const d = await aiCall<{ unit: Unit }>('statements', body); setUnit(d.unit); return d.unit; } catch (e) { setErr((e as Error).message); return null; } finally { setBusy(''); }
  };
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t || !unit || busy) return;
    setText('');
    setUnit(u => (u ? { ...u, data: { ...u.data, messages: [...msgs, { role: 'user', content: t }] } } : u));
    if (!(await run('send', { action: 'message', unit: unit.id, text: t }))) setText(t);
  };
  const name = StorageService.getCurrentUser()?.name || '';
  const doc = docs[show];
  const edit = (si: number, pi: number, v: string) => { setDocs(d => { const x = structuredClone(d[show]!); x.sections[si].paragraphs[pi] = v; return { ...d, [show]: x }; }); setDirty(true); };
  const editHead = (si: number, v: string) => { setDocs(d => { const x = structuredClone(d[show]!); x.sections[si].heading = v; return { ...d, [show]: x }; }); setDirty(true); };
  const save = async () => { if (unit) { await run('save', { action: 'save', unit: unit.id, research: docs.research, teaching: docs.teaching }); setDirty(false); } };
  const dl = (fmt: string) => `/api/ai/doc?unit=${unit?.id}&doc=${show}&format=${fmt}&name=${encodeURIComponent(name)}`;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <AiHeader icon={ScrollText} title="Research statement and teaching philosophy" intro="Many universities and IITs ask for these one-page statements. A short chat collects your real work and classroom examples; AI then writes both. Edit any paragraph and download them as PDF or Word." />
      {!unit ? (
        <section className={`${card} space-y-4 max-w-2xl`}>
          <AiAccess st={st} onPaid={reload} />
          <button className={btn} disabled={!canStart(st) || !!busy} onClick={async () => { if (await run('start', {})) reload(); }}>{busy === 'start' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />} Start the chat</button>
          {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
          {!!st?.units.length && <div className="pt-2 border-t border-slate-100"><h3 className="text-xs font-semibold text-slate-700 mb-1">Your sessions</h3><ul className="text-sm space-y-1">{st.units.slice(0, 6).map(u => <li key={u.id}><button className="text-brand-800 hover:underline" onClick={() => setUnit(u)}>Started {new Date(u.createdAt).toLocaleDateString('en-IN')}{u.data.research ? ' · statements written' : ''}</button></li>)}</ul></div>}
        </section>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6 items-start">
          <section className="min-w-0 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col min-h-[520px] max-h-[78vh]" aria-label="Chat">
            <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-900 flex items-center gap-2"><Bot className="w-5 h-5 text-brand-700" /> Interviewer</div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3" aria-live="polite">
              {msgs.map((m, k) => <div key={k} className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}><div className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-wrap ${m.role === 'user' ? 'bg-brand-900 text-white rounded-br-md' : 'bg-slate-100 text-slate-800 rounded-bl-md'}`}>{m.content}</div></div>)}
              {busy === 'send' && <div className="px-3.5 py-2.5 rounded-2xl bg-slate-100 text-slate-500 text-sm inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Thinking…</div>}
              <div ref={end} />
            </div>
            <form onSubmit={send} className="p-3 border-t border-slate-100 flex gap-2 items-end">
              <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} rows={2} maxLength={2000} className={`${input} resize-none`} placeholder="Type your answer… (Enter to send)" aria-label="Your answer" />
              <button disabled={!text.trim() || !!busy} className="p-3 rounded-xl bg-brand-900 text-white disabled:opacity-40" aria-label="Send"><Send className="w-4 h-4" /></button>
            </form>
          </section>

          <section className={`${card} space-y-3 min-w-0`}>
            {!!unit.data.ready && !docs.research && <p className="text-sm p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5" /> The interviewer has enough to write both statements.</p>}
            <button className={`${btn} w-full`} disabled={!!busy || unit.runs >= 3 || msgs.filter(m => m.role === 'user').length < 2} onClick={() => run('write', { action: 'write', unit: unit.id })}>{busy === 'write' ? <><Loader2 className="w-4 h-4 animate-spin" /> Writing both statements…</> : <><Sparkles className="w-4 h-4" /> {docs.research ? 'Rewrite from the chat' : 'Write my statements'}</>}</button>
            <p className="text-[11px] text-slate-500 -mt-1">{3 - unit.runs} draft{3 - unit.runs === 1 ? '' : 's'} left · answer at least two questions first</p>
            {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
            {doc && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {(['research', 'teaching'] as const).map(k => <button key={k} onClick={() => setShow(k)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${show === k ? 'bg-brand-900 text-white' : 'bg-slate-100 text-slate-700'}`}>{k === 'research' ? 'Research statement' : 'Teaching philosophy'}</button>)}
                  <span className="flex-1" />
                  <button className={btn2} disabled={!dirty || !!busy} onClick={save}><Save className="w-4 h-4" /> {dirty ? 'Save edits' : 'Saved'}</button>
                  <a className={btn2} href={dl('pdf')} onClick={e => { if (dirty) { e.preventDefault(); save().then(() => { location.href = dl('pdf'); }); } }}><Download className="w-4 h-4" /> PDF</a>
                  <a className={btn2} href={dl('docx')} onClick={e => { if (dirty) { e.preventDefault(); save().then(() => { location.href = dl('docx'); }); } }}><Download className="w-4 h-4" /> Word</a>
                </div>
                <article className="border border-slate-200 rounded-xl p-5 space-y-3 text-[14px] leading-relaxed" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
                  <h2 className="text-xl font-bold">{doc.title}</h2>
                  {doc.sections.map((s, si) => (
                    <div key={si} className="space-y-2">
                      <input aria-label="Heading" className="w-full font-bold border-0 p-0 focus:ring-1 focus:ring-brand-200 rounded" value={s.heading} onChange={e => editHead(si, e.target.value)} />
                      {s.paragraphs.map((p, pi) => <textarea key={pi} aria-label="Paragraph" className="w-full border-0 p-0 resize-y focus:ring-1 focus:ring-brand-200 rounded text-justify" rows={Math.max(3, Math.ceil(p.length / 80))} value={p} onChange={e => edit(si, pi, e.target.value)} />)}
                    </div>
                  ))}
                  <p className="text-xs text-slate-500 font-sans">{doc.sections.flatMap(s => s.paragraphs).join(' ').split(/\s+/).length} words</p>
                </article>
                <p className="text-[11px] text-slate-500">{AI_NOTE}</p>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
