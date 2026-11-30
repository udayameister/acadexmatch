'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Download, FileSignature, Loader2, RotateCcw, Save, Sparkles } from 'lucide-react';
import { AiAccess, AiHeader, AI_NOTE, aiCall, btn, btn2, canStart, card, input, useAiStatus, type AiStatus } from '@/components/ai/AiGate';
import JobPicker from '@/components/ai/JobPicker';

interface Letter { date: string; recipient: string[]; subject: string; reference: string; salutation: string; paragraphs: string[]; closing: string; signature: string[]; enclosures: string[] }
type Unit = AiStatus['units'][number];

export default function Page() { return <Suspense fallback={null}><CoverLetter /></Suspense>; }

function CoverLetter() {
  const params = useSearchParams();
  const { st, reload } = useAiStatus('cover_letter');
  const [jobId, setJobId] = useState(params.get('job') || '');
  const [note, setNote] = useState('');
  const [unit, setUnit] = useState<Unit | null>(null);
  const [letter, setLetter] = useState<Letter | null>(null);
  const [busy, setBusy] = useState<'' | 'write' | 'save'>('');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);

  // An existing letter for this vacancy (rewrites reuse it, no new payment).
  const existing = st?.units.find(u => u.key === `job:${jobId}`) || null;
  useEffect(() => { if (existing && !unit) { setUnit(existing); setLetter(existing.data.letter as Letter); setNote(String(existing.data.note || '')); } }, [existing, unit]);

  const write = async () => {
    setBusy('write'); setErr(''); setSaved(false);
    try { const d = await aiCall<{ unit: Unit }>('cover_letter', { jobId, note }); setUnit(d.unit); setLetter(d.unit.data.letter as Letter); await reload(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const save = async () => {
    if (!unit || !letter) return;
    setBusy('save'); setErr('');
    try { const d = await aiCall<{ unit: Unit }>('cover_letter', { action: 'save', unit: unit.id, letter }); setUnit(d.unit); setSaved(true); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const runsLeft = unit ? Math.max(0, 4 - unit.runs) : 0;
  const ready = !!jobId && (unit ? runsLeft > 0 : canStart(st));
  const set = (patch: Partial<Letter>) => { setLetter(l => (l ? { ...l, ...patch } : l)); setSaved(false); };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <AiHeader icon={FileSignature} title="AI cover letter" intro="Choose a vacancy: AI writes a one-page formal letter (“To, The Principal… Sub: Application for the post of…”) from your profile and that advertisement. Edit any line, then download it as PDF or Word." />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-6 items-start">
        <section className={`${card} space-y-4`}>
          <h2 className="font-semibold text-slate-900">1. The vacancy</h2>
          <JobPicker value={jobId} onChange={id => { setJobId(id); setUnit(null); setLetter(null); }} />
          <h2 className="font-semibold text-slate-900 pt-2">2. Anything to add <span className="font-normal text-slate-500 text-sm">(optional)</span></h2>
          <textarea className={input} rows={4} maxLength={1500} value={note} onChange={e => setNote(e.target.value)} placeholder="True facts or wishes for this letter, e.g. “mention my NBA coordinator work”, “I can join within 30 days”." />
          {!unit && <AiAccess st={st} onPaid={reload} />}
          <button className={`${btn} w-full`} disabled={!ready || !!busy} onClick={write}>
            {busy === 'write' ? <><Loader2 className="w-4 h-4 animate-spin" /> Writing your letter…</> : unit ? <><RotateCcw className="w-4 h-4" /> Rewrite ({runsLeft} left)</> : <><Sparkles className="w-4 h-4" /> Write my cover letter</>}
          </button>
          {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
          <p className="text-[11px] text-slate-500">Your profile is the source of facts: <Link className="underline" href="/candidate/profile">keep it complete</Link> for a stronger letter. {AI_NOTE}</p>
          {!!st?.units.length && (
            <div className="pt-2 border-t border-slate-100">
              <h3 className="text-xs font-semibold text-slate-700 mb-1">Your letters</h3>
              <ul className="text-sm space-y-1">{st.units.slice(0, 8).map(u => <li key={u.id}><button className="text-left text-brand-800 hover:underline" onClick={() => { setJobId(String(u.data.jobId || '')); setUnit(u); setLetter(u.data.letter as Letter); setNote(String(u.data.note || '')); }}>{String(u.data.jobTitle || 'Letter')} · {String(u.data.institute || '')}</button></li>)}</ul>
            </div>
          )}
        </section>

        <section className={`${card} space-y-3`} aria-live="polite">
          {!letter ? <p className="text-sm text-slate-500 py-10 text-center">Your letter will appear here.</p> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900">Your letter <span className="text-xs font-normal text-slate-500">— click any text to edit</span></h2>
                <div className="flex flex-wrap gap-2">
                  <button className={btn2} onClick={save} disabled={!!busy || saved}>{busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {saved ? 'Saved' : 'Save edits'}</button>
                  <a className={btn} href={`/api/ai/doc?unit=${unit!.id}&doc=letter&format=pdf`} onClick={e => { if (!saved && unit) { e.preventDefault(); save().then(() => { location.href = `/api/ai/doc?unit=${unit.id}&doc=letter&format=pdf`; }); } }}><Download className="w-4 h-4" /> PDF</a>
                  <a className={btn2} href={`/api/ai/doc?unit=${unit!.id}&doc=letter&format=docx`} onClick={e => { if (!saved && unit) { e.preventDefault(); save().then(() => { location.href = `/api/ai/doc?unit=${unit.id}&doc=letter&format=docx`; }); } }}><Download className="w-4 h-4" /> Word</a>
                </div>
              </div>
              <article className="border border-slate-200 rounded-xl p-5 sm:p-8 space-y-3 text-[14px] leading-relaxed" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
                <p className="text-right">Date: {letter.date}</p>
                <textarea aria-label="Recipient" className="w-full resize-none border-0 p-0 focus:ring-1 focus:ring-brand-200 rounded" rows={Math.max(3, letter.recipient.length)} value={letter.recipient.join('\n')} onChange={e => set({ recipient: e.target.value.split('\n') })} />
                <p className="font-bold flex gap-1"><span>Sub:</span><input aria-label="Subject" className="flex-1 border-0 p-0 font-bold focus:ring-1 focus:ring-brand-200 rounded" value={letter.subject} onChange={e => set({ subject: e.target.value })} /></p>
                {letter.reference !== undefined && <p className="flex gap-1"><span>Ref:</span><input aria-label="Reference" className="flex-1 border-0 p-0 focus:ring-1 focus:ring-brand-200 rounded" value={letter.reference} placeholder="(advertisement number, if any)" onChange={e => set({ reference: e.target.value })} /></p>}
                <input aria-label="Salutation" className="w-full border-0 p-0 focus:ring-1 focus:ring-brand-200 rounded" value={letter.salutation} onChange={e => set({ salutation: e.target.value })} />
                {letter.paragraphs.map((p, i) => (
                  <textarea key={i} aria-label={`Paragraph ${i + 1}`} className="w-full resize-y border-0 p-0 focus:ring-1 focus:ring-brand-200 rounded text-justify" rows={Math.max(3, Math.ceil(p.length / 85))} value={p} onChange={e => set({ paragraphs: letter.paragraphs.map((x, k) => (k === i ? e.target.value : x)) })} />
                ))}
                <input aria-label="Closing" className="w-full border-0 p-0 focus:ring-1 focus:ring-brand-200 rounded" value={letter.closing} onChange={e => set({ closing: e.target.value })} />
                <textarea aria-label="Signature" className="w-full resize-none border-0 p-0 pt-6 focus:ring-1 focus:ring-brand-200 rounded" rows={Math.max(2, letter.signature.length + 1)} value={letter.signature.join('\n')} onChange={e => set({ signature: e.target.value.split('\n') })} />
                {!!letter.enclosures.length && <div><p className="font-bold">Enclosures:</p><textarea aria-label="Enclosures" className="w-full resize-none border-0 p-0 focus:ring-1 focus:ring-brand-200 rounded" rows={letter.enclosures.length} value={letter.enclosures.join('\n')} onChange={e => set({ enclosures: e.target.value.split('\n') })} /></div>}
              </article>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
