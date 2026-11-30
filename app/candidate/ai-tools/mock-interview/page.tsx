'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Mic, MicOff, Presentation, Sparkles, Trophy } from 'lucide-react';
import { AiAccess, AiHeader, AI_NOTE, aiCall, btn, btn2, canStart, card, input, useAiStatus, useDictation, type AiStatus } from '@/components/ai/AiGate';
import JobPicker from '@/components/ai/JobPicker';

type Unit = AiStatus['units'][number];
interface Q { q: string; area: string; lookFor: string; answer: string; score?: number; feedback?: string; better?: string }
interface Lecture { topic: string; scores: { criterion: string; score: number; comment: string }[]; overall: string; fixes: string[]; timing: string }
const tone = (n: number, max = 10) => (n / max >= 0.7 ? 'text-emerald-700' : n / max >= 0.5 ? 'text-gold-700' : 'text-crimson-700');

export default function Page() { return <Suspense fallback={null}><Mock /></Suspense>; }

function Mock() {
  const params = useSearchParams();
  const { st, reload } = useAiStatus('mock_interview');
  const [unit, setUnit] = useState<Unit | null>(null);
  const [setup, setSetup] = useState({ jobId: params.get('job') || '', post: 'Assistant Professor', subject: '', institution: '' });
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'interview' | 'lecture'>('interview');
  const [lec, setLec] = useState({ topic: '', plan: '' });
  const qs = (unit?.data.questions as Q[]) || [];
  const [answer, setAnswer] = useState('');
  useEffect(() => { setAnswer(qs[i]?.answer || ''); }, [i, unit?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const dict = useDictation(t => setAnswer(a => (a ? `${a} ${t}` : t)));
  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setErr('');
    try { const d = await aiCall<{ unit: Unit }>('mock_interview', body); setUnit(d.unit); return d.unit; } catch (e) { setErr((e as Error).message); return null; } finally { setBusy(''); }
  };
  const saveAnswer = async () => { if (unit && answer !== (qs[i]?.answer || '')) await run('save', { action: 'answer', unit: unit.id, index: i, answer }); };
  const go = async (n: number) => { await saveAnswer(); setI(n); };
  const open = unit && !unit.data.finished;
  const answered = qs.filter(q => q.answer.trim()).length;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <AiHeader icon={Mic} title="AI mock interview" intro="Practise with the questions a selection committee would ask for your subject and post. Answer by typing or speaking; AI scores each answer and tells you what a stronger answer would include. Each session also includes one 10-minute demo-lecture review." />

      {!unit && (
        <section className={`${card} space-y-4`}>
          <h2 className="font-semibold text-slate-900">Set up your interview</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="text-xs text-slate-600">Post<select className={`${input} mt-1`} value={setup.post} onChange={e => setSetup({ ...setup, post: e.target.value })}>{['Assistant Professor', 'Associate Professor', 'Professor', 'Postdoctoral Fellow', 'Head of Department'].map(p => <option key={p}>{p}</option>)}</select></label>
            <label className="text-xs text-slate-600">Subject / department<input className={`${input} mt-1`} value={setup.subject} onChange={e => setSetup({ ...setup, subject: e.target.value })} placeholder="e.g. Computer Science and Engineering" /></label>
            <label className="text-xs text-slate-600">Institution type<select className={`${input} mt-1`} value={setup.institution} onChange={e => setSetup({ ...setup, institution: e.target.value })}><option value="">Any</option>{['Central / State university', 'Autonomous engineering college', 'Arts and science college', 'Deemed / private university', 'IIT / NIT / IIIT'].map(p => <option key={p}>{p}</option>)}</select></label>
          </div>
          <div><p className="text-xs text-slate-600 mb-1">Practise for a specific vacancy (optional)</p><JobPicker value={setup.jobId} onChange={(id, j) => setSetup(s => ({ ...s, jobId: id, subject: s.subject || j?.department || '' }))} /></div>
          <AiAccess st={st} onPaid={reload} />
          <button className={btn} disabled={!canStart(st) || !!busy || (!setup.subject && !setup.jobId)} onClick={async () => { const u = await run('start', setup); if (u) { setI(0); reload(); } }}>{busy === 'start' ? <><Loader2 className="w-4 h-4 animate-spin" /> Preparing the committee’s questions…</> : <><Sparkles className="w-4 h-4" /> Start the interview</>}</button>
          {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
          {!!st?.units.length && (
            <div className="pt-2 border-t border-slate-100"><h3 className="text-xs font-semibold text-slate-700 mb-1">Your interviews</h3>
              <ul className="text-sm space-y-1">{st.units.slice(0, 8).map(u => { const s = u.data.setup as { post?: string; subject?: string } | undefined; return <li key={u.id}><button className="text-brand-800 hover:underline text-left" onClick={() => { setUnit(u); setI(0); }}>{s?.post} · {s?.subject} · {new Date(u.createdAt).toLocaleDateString('en-IN')}{u.data.finished ? ` · scored ${u.data.total}%` : ''}</button></li>; })}</ul>
            </div>
          )}
        </section>
      )}

      {unit && (
        <div className="flex gap-2" role="tablist">
          {([['interview', 'Interview'], ['lecture', 'Demo lecture']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`px-4 py-2 rounded-xl text-sm font-semibold ${tab === k ? 'bg-brand-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>{l}</button>)}
          <button className="ml-auto text-xs text-slate-500 hover:text-brand-700" onClick={() => { setUnit(null); reload(); }}>All interviews</button>
        </div>
      )}

      {!!unit && tab === 'interview' && !!open && !!qs[i] && (
        <section className={`${card} space-y-4`}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Question {i + 1} of {qs.length} · {qs[i].area}</span><span>{answered} answered</span></div>
          <div className="h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-700" style={{ width: `${((i + 1) / qs.length) * 100}%` }} /></div>
          <p className="font-serif text-lg text-slate-900">{qs[i].q}</p>
          <textarea className={input} rows={8} value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Answer as you would to the committee. Aim for 1–2 minutes of speaking (about 150–250 words)." aria-label="Your answer" />
          <div className="flex flex-wrap items-center gap-2">
            {dict.supported && <button className={btn2} onClick={dict.toggle}>{dict.on ? <><MicOff className="w-4 h-4 text-crimson-600" /> Stop speaking</> : <><Mic className="w-4 h-4" /> Speak your answer</>}</button>}
            <span className="text-xs text-slate-500">{answer.trim().split(/\s+/).filter(Boolean).length} words</span>
            <span className="flex-1" />
            <button className={btn2} disabled={i === 0 || !!busy} onClick={() => go(i - 1)}><ArrowLeft className="w-4 h-4" /> Back</button>
            {i < qs.length - 1 ? <button className={btn} disabled={!!busy} onClick={() => go(i + 1)}>Next <ArrowRight className="w-4 h-4" /></button>
              : <button className={btn} disabled={!!busy} onClick={async () => { await saveAnswer(); await run('finish', { action: 'finish', unit: unit.id }); }}>{busy === 'finish' ? <><Loader2 className="w-4 h-4 animate-spin" /> Scoring…</> : <><Trophy className="w-4 h-4" /> Finish and score</>}</button>}
          </div>
          {i < qs.length - 1 && answered >= 3 && <button className="text-xs font-semibold text-brand-800" disabled={!!busy} onClick={async () => { await saveAnswer(); await run('finish', { action: 'finish', unit: unit.id }); }}>Finish now and score the answers so far</button>}
          {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
        </section>
      )}

      {unit && tab === 'interview' && !!unit.data.finished && (
        <section className={`${card} space-y-5`}>
          <div className="flex flex-wrap items-baseline gap-3"><h2 className="font-serif text-2xl font-bold text-slate-900">Your score</h2><span className={`font-serif text-4xl font-bold ${tone(Number(unit.data.total), 100)}`}>{String(unit.data.total)}%</span>{Number(unit.data.answered) < qs.length && <span className="text-sm text-slate-600">all {qs.length} questions · <strong className={tone(Number(unit.data.answeredPct), 100)}>{String(unit.data.answeredPct)}%</strong> on the {String(unit.data.answered)} you answered</span>}</div>
          <p className="text-sm text-slate-700">{String(unit.data.overall || '')}</p>
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100"><h3 className="font-semibold text-emerald-900 mb-1">Strengths</h3><ul className="list-disc pl-5 space-y-0.5 text-emerald-900">{(unit.data.strengths as string[] || []).map((s, k) => <li key={k}>{s}</li>)}</ul></div>
            <div className="p-4 rounded-xl bg-gold-50 border border-gold-200"><h3 className="font-semibold text-gold-900 mb-1">Work on</h3><ul className="list-disc pl-5 space-y-0.5 text-gold-900">{(unit.data.improve as string[] || []).map((s, k) => <li key={k}>{s}</li>)}</ul></div>
          </div>
          <ol className="space-y-4">
            {qs.map((q, k) => (
              <li key={k} className="p-4 rounded-xl border border-slate-200 space-y-2">
                <div className="flex justify-between gap-3"><p className="font-semibold text-slate-900">{k + 1}. {q.q}</p><span className={`font-bold shrink-0 ${tone(q.score ?? 0)}`}>{q.score ?? 0}/10</span></div>
                <p className="text-sm text-slate-600 whitespace-pre-wrap"><span className="font-semibold text-slate-700">Your answer: </span>{q.answer || '(not answered)'}</p>
                {q.feedback && <p className="text-sm text-slate-800"><span className="font-semibold">Feedback: </span>{q.feedback}</p>}
                {q.better && <p className="text-sm text-brand-900 bg-brand-50 rounded-lg p-2"><span className="font-semibold">A stronger answer would include: </span>{q.better}</p>}
              </li>
            ))}
          </ol>
          <p className="text-[11px] text-slate-500">{AI_NOTE}</p>
        </section>
      )}

      {unit && tab === 'lecture' && (
        <section className={`${card} space-y-4`}>
          <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Presentation className="w-5 h-5 text-brand-700" /> 10-minute demo lecture</h2>
          {!unit.data.lecture ? (
            <>
              <p className="text-sm text-slate-600">Write your lesson plan or the script of what you will say (or speak it). AI reviews it like the committee: objectives, structure and timing, subject accuracy, engagement, examples and summary.</p>
              <input className={input} placeholder="Topic, e.g. “Dijkstra’s shortest-path algorithm”" value={lec.topic} onChange={e => setLec({ ...lec, topic: e.target.value })} />
              <LecturePlan value={lec.plan} onChange={plan => setLec(l => ({ ...l, plan }))} onAppend={t => setLec(l => ({ ...l, plan: l.plan ? `${l.plan} ${t}` : t }))} />
              <button className={btn} disabled={!!busy || !lec.topic || lec.plan.length < 150} onClick={() => run('lecture', { action: 'lecture', unit: unit.id, ...lec })}>{busy === 'lecture' ? <><Loader2 className="w-4 h-4 animate-spin" /> Reviewing…</> : <><Sparkles className="w-4 h-4" /> Review my demo lecture</>}</button>
              {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
            </>
          ) : (() => { const L = unit.data.lecture as Lecture; return (
            <div className="space-y-4">
              <p className="text-sm text-slate-700"><strong>{L.topic}.</strong> {L.overall}</p>
              <ul className="grid sm:grid-cols-2 gap-3">{L.scores.map(s => <li key={s.criterion} className="p-3 rounded-xl border border-slate-200 text-sm"><div className="flex justify-between font-semibold text-slate-900"><span>{s.criterion}</span><span className={tone(s.score)}>{s.score}/10</span></div><p className="text-slate-600 mt-1">{s.comment}</p></li>)}</ul>
              <div className="p-4 rounded-xl bg-gold-50 border border-gold-200 text-sm text-gold-900"><h3 className="font-semibold mb-1">Change these first</h3><ol className="list-decimal pl-5 space-y-0.5">{L.fixes.map((f, k) => <li key={k}>{f}</li>)}</ol><p className="mt-2"><strong>Timing:</strong> {L.timing}</p></div>
              <p className="text-[11px] text-slate-500 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> One demo-lecture review per session. {AI_NOTE}</p>
            </div>
          ); })()}
        </section>
      )}
    </div>
  );
}

function LecturePlan({ value, onChange, onAppend }: { value: string; onChange: (v: string) => void; onAppend: (t: string) => void }) {
  const dict = useDictation(onAppend);
  return (
    <div className="space-y-2">
      <textarea className={input} rows={12} value={value} onChange={e => onChange(e.target.value)} placeholder={'Objectives:\n0–2 min: …\n2–6 min: …\n6–9 min: …\n9–10 min: summary and one question to the class'} aria-label="Lesson plan" />
      <div className="flex items-center gap-2 text-xs text-slate-500">{dict.supported && <button type="button" className={btn2} onClick={dict.toggle}>{dict.on ? <><MicOff className="w-4 h-4 text-crimson-600" /> Stop</> : <><Mic className="w-4 h-4" /> Speak it</>}</button>}<span>{value.trim().split(/\s+/).filter(Boolean).length} words (about 1,200 spoken words fill 10 minutes)</span></div>
    </div>
  );
}
