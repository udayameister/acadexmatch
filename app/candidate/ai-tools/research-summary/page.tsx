'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, BookOpenText, Check, CheckCircle2, Copy, HelpCircle, Loader2, Sparkles, XCircle } from 'lucide-react';
import { AiAccess, AiHeader, AI_NOTE, aiCall, btn, canStart, card, input, useAiStatus } from '@/components/ai/AiGate';
import { StorageService } from '@/lib/storage';
import { parseOrcid } from '@/lib/orcid';

interface Result {
  orcid: string; name: string | null; metrics: { works: number; citations: number; hIndex: number };
  summary: { threeLines: string; profile: string; linkedin: string; keywords: string[] };
  journals: { venue: string; count: number; ugc: boolean | null; scopus: boolean | null }[];
  lists: { key: string; name: string; uploaded: boolean; uploadedAt: string; source: string; count: number }[];
}

function CopyBox({ title, text }: { title: string; text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="p-4 rounded-xl border border-slate-200 space-y-2">
      <div className="flex items-center justify-between"><h3 className="font-semibold text-slate-900 text-sm">{title}</h3>
        <button className="text-xs font-semibold text-brand-800 inline-flex items-center gap-1" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* blocked */ } }}>{ok ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {ok ? 'Copied' : 'Copy'}</button></div>
      <p className="text-sm text-slate-700 whitespace-pre-wrap">{text}</p>
    </div>
  );
}
const Flag = ({ v }: { v: boolean | null }) => (v === null ? <span className="inline-flex items-center gap-1 text-slate-400"><HelpCircle className="w-4 h-4" /> not checked</span> : v ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-4 h-4" /> listed</span> : <span className="inline-flex items-center gap-1 text-crimson-700"><XCircle className="w-4 h-4" /> not found</span>);

export default function ResearchSummaryPage() {
  const { st, reload } = useAiStatus('paper_profile');
  const [orcid, setOrcid] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const me = StorageService.getCurrentUser();
    const p = me ? StorageService.getCandidateProfileByUserId(me.id) : null;
    if (p?.scholarLinks?.orcid) setOrcid(parseOrcid(p.scholarLinks.orcid) || p.scholarLinks.orcid);
  }, []);
  const go = async () => {
    setBusy(true); setErr('');
    try { setRes(await aiCall<Result>('paper_profile', { orcid })); reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const flagged = res?.journals.filter(j => j.ugc === false && j.scopus !== true) || [];

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <AiHeader icon={BookOpenText} title="Research summary from ORCID" intro="From the public works on your ORCID record, AI writes a three-line research summary, a short profile for applications and your LinkedIn “About” text. Each journal is also checked against the official UGC-CARE and Scopus lists we hold." />
      <section className={`${card} space-y-3`}>
        <label className="text-sm font-semibold text-slate-700" htmlFor="orcid">Your ORCID iD</label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input id="orcid" className={`${input} font-mono`} value={orcid} onChange={e => setOrcid(e.target.value)} placeholder="0000-0002-1825-0097" />
          <button className={`${btn} shrink-0`} disabled={busy || !parseOrcid(orcid) || !canStart(st)} onClick={go}>{busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Reading your works…</> : <><Sparkles className="w-4 h-4" /> Summarise my research</>}</button>
        </div>
        <AiAccess st={st} onPaid={reload} compact />
        {err && <p role="alert" className="text-sm text-crimson-700">{err}</p>}
      </section>
      {res && (
        <>
          <section className={`${card} space-y-3`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-semibold text-slate-900">{res.name || res.orcid}</h2><Link className="text-sm text-brand-800 underline" href={`/tools/research-profile/${res.orcid}`}>Shareable research card</Link></div>
            <p className="text-sm text-slate-600">{res.metrics.works} works · {res.metrics.citations} citations · h-index {res.metrics.hIndex} (OpenAlex)</p>
            <CopyBox title="Research in three lines" text={res.summary.threeLines} />
            <CopyBox title="Short profile (applications, conference bios)" text={res.summary.profile} />
            <CopyBox title="LinkedIn “About”" text={res.summary.linkedin} />
            {!!res.summary.keywords.length && <p className="text-sm"><span className="font-semibold text-slate-700">Keywords: </span>{res.summary.keywords.join(', ')}</p>}
            <p className="text-[11px] text-slate-500">{AI_NOTE}</p>
          </section>
          <section className={`${card} space-y-3`}>
            <h2 className="font-semibold text-slate-900">Journals on your ORCID record</h2>
            <p className="text-xs text-slate-600">{res.lists.map(l => (l.uploaded ? `${l.name}: ${l.count.toLocaleString('en-IN')} journals, updated ${new Date(l.uploadedAt).toLocaleDateString('en-IN')}${l.source ? ` (${l.source})` : ''}` : `${l.name}: not loaded yet, so not checked`)).join(' · ')}. Matching is by journal title; check any “not found” on the official site before drawing conclusions (titles can differ slightly).</p>
            {flagged.length > 0 && <p className="text-sm p-3 rounded-xl bg-gold-50 border border-gold-200 text-gold-900 flex gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{flagged.length} journal{flagged.length === 1 ? ' is' : 's are'} not on the UGC-CARE list we hold. Confirm on <a className="underline" href="https://ugccare.unipune.ac.in" target="_blank" rel="noopener noreferrer">ugccare.unipune.ac.in</a>.</p>}
            <div className="overflow-x-auto"><table className="w-full text-sm min-w-[520px]"><thead><tr className="text-left text-xs text-slate-500"><th className="p-2">Journal</th><th className="p-2">Papers</th><th className="p-2">UGC-CARE</th><th className="p-2">Scopus</th></tr></thead>
              <tbody>{res.journals.map(j => <tr key={j.venue} className="border-t border-slate-100"><td className="p-2 italic">{j.venue}</td><td className="p-2">{j.count}</td><td className="p-2"><Flag v={j.ugc} /></td><td className="p-2"><Flag v={j.scopus} /></td></tr>)}</tbody></table></div>
            {!res.journals.length && <p className="text-sm text-slate-500">No journal names on the ORCID works.</p>}
          </section>
        </>
      )}
    </div>
  );
}
