'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Compass, Loader2, MapPin, Search, Sparkles, CalendarClock } from 'lucide-react';
import MatchEvidence, { EligibilityChip, ScoreBadge } from '@/components/ai/MatchEvidence';
import { SCORE_NOTE, type MatchResult } from '@/lib/hybridMatch';
import type { JobSummary } from '@/lib/server/matching';

interface Row { job: JobSummary; match: MatchResult | null; relevance?: number }
interface ListResp { total: number; page: number; limit: number; semantic: boolean; results: Row[] }

const card = 'p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 shadow-sm';
const fmt = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : d);

function JobRow({ r }: { r: Row }) {
  return (
    <li className={`${card} flex gap-4`}>
      {r.match ? <ScoreBadge score={r.match.score} /> : r.relevance != null ? <span className="inline-flex flex-col items-center justify-center w-14 h-14 rounded-2xl border border-slate-200 bg-slate-50 text-slate-700 shrink-0"><span className="text-lg font-bold leading-none">{r.relevance}</span><span className="text-[9px] uppercase tracking-wide mt-0.5">relevance</span></span> : null}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <Link href={r.job.url} className="font-semibold text-slate-900 hover:text-brand-800">{r.job.title}{r.job.department && !r.job.title.toLowerCase().includes(r.job.department.replace(/^department of /i, '').toLowerCase()) ? ` — ${r.job.department}` : ''}</Link>
            <p className="text-sm text-slate-600">{r.job.institute}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {r.job.featured && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gold-50 text-gold-900 border border-gold-200">Featured</span>}
            {r.job.urgent && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-crimson-50 text-crimson-700 border border-crimson-200">Urgent</span>}
            {r.match && <EligibilityChip state={r.match.eligibility} />}
          </div>
        </div>
        <p className="text-xs text-slate-500 flex flex-wrap gap-3">{r.job.location && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />{r.job.location}</span>}{r.job.deadline && <span className="inline-flex items-center gap-1"><CalendarClock className="w-3 h-3" />Apply by {fmt(r.job.deadline)}</span>}</p>
        {r.match && <MatchEvidence m={r.match} />}
      </div>
    </li>
  );
}

/** Candidate: recommended vacancies with an explainable match score, and semantic job search. */
export default function MatchesPage() {
  const [rec, setRec] = useState<ListResp | null>(null);
  const [recErr, setRecErr] = useState('');
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState<ListResp | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchErr, setSearchErr] = useState('');

  const load = useCallback(async () => {
    setRec(null); setRecErr('');
    const r = await fetch(`/api/ai/matching/recommendations?limit=20${all ? '&all=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (r.ok) setRec(d); else setRecErr(d.error || 'Could not load your matches.');
  }, [all]);
  useEffect(() => { load(); }, [load]);

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true); setSearchErr('');
    const r = await fetch('/api/ai/matching/search', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) setSearch(d); else setSearchErr(d.error || 'Search failed.');
  };

  const mode = (s: boolean) => (s ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">Semantic matching</span> : <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200" title="The semantic model is not connected yet; matches use keywords and the UGC rules.">Keyword matching</span>);

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div className="space-y-1">
        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2"><Compass className="w-7 h-7 text-gold-500" /> Your job matches</h1>
        <p className="text-sm text-slate-600 max-w-3xl">Open vacancies ranked for your profile: the UGC eligibility rules (checked separately), how closely your research and teaching match the advertisement, and your experience. Open “Show the evidence” to see exactly why. {SCORE_NOTE}</p>
      </div>

      <form onSubmit={runSearch} className={`${card} space-y-2`}>
        <label htmlFor="msearch" className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Sparkles className="w-4 h-4 text-gold-600" /> Search in your own words</label>
        <div className="flex gap-2">
          <input id="msearch" value={q} onChange={e => setQ(e.target.value)} maxLength={300} placeholder="e.g. assistant professor posts in machine learning or data science in South India" className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-100" />
          <button disabled={busy || q.trim().length < 2} className="px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Search</button>
        </div>
        {searchErr && <p className="text-sm text-crimson-700">{searchErr}</p>}
      </form>

      {search && (
        <section className="space-y-3" aria-label="Search results">
          <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-slate-900">{search.total} result{search.total === 1 ? '' : 's'} for “{q}”</h2>{mode(search.semantic)}<button type="button" onClick={() => setSearch(null)} className="text-xs font-semibold text-slate-600 underline">Clear</button></div>
          {search.results.length === 0 ? <p className="text-sm text-slate-600">No open vacancy matches that yet. Try other words, or set a job alert.</p> : <ul className="space-y-3">{search.results.map(r => <JobRow key={r.job.id} r={r} />)}</ul>}
        </section>
      )}

      <section className="space-y-3" aria-label="Recommended for you">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2"><h2 className="font-semibold text-slate-900">Recommended for you</h2>{rec && mode(rec.semantic)}</div>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Also show posts I may not meet</label>
        </div>
        {recErr ? (
          <div className={`${card} text-sm text-slate-700 space-y-2`}><p>{recErr}</p>{/switched off|profile/i.test(recErr) && <Link href="/candidate/profile" className="font-semibold text-brand-800 underline">Open your profile</Link>}</div>
        ) : !rec ? <div className={`${card} text-sm text-slate-500 flex items-center gap-2`}><Loader2 className="w-4 h-4 animate-spin" /> Matching your profile with open vacancies…</div>
          : rec.results.length === 0 ? <div className={`${card} text-sm text-slate-600`}>No close matches right now. Add your research interests, subjects and experience to your <Link href="/candidate/profile" className="underline text-brand-800">profile</Link> so we can match you better.</div>
          : <ul className="space-y-3">{rec.results.map(r => <JobRow key={r.job.id} r={r} />)}</ul>}
      </section>
    </div>
  );
}
