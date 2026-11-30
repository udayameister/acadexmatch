'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, HelpCircle, ListOrdered, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { StorageService } from '@/lib/storage';
import { useStorageValue } from '@/lib/useAuth';
import { AiAccess, aiCall, btn, card, input, useAiStatus } from '@/components/ai/AiGate';
import type { Job } from '@/types';

interface Row { ref: string; appId: string; name: string; total: number; table: string; eligible: boolean | null; lines: { label: string; score: number; max: number }[]; gaps: string[]; fit: string; note: string }
const FIT: Record<string, string> = { strong: 'bg-emerald-50 text-emerald-800 border-emerald-200', partial: 'bg-gold-50 text-gold-900 border-gold-200', weak: 'bg-crimson-50 text-crimson-800 border-crimson-100', unclear: 'bg-slate-50 text-slate-600 border-slate-200' };

export default function AiShortlistPage() {
  const { st, reload } = useAiStatus('shortlist');
  const me = StorageService.getCurrentUser();
  const jobs = useStorageValue<Job[]>(() => StorageService.getJobs(), []);
  const mine = useMemo(() => jobs.filter(j => me?.role === 'super_admin' || j.instituteId === me?.instituteId), [jobs, me]);
  const [jobId, setJobId] = useState(() => (typeof window !== 'undefined' ? new URLSearchParams(location.search).get('job') || '' : ''));
  const [res, setRes] = useState<{ ranked: Row[]; notice: string; aiNotes: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); setRes(null); try { setRes(await aiCall('shortlist', { jobId })); reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div>
        <Link href="/institute/ats" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-brand-700 font-medium"><ArrowLeft className="w-3 h-3" /> Applicant pipeline</Link>
        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2"><ListOrdered className="w-7 h-7 text-gold-500" /> AI shortlisting assistant</h1>
        <p className="text-sm text-slate-600 max-w-3xl">Sorts the applicants of one vacancy by the UGC Regulations 2018 academic score (Table 3A for universities, 3B for colleges) and eligibility, and adds an AI note on subject fit. The selection committee decides.</p>
      </div>
      <section className={`${card} space-y-3`}>
        <label className="text-sm font-semibold text-slate-700">Vacancy
          <select className={`${input} mt-1`} value={jobId} onChange={e => { setJobId(e.target.value); setRes(null); }}>
            <option value="">Choose a vacancy…</option>{mine.map(j => <option key={j.id} value={j.id}>{j.title} · {j.applicantCount} applicant{j.applicantCount === 1 ? '' : 's'}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3"><button className={btn} disabled={!jobId || busy} onClick={go}>{busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Scoring applicants…</> : 'Rank the applicants'}</button><div className="flex-1 min-w-[220px]"><AiAccess st={st} onPaid={reload} compact /></div></div>
        {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
        <p className="text-xs text-slate-600 flex gap-2"><ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" /><span><strong>Fairness and data protection (DPDP Act 2023):</strong> scores come only from what applicants entered; the AI subject-fit note is written from degrees, research and teaching only — names, gender, category, age, photo and location are never sent to the AI. Use the ranking to organise review, verify documents, and record the committee’s own reasons.</span></p>
      </section>
      {res && (
        <section className={`${card} space-y-3`}>
          <p className="text-xs text-slate-500">{res.notice}{!res.aiNotes ? ' (The AI subject-fit note could not be written this time; scores are complete.)' : ''}</p>
          <ol className="space-y-3">
            {res.ranked.map((r, i) => (
              <li key={r.appId} className="p-4 rounded-xl border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-8 h-8 rounded-full bg-brand-900 text-white grid place-items-center text-sm font-bold">{i + 1}</span>
                  <span className="font-semibold text-slate-900">{r.name}</span>
                  <span className="font-serif text-xl font-bold text-brand-900">{r.total}<span className="text-xs text-slate-500">/100</span></span>
                  <span className="text-xs inline-flex items-center gap-1">{r.eligible === true ? <><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Meets the rules we can check</> : r.eligible === false ? <><XCircle className="w-4 h-4 text-crimson-600" /> Missing a requirement</> : <><HelpCircle className="w-4 h-4 text-slate-400" /> Profile incomplete</>}</span>
                  <span className={`ml-auto text-xs font-semibold px-2 py-0.5 rounded-full border ${FIT[r.fit] || FIT.unclear}`}>Subject fit: {r.fit}</span>
                </div>
                {r.note && <p className="text-sm text-slate-700">{r.note}</p>}
                {!!r.gaps.length && <ul className="text-xs text-crimson-800 list-disc pl-5">{r.gaps.map((g, k) => <li key={k}>{g}</li>)}</ul>}
                {!!r.lines.length && <p className="text-xs text-slate-500">{r.table}: {r.lines.map(l => `${l.label} ${l.score}/${l.max}`).join(' · ')}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
