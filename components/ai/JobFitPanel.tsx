'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronDown, FileSignature, HelpCircle, Mic, Target, XCircle } from 'lucide-react';
import { explainFit } from '@/lib/profileScore';
import type { CandidateProfile, Job } from '@/types';

/** "Why don't I qualify?" for one vacancy, plus the AI cover letter and mock interview for it. */
export default function JobFitPanel({ job, profile }: { job: Job; profile: CandidateProfile }) {
  const fit = useMemo(() => explainFit(profile, job), [profile, job]);
  const [open, setOpen] = useState(true);
  const head = fit.eligible === true ? { cls: 'bg-emerald-50 border-emerald-200 text-emerald-900', text: `You meet the ${fit.post} rules we can check` }
    : fit.eligible === false ? { cls: 'bg-gold-50 border-gold-200 text-gold-900', text: `You don’t meet every ${fit.post} rule yet` }
      : { cls: 'bg-slate-50 border-slate-200 text-slate-800', text: 'Complete your profile for a full check' };
  return (
    <section className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden" aria-labelledby="fit-h">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full p-5 flex items-center justify-between gap-2 text-left" aria-expanded={open}>
        <span id="fit-h" className="font-serif font-bold text-slate-900 text-lg flex items-center gap-2"><Target className="w-5 h-5 text-brand-700" /> Do I qualify?</span>
        <ChevronDown className={`w-4 h-4 text-slate-500 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-5 pb-5 space-y-4 text-sm">
          <p className={`p-3 rounded-xl border font-semibold ${head.cls}`}>{head.text}</p>
          <ul className="space-y-2">
            {fit.lines.map((l, i) => (
              <li key={i} className="flex gap-2">
                {l.ok === true ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" /> : l.ok === false ? <XCircle className="w-4 h-4 mt-0.5 shrink-0 text-crimson-600" /> : <HelpCircle className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" />}
                <span className="text-slate-700">{l.text}</span>
              </li>
            ))}
          </ul>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-baseline justify-between"><span className="font-semibold text-slate-800">Your shortlisting score</span><span className="font-serif text-2xl font-bold text-brand-900">{fit.score.total}<span className="text-sm text-slate-500"> / 100</span></span></div>
            <p className="text-xs text-slate-500 mb-2">UGC Regulations 2018, {fit.score.table}. Committees usually shortlist the highest scores; there is no fixed pass mark.</p>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">{fit.score.lines.map(l => <li key={l.label} className="flex justify-between gap-2"><span className="text-slate-600 truncate">{l.label}</span><span className="font-semibold tabular-nums">{l.score}/{l.max}</span></li>)}</ul>
          </div>
          {!!fit.todo.length && (
            <div>
              <h3 className="font-semibold text-slate-900 mb-1">What you can do</h3>
              <ul className="list-disc pl-5 space-y-1 text-slate-700">{fit.todo.map((t, i) => <li key={i}>{t.href ? <Link href={t.href} className="hover:underline">{t.text}</Link> : t.text}</li>)}</ul>
            </div>
          )}
          <p className="text-[11px] text-slate-500">Worked out from your profile and this advertisement with the UGC rules — no AI. The official notification and your documents decide.</p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Link href={`/candidate/ai-tools/cover-letter?job=${encodeURIComponent(job.id)}`} className="px-3 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"><FileSignature className="w-4 h-4" /> AI cover letter</Link>
            <Link href={`/candidate/ai-tools/mock-interview?job=${encodeURIComponent(job.id)}`} className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"><Mic className="w-4 h-4" /> Mock interview</Link>
          </div>
        </div>
      )}
    </section>
  );
}
