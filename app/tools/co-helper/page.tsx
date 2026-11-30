'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2, Copy, Loader2, Sparkles } from 'lucide-react';
import ToolPage from '@/components/ToolPage';
import { cardCls, fieldCls } from '@/components/toolsUi';
import { AiAccess, aiCall, useAiStatus } from '@/components/ai/AiGate';
import { BLOOM, coVerb, splitQuestions, tagQuestion, type BloomLevel } from '@/lib/blooms';

interface Co { code: string; statement: string; units: string; level: number | null; verbLevel: number | null; verb: string | null; mismatch: boolean }
const lv = (n: number | null) => (n ? BLOOM[n - 1] : null);

export default function CoHelperPage() {
  const { st, reload } = useAiStatus('co_helper');
  const [course, setCourse] = useState('');
  const [level, setLevel] = useState<'UG' | 'PG'>('UG');
  const [count, setCount] = useState(5);
  const [units, setUnits] = useState('');
  const [cos, setCos] = useState<Co[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [paper, setPaper] = useState('');
  const [copied, setCopied] = useState(false);

  const write = async () => { setBusy(true); setErr(''); try { setCos((await aiCall<{ cos: Co[] }>('co_helper', { course, level, units, count })).cos); reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const editCo = (i: number, statement: string) => setCos(c => c.map((x, k) => { if (k !== i) return x; const t = coVerb(statement); return { ...x, statement, verbLevel: t.level, verb: t.verb, mismatch: x.level != null && t.level != null && t.level !== x.level }; }));
  const toCalculator = () => {
    try {
      const key = 'acx-copo-draft-v1';
      const cur = JSON.parse(localStorage.getItem(key) || '{}');
      const coText = { ...(cur.coText || {}) }; for (const c of cos) coText[c.code] = c.statement;
      localStorage.setItem(key, JSON.stringify({ columns: [], students: [], ...cur, coText, extraCos: [...new Set([...(cur.extraCos || []), ...cos.map(c => c.code)])], info: { ...(cur.info || {}), name: cur.info?.name || course } }));
    } catch { /* storage blocked */ }
    location.href = '/tools/co-po-attainment';
  };

  // Question paper check (no AI): Bloom's level of each question, its CO and marks.
  const qp = useMemo(() => {
    const qs = splitQuestions(paper).map(text => {
      const t = tagQuestion(text);
      const co = (text.match(/\bCO\s*-?\s*(\d{1,2})\b/i) || [])[1];
      const m = (text.match(/[([]\s*(\d{1,3})\s*(?:m|marks?)\b/i) || text.match(/\b(\d{1,3})\s*marks?\b/i) || [])[1];
      return { text, level: t.level, verb: t.verb, co: co ? `CO${Number(co)}` : '', marks: m ? Number(m) : 1 };
    });
    const total = qs.reduce((s, q) => s + q.marks, 0) || 1;
    const byLevel = BLOOM.map(b => { const m = qs.filter(q => q.level === b.level).reduce((s, q) => s + q.marks, 0); return { ...b, marks: m, pct: Math.round((m / total) * 100) }; });
    const coCodes = [...new Set([...cos.map(c => c.code), ...qs.map(q => q.co).filter(Boolean)])].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
    const byCo = coCodes.map(code => { const list = qs.filter(q => q.co === code); const coLevel = cos.find(c => c.code === code)?.level ?? null; return { code, n: list.length, marks: list.reduce((s, q) => s + q.marks, 0), coLevel, below: coLevel ? list.filter(q => q.level != null && q.level < coLevel).length : 0 }; });
    return { qs, total, byLevel, byCo, noCo: qs.filter(q => !q.co).length, untagged: qs.filter(q => !q.level).length, lower: byLevel.slice(0, 2).reduce((s, b) => s + b.pct, 0) };
  }, [paper, cos]);

  return (
    <ToolPage slug="co-helper" title="CO statement and question-paper helper"
      intro={<>Give your <strong>course and its units</strong>: AI writes course outcomes, each beginning with a measurable <strong>Bloom’s verb</strong> at the right level. Then paste a <strong>question paper</strong> to see its Bloom’s spread and which COs it assesses — and send the COs to the <Link className="underline" href="/tools/co-po-attainment">CO–PO calculator</Link>.</>}
      notes={<>
        <p>Course outcomes follow the revised Bloom’s taxonomy (Anderson and Krathwohl, 2001): L1 Remember, L2 Understand, L3 Apply, L4 Analyse, L5 Evaluate, L6 Create. Each CO’s level is checked again against its action verb with our keyword rules; a mismatch is flagged so you can fix the verb.</p>
        <p>The question-paper check needs no AI: each question’s level comes from its verbs, its CO from a tag such as “[CO2]” and its marks from “(10 marks)”. Your university’s blueprint decides the balance you need.</p>
      </>}>
      <section className={`${cardCls} space-y-4`}>
        <h2 className="font-serif text-xl font-bold text-slate-900">1. Write course outcomes</h2>
        <div className="grid sm:grid-cols-[2fr_1fr_1fr] gap-3">
          <label className="text-xs text-slate-600">Course name<input className={`${fieldCls} mt-1`} value={course} onChange={e => setCourse(e.target.value)} placeholder="e.g. Data Structures" /></label>
          <label className="text-xs text-slate-600">Level<select className={`${fieldCls} mt-1`} value={level} onChange={e => setLevel(e.target.value as 'UG')}><option value="UG">Undergraduate</option><option value="PG">Postgraduate</option></select></label>
          <label className="text-xs text-slate-600">Number of COs<select className={`${fieldCls} mt-1`} value={count} onChange={e => setCount(Number(e.target.value))}>{[3, 4, 5, 6, 7, 8].map(n => <option key={n}>{n}</option>)}</select></label>
        </div>
        <label className="block text-xs text-slate-600">Units or syllabus topics<textarea className={`${fieldCls} mt-1`} rows={6} value={units} onChange={e => setUnits(e.target.value)} placeholder={'Unit I: Arrays, linked lists …\nUnit II: Stacks and queues …\nUnit III: Trees …'} /></label>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={write} disabled={busy || !course || units.length < 20} className="px-5 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Write the COs</button>
          <div className="flex-1 min-w-[220px]"><AiAccess st={st} onPaid={reload} compact /></div>
        </div>
        {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
        {!!cos.length && (
          <div className="space-y-2">
            {cos.map((c, i) => { const b = lv(c.level); return (
              <div key={c.code} className="grid grid-cols-[3rem_1fr] sm:grid-cols-[3rem_1fr_9rem] gap-2 items-start">
                <span className="font-bold text-slate-800 pt-2 text-sm">{c.code}</span>
                <textarea className={fieldCls} rows={2} value={c.statement} onChange={e => editCo(i, e.target.value)} aria-label={`${c.code} statement`} />
                <span className="text-xs pt-2 col-start-2 sm:col-start-auto">{b && <span className="font-semibold" style={{ color: b.color }}>{b.code} {b.name}</span>}{c.units && <span className="block text-slate-500">{c.units}</span>}{c.mismatch && <span className="block text-gold-800 inline-flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> verb reads as {lv(c.verbLevel)?.code}</span>}</span>
              </div>
            ); })}
            <div className="flex flex-wrap gap-2 pt-2">
              <button onClick={toCalculator} className="px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-1.5">Use in the CO–PO calculator <ArrowRight className="w-4 h-4" /></button>
              <button onClick={async () => { try { await navigator.clipboard.writeText(cos.map(c => `${c.code}: ${c.statement}`).join('\n')); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ } }} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold inline-flex items-center gap-1.5"><Copy className="w-4 h-4" /> {copied ? 'Copied' : 'Copy'}</button>
            </div>
            <p className="text-[11px] text-slate-500">AI-written: check each CO against your syllabus and your Board of Studies’ format.</p>
          </div>
        )}
      </section>

      <section className={`${cardCls} space-y-4`}>
        <h2 className="font-serif text-xl font-bold text-slate-900">2. Check a question paper</h2>
        <textarea className={fieldCls} rows={8} value={paper} onChange={e => setPaper(e.target.value)} placeholder={'1. Define a stack and list its operations. [CO1] (5 marks)\n2. Analyse the time complexity of quicksort. [CO3] (10 marks)\n…'} aria-label="Question paper" />
        {qp.qs.length > 0 && (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="space-y-2">
              <h3 className="font-semibold text-slate-900 text-sm">Marks by Bloom’s level ({qp.total} marks, {qp.qs.length} questions)</h3>
              {qp.byLevel.map(b => (
                <div key={b.code} className="flex items-center gap-2 text-xs"><span className="w-24 shrink-0 font-semibold" style={{ color: b.color }}>{b.code} {b.name}</span><div className="flex-1 h-3 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${b.pct}%`, background: b.color }} /></div><span className="w-16 text-right tabular-nums">{b.marks} · {b.pct}%</span></div>
              ))}
              <p className="text-xs text-slate-600">Lower-order (L1–L2): {qp.lower}% of marks · higher-order (L3–L6): {100 - qp.lower}%.</p>
            </div>
            <div className="space-y-2 text-sm">
              <h3 className="font-semibold text-slate-900 text-sm">Coverage of COs</h3>
              <table className="w-full text-xs"><thead><tr className="text-left text-slate-500"><th className="py-1">CO</th><th>Questions</th><th>Marks</th><th>Below the CO’s level</th></tr></thead>
                <tbody>{qp.byCo.map(c => <tr key={c.code} className="border-t border-slate-100"><td className="py-1 font-semibold">{c.code}</td><td>{c.n || <span className="text-crimson-700 font-semibold">not assessed</span>}</td><td>{c.marks}</td><td>{c.coLevel ? c.below : '—'}</td></tr>)}</tbody></table>
              <ul className="text-xs space-y-1">
                {qp.noCo > 0 && <li className="text-gold-900 flex gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-px" /> {qp.noCo} question{qp.noCo === 1 ? ' has' : 's have'} no CO tag (write e.g. “[CO2]”).</li>}
                {qp.untagged > 0 && <li className="text-gold-900 flex gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-px" /> {qp.untagged} question{qp.untagged === 1 ? ' has' : 's have'} no clear action verb.</li>}
                {qp.byCo.every(c => c.n > 0) && qp.byCo.length > 0 && <li className="text-emerald-800 flex gap-1"><CheckCircle2 className="w-3.5 h-3.5 mt-px" /> Every CO is assessed.</li>}
              </ul>
            </div>
          </div>
        )}
        {qp.qs.length > 0 && (
          <details className="text-sm"><summary className="cursor-pointer text-brand-800 font-semibold">Each question</summary>
            <ol className="mt-2 space-y-1 list-decimal pl-5 text-xs">{qp.qs.map((q, i) => { const b = lv(q.level as BloomLevel | null); return <li key={i}><span className="text-slate-700">{q.text}</span> <span className="font-semibold" style={{ color: b?.color }}>{b ? `${b.code}${q.verb ? ` (“${q.verb}”)` : ''}` : 'no verb'}</span>{q.co && <span className="text-slate-500"> · {q.co}</span>}</li>; })}</ol>
          </details>
        )}
      </section>
    </ToolPage>
  );
}
