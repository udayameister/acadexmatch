'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2, Scale, ShieldAlert } from 'lucide-react';
import { StorageService } from '@/lib/storage';
import { useCurrentUser, useStorageValue } from '@/lib/useAuth';
import MatchEvidence, { EligibilityChip, ScoreBadge } from '@/components/ai/MatchEvidence';
import { SCORE_NOTE, type MatchResult } from '@/lib/hybridMatch';
import type { Job } from '@/types';

interface Row { applicationId: string; candidateId: string; name: string; designation: string; stage: string; match: MatchResult | null; note: string }
interface Resp { job: { id: string; title: string; institute: string }; semantic: boolean; count: number; rows: Row[] }

/** Institution: applicants for one of its own vacancies, ranked by the hybrid match with the evidence (assistance only). */
export default function MatchingPage() {
  const { user } = useCurrentUser();
  const jobs = useStorageValue<Job[]>(() => StorageService.getJobs(), []);
  const mine = useMemo(() => jobs.filter(j => user?.role === 'super_admin' || (j.instituteId && j.instituteId === user?.instituteId)).sort((a, b) => (b.postedAt || '').localeCompare(a.postedAt || '')), [jobs, user]);
  const [jobId, setJobId] = useState('');
  const [data, setData] = useState<Resp | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const id = typeof window !== 'undefined' ? new URLSearchParams(location.search).get('jobId') : null;
    if (id) setJobId(id);
  }, []);
  useEffect(() => {
    if (!jobId) { setData(null); return; }
    setBusy(true); setErr('');
    fetch(`/api/ai/matching/applicants?jobId=${encodeURIComponent(jobId)}`, { credentials: 'same-origin', cache: 'no-store' })
      .then(async r => { const d = await r.json().catch(() => ({})); if (r.ok) setData(d); else { setData(null); setErr(d.error || 'Could not load the applicants.'); } })
      .finally(() => setBusy(false));
  }, [jobId]);

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-5">
      <div className="space-y-1">
        <Link href="/institute/ats" className="text-xs text-slate-500 hover:text-brand-700 font-medium">← Applicants</Link>
        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2"><Scale className="w-7 h-7 text-gold-500" /> Applicant match ranking</h1>
        <p className="text-sm text-slate-600 max-w-3xl">Applicants for your vacancy ordered by how closely their profile fits the advertisement, with the evidence for every score. Mandatory eligibility (UGC rules) is shown separately.</p>
      </div>
      <p className="p-3 rounded-xl bg-gold-50 border border-gold-200 text-sm text-gold-900 flex gap-2"><ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" /><span>This ranking assists your committee; it does not decide. Nobody is rejected or shortlisted automatically — check the evidence and the documents before any decision. {SCORE_NOTE}</span></p>

      <label className="block text-sm font-semibold text-slate-800">Vacancy
        <select value={jobId} onChange={e => setJobId(e.target.value)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-normal">
          <option value="">Choose one of your vacancies…</option>
          {mine.map(j => <option key={j.id} value={j.id}>{j.title.slice(0, 80)}{j.department ? ` — ${j.department.slice(0, 40)}` : ''}{j.status !== 'published' ? ` (${j.status})` : ''}</option>)}
        </select>
      </label>

      {busy && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Ranking applicants…</p>}
      {err && <p className="text-sm text-crimson-700">{err}</p>}
      {data && !busy && (
        <section className="space-y-3">
          <p className="text-sm text-slate-600">{data.count} applicant{data.count === 1 ? '' : 's'} · {data.semantic ? 'semantic matching' : 'keyword matching (no semantic vector for this vacancy)'}</p>
          {data.rows.length === 0 ? <p className="text-sm text-slate-600">No applications yet.</p> : (
            <ol className="space-y-3">
              {data.rows.map((r, i) => (
                <li key={r.applicationId} className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm flex gap-4">
                  {r.match ? <ScoreBadge score={r.match.score} /> : <span className="w-14 h-14 rounded-2xl border border-slate-200 bg-slate-50 grid place-items-center text-xs text-slate-500 shrink-0">—</span>}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div><p className="font-semibold text-slate-900">{i + 1}. {r.name}</p><p className="text-xs text-slate-500">{r.designation || '—'} · stage: {r.stage.replace(/_/g, ' ')}</p></div>
                      {r.match && <EligibilityChip state={r.match.eligibility} />}
                    </div>
                    {r.match ? <MatchEvidence m={r.match} /> : <p className="text-sm text-slate-600">{r.note}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
