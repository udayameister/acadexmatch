'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, FlaskConical, LayoutGrid, Settings2, Wrench } from 'lucide-react';
import { StorageService, institutionFreeActive, eventsFreeActive, categoryPricesOf, CANDIDATE_PREMIUM_FREE, DEFAULT_PROMOTION } from '@/lib/storage';
import { useStorageValue } from '@/lib/useAuth';
import { AI_FEATURES, AI_FEATURE_KEYS, aiToolSettings, inr, type AiFeature } from '@/lib/aiTools';
import { eventPriceFor } from '@/lib/events';
import { aiResumePriceFor } from '@/lib/aiResumePricing';
import { FREE_TOOLS } from '@/lib/tools';
import PayButton from '@/components/PayButton';
import LaunchOffersCard from '@/components/LaunchOffersCard';
import AiResumeAdminCard from '@/components/AiResumeAdminCard';
import AiToolsAdminCard from '@/components/AiToolsAdminCard';
import AdSenseAdminCard from '@/components/AdSenseAdminCard';
import AiModelsAdminCard from '@/components/AiModelsAdminCard';
import ServiceControlCentre from '@/components/ServiceControlCentre';
import type { Institute, Job, PlanSettings } from '@/types';

const fmt = (d?: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const card = 'p-5 rounded-2xl bg-white border border-slate-200 shadow-sm';
const field = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-100';

/** Where the administrator can try each AI feature. */
const AI_TRY: Record<AiFeature, { href: string; note?: string }> = {
  cover_letter: { href: '/candidate/ai-tools/cover-letter' },
  mock_interview: { href: '/candidate/ai-tools/mock-interview' },
  statements: { href: '/candidate/ai-tools/statements' },
  paper_profile: { href: '/candidate/ai-tools/research-summary' },
  smart_alert: { href: '/candidate/alerts' },
  ad_writer: { href: '/institute/ai-shortlist', note: 'Shown to institutions on Post a vacancy' },
  shortlist: { href: '/institute/ai-shortlist' },
  interview_questions: { href: '/institute/ai-shortlist', note: 'Shown to institutions in each applicant’s dossier' },
  exam_assistant: { href: '/tools/net-set-hub' },
  co_helper: { href: '/tools/co-helper' },
  accreditation: { href: '/tools/co-po-attainment' },
};

type Tab = 'premium' | 'events' | 'site' | 'vacancies';
interface Row { name: string; who: string; status: 'on' | 'off' | 'free'; statusText: string; price: string; tryHref?: string; tryNote?: string; manage?: Tab }

const STATUS_STYLE: Record<Row['status'], string> = {
  on: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  free: 'bg-brand-50 text-brand-900 border-brand-100',
  off: 'bg-slate-100 text-slate-600 border-slate-200',
};

/** Administrator console: every service in one place — status, price, where to try it, and free administrator tests. */
export default function ServicesPanel({ onOpen }: { onOpen: (tab: Tab) => void }) {
  const s = useStorageValue<PlanSettings>(() => StorageService.getPlanSettings(), StorageService.getPlanSettings());
  const jobs = useStorageValue<Job[]>(() => StorageService.getJobs(), []);
  const institutes = useStorageValue<Institute[]>(() => StorageService.getInstitutes(), []);

  const rows = useMemo<Row[]>(() => {
    const instFree = institutionFreeActive(s);
    const evFree = eventsFreeActive(s);
    const cat = Object.values(categoryPricesOf(s));
    const aiResumeOn = s.aiResumeEnabled !== false;
    const out: Row[] = [
      { name: 'Institution plan', who: 'Institutions', status: instFree ? 'free' : 'on', statusText: instFree ? `Free offer until ${fmt(s.institutionFreeUntil)}` : 'Paid', price: `${inr(Math.min(...cat))}–${inr(Math.max(...cat))} / ${s.institutionDurationMonths || 12} months`, manage: 'premium' },
      { name: 'Featured vacancy', who: 'Institutions', status: 'on', statusText: 'Paid', price: `${inr(s.featuredPriceInr ?? DEFAULT_PROMOTION.featuredPriceInr)} / ${s.featuredDays || DEFAULT_PROMOTION.featuredDays} days`, manage: 'premium' },
      { name: 'Urgent vacancy', who: 'Institutions', status: 'on', statusText: 'Paid', price: `${inr(s.urgentPriceInr ?? DEFAULT_PROMOTION.urgentPriceInr)} / ${s.urgentDays || DEFAULT_PROMOTION.urgentDays} days`, manage: 'premium' },
      { name: 'FDP / workshop / seminar listing', who: 'Anyone', status: evFree ? 'free' : 'on', statusText: evFree ? `Free offer until ${fmt(s.eventsFreeUntil)}` : 'Paid', price: inr(eventPriceFor(s, 'fdp')), tryHref: '/events/post', manage: 'events' },
      { name: 'Conference listing', who: 'Anyone', status: evFree ? 'free' : 'on', statusText: evFree ? `Free offer until ${fmt(s.eventsFreeUntil)}` : 'Paid', price: inr(eventPriceFor(s, 'conference')), tryHref: '/events/post', manage: 'events' },
      { name: 'AI resume builder', who: 'Candidates', status: aiResumeOn ? 'on' : 'off', statusText: aiResumeOn ? 'Paid' : 'Switched off', price: `${inr(aiResumePriceFor(s, false))} per session`, tryHref: '/candidate/ai-resume' },
      ...AI_FEATURE_KEYS.map((f): Row => {
        const st = aiToolSettings(s, f);
        const info = AI_FEATURES[f];
        return {
          name: info.name, who: info.audience === 'candidate' ? 'Candidates' : info.audience === 'institution' ? 'Institutions' : 'Everyone',
          status: !st.enabled ? 'off' : st.price ? 'on' : 'free', statusText: !st.enabled ? 'Switched off' : st.price ? 'Paid' : 'Free',
          price: st.price ? `${inr(st.price)} per use` : info.audience === 'institution' ? `In the institution plan · ${st.perDay}/day` : `Free · ${st.perDay}/day`,
          tryHref: AI_TRY[f].href, tryNote: AI_TRY[f].note,
        };
      }),
      { name: 'Candidate Premium', who: 'Candidates', status: CANDIDATE_PREMIUM_FREE ? 'free' : 'on', statusText: CANDIDATE_PREMIUM_FREE ? 'Free for every candidate' : 'Paid', price: CANDIDATE_PREMIUM_FREE ? '—' : 'See Premium', manage: 'premium' },
      { name: 'Contributions (donations)', who: 'Anyone', status: 'on', statusText: 'Open', price: 'Any amount', tryHref: '/#support' },
    ];
    return out;
  }, [s]);

  return (
    <div className="space-y-6">
      <div className={`${card} space-y-2`}>
        <h2 className="font-serif text-xl font-bold text-slate-900 flex items-center gap-2"><LayoutGrid className="w-5 h-5 text-gold-600" /> Services and prices</h2>
        <p className="text-sm text-slate-600 max-w-3xl">Every paid and free service in one place: <strong>health</strong> of payments, AI, e-mail and ads; <strong>problems to fix</strong> with one click; <strong>all fees</strong> in one form; <strong>free services</strong> for customers; and everything <strong>active</strong> now. <strong>As the administrator you can also test any paid service free:</strong> wherever a user sees a Pay button you see “Test free (admin)”. It switches the service on exactly as a payment would, takes no money, sends no receipt and is not counted as revenue. Tests are listed in Premium → Transactions under “Administrator tests”, where you can end one.</p>
      </div>

      <ServiceControlCentre onOpen={onOpen} />

      <div className={`${card} overflow-x-auto`}>
        <h3 className="font-semibold text-slate-900 mb-2">All services at a glance</h3>
        <table className="w-full text-sm min-w-[720px]">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
              <th className="py-2 pr-3">Service</th><th className="py-2 pr-3">For</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Price</th><th className="py-2">Test / manage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.name} className="border-b border-slate-100 last:border-0 align-top">
                <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.name}{r.tryNote && <div className="text-[11px] font-normal text-slate-500">{r.tryNote}</div>}</td>
                <td className="py-2.5 pr-3 text-slate-600">{r.who}</td>
                <td className="py-2.5 pr-3"><span className={`text-xs font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${STATUS_STYLE[r.status]}`}>{r.statusText}</span></td>
                <td className="py-2.5 pr-3 text-slate-700 whitespace-nowrap">{r.price}</td>
                <td className="py-2.5">
                  <div className="flex flex-wrap gap-2">
                    {r.tryHref && <Link href={r.tryHref} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-800 hover:underline"><ExternalLink className="w-3.5 h-3.5" />Try</Link>}
                    {r.manage && <button type="button" onClick={() => onOpen(r.manage!)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:underline"><Settings2 className="w-3.5 h-3.5" />Manage</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AdminTests jobs={jobs} institutes={institutes} />
      <LaunchOffersCard />
      <AiResumeAdminCard />
      <AiToolsAdminCard />
      <AiModelsAdminCard />
      <AdSenseAdminCard />

      <div className={`${card} space-y-3`}>
        <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Wrench className="w-4 h-4 text-gold-600" /> Free tools</h3>
        <p className="text-xs text-slate-500">Free for everyone, no sign-in needed. The data behind the funding calendar and the NET / SET hub is edited in the Tools data tab.</p>
        <ul className="grid sm:grid-cols-2 gap-2">
          {FREE_TOOLS.filter(t => t.live).map(t => (
            <li key={t.slug}><Link href={t.href} className="flex items-center gap-1.5 text-sm text-brand-800 hover:underline"><ExternalLink className="w-3.5 h-3.5 shrink-0" />{t.title}</Link></li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Free administrator tests of the institution services (the admin has no institute of their own). */
function AdminTests({ jobs, institutes }: { jobs: Job[]; institutes: Institute[] }) {
  const published = useMemo(() => jobs.filter(j => j.status === 'published').sort((a, b) => a.title.localeCompare(b.title)), [jobs]);
  const verified = useMemo(() => institutes.filter(i => i.verificationStatus === 'verified').sort((a, b) => a.name.localeCompare(b.name)), [institutes]);
  const [jobId, setJobId] = useState('');
  const [instId, setInstId] = useState('');
  const job = published.find(j => j.id === jobId);
  const inst = verified.find(i => i.id === instId);
  return (
    <div className={`${card} space-y-4`}>
      <h3 className="font-semibold text-slate-900 flex items-center gap-2"><FlaskConical className="w-4 h-4 text-gold-600" /> Test the institution services free</h3>
      <p className="text-xs text-slate-500">These are real changes on the live site: a featured vacancy shows on the home page, a plan extends that institution’s subscription. End a test any time in Premium → Transactions → Administrator tests. AI features, the AI resume builder and event listings are tested from their own pages (use “Try” above).</p>
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 space-y-3">
          <label className="block text-xs font-semibold text-slate-700">Vacancy to promote
            <select value={jobId} onChange={e => setJobId(e.target.value)} className={`${field} mt-1`}>
              <option value="">Choose a published vacancy…</option>
              {published.map(j => <option key={j.id} value={j.id}>{j.title.slice(0, 70)} — {(j.instituteName || '').slice(0, 40)}</option>)}
            </select>
          </label>
          {job && (
            <div className="grid sm:grid-cols-2 gap-2">
              <PayButton key={`f-${job.id}`} product="featured_listing" jobId={job.id} label="Pay Featured" description={`Featured: ${job.title}`.slice(0, 250)} />
              <PayButton key={`u-${job.id}`} product="urgent_listing" jobId={job.id} label="Pay Urgent" description={`Urgent: ${job.title}`.slice(0, 250)} />
            </div>
          )}
        </div>
        <div className="p-4 rounded-xl border border-slate-200 space-y-3">
          <label className="block text-xs font-semibold text-slate-700">Institution plan for
            <select value={instId} onChange={e => setInstId(e.target.value)} className={`${field} mt-1`}>
              <option value="">Choose a verified institution…</option>
              {verified.map(i => <option key={i.id} value={i.id}>{i.name.slice(0, 80)}</option>)}
            </select>
          </label>
          {inst && <PayButton key={inst.id} product="institution_premium" instituteId={inst.id} label="Pay Institution plan" description={`Institution plan: ${inst.name}`.slice(0, 250)} />}
        </div>
      </div>
    </div>
  );
}
