'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, HelpCircle, XCircle } from 'lucide-react';
import { ELIGIBILITY_LABEL, type MatchResult } from '@/lib/hybridMatch';

const STATE = {
  meets: { icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', short: 'Meets requirements' },
  possible: { icon: HelpCircle, cls: 'bg-gold-50 text-gold-900 border-gold-200', short: 'Verification needed' },
  fails: { icon: XCircle, cls: 'bg-crimson-50 text-crimson-700 border-crimson-200', short: 'Does not meet a requirement' },
} as const;

export function EligibilityChip({ state }: { state: MatchResult['eligibility'] }) {
  const s = STATE[state];
  return <span title={ELIGIBILITY_LABEL[state]} className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 whitespace-nowrap ${s.cls}`}><s.icon className="w-3 h-3" />{s.short}</span>;
}

export function ScoreBadge({ score }: { score: number }) {
  const tone = score >= 75 ? 'text-emerald-700 border-emerald-200 bg-emerald-50' : score >= 50 ? 'text-brand-900 border-brand-100 bg-brand-50' : 'text-slate-600 border-slate-200 bg-slate-50';
  return <span className={`inline-flex flex-col items-center justify-center w-14 h-14 rounded-2xl border shrink-0 ${tone}`} aria-label={`Match score ${score} out of 100`}><span className="text-lg font-bold leading-none">{score}</span><span className="text-[9px] uppercase tracking-wide mt-0.5">match</span></span>;
}

const Bar = ({ label, value }: { label: string; value: number }) => (
  <div className="text-[11px] text-slate-600">
    <div className="flex justify-between"><span>{label}</span><span>{value}%</span></div>
    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-brand-800" style={{ width: `${Math.max(2, value)}%` }} /></div>
  </div>
);

/** The explanation and the evidence behind one match (expandable). */
export default function MatchEvidence({ m, defaultOpen = false }: { m: MatchResult; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-700">{m.explanation}</p>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="text-xs font-semibold text-brand-800 inline-flex items-center gap-1">{open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />} {open ? 'Hide' : 'Show'} the evidence</button>
      {open && (
        <div className="grid sm:grid-cols-2 gap-3 p-3 rounded-xl bg-ivory border border-slate-200">
          <div className="space-y-1.5 sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Bar label="Eligibility" value={m.parts.eligibility} />
            <Bar label={m.semanticSource === 'model' ? 'Semantic similarity' : 'Keyword similarity'} value={m.parts.semantic} />
            <Bar label="Research fit" value={m.parts.research} />
            <Bar label="Teaching & experience" value={m.parts.teaching} />
          </div>
          {m.matchingQualifications.length > 0 && <List title="Requirements met" items={m.matchingQualifications} icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />} />}
          {m.matchingResearch.length > 0 && <List title="Shared specialisation" items={m.matchingResearch} icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />} />}
          <List title="Teaching and experience" items={m.teaching} icon={<span className="w-3.5 text-slate-400">•</span>} />
          {m.missing.length > 0 && <List title="Missing or to verify" items={m.missing} icon={<AlertTriangle className="w-3.5 h-3.5 text-gold-600 mt-0.5 shrink-0" />} />}
        </div>
      )}
    </div>
  );
}

function List({ title, items, icon }: { title: string; items: string[]; icon: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold text-slate-800 mb-1">{title}</p>
      <ul className="space-y-0.5">{items.slice(0, 8).map((x, i) => <li key={i} className="text-xs text-slate-600 flex gap-1.5">{icon}<span>{x}</span></li>)}</ul>
    </div>
  );
}
