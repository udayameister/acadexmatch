import React from 'react';
import Link from 'next/link';
import { BookOpenCheck, Calculator, ClipboardList, IndianRupee, Scale } from 'lucide-react';
import { PAY_LEVELS } from '@/lib/salary';
import type { Job } from '@/types';

/*
 * "Know before you apply": AcadeXMatch's own guidance for a vacancy, built from the posts it advertises.
 * Pay: 7th CPC academic pay levels (UGC Regulations 2018). Qualifications: UGC Regulations 2018 (with the
 * NET/SET/SLET rule in force from 1 July 2023) for universities and colleges, or the AICTE regulations for
 * engineering, technology and management. Always subject to the advertisement and the institution's own rules.
 */

type Post = 'assistant' | 'associate' | 'professor';
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Which of the three regular faculty posts this vacancy advertises. */
export function postsOf(job: Job): Post[] {
  const text = [job.title, job.designation || '', ...(job.details?.postGroups || []).flatMap(g => g.items)].join(' ; ').toLowerCase();
  const out: Post[] = [];
  if (/assistant\s+prof|asst\.?\s*prof/.test(text)) out.push('assistant');
  if (/associate\s+prof|assoc\.?\s*prof/.test(text)) out.push('associate');
  if (/(^|[^a-z])(professors?)(?!\s+of\s+practice)(?![a-z])/.test(text.replace(/assistant\s+professors?|associate\s+professors?|asst\.?\s*prof\w*|assoc\.?\s*prof\w*/g, ''))) out.push('professor');
  return out;
}

/** Engineering, technology, pharmacy, architecture or management: AICTE norms apply rather than the UGC ones. */
export function isAicte(job: Job): boolean {
  const text = [job.title, job.department || '', job.instituteName, ...(job.specializationTags || []), ...(job.details?.departmentGroups || []).flatMap(g => g.items)].join(' ');
  return /engineering|technology|b\.?\s?tech|m\.?\s?tech|computer science|electronics|mechanical|civil|electrical|\bmba\b|management|pharmacy|architecture|polytechnic/i.test(text)
    && !/\b(arts|science) college\b|university of [a-z]+ \(arts\)/i.test(job.instituteName);
}

const PAY: Record<Post, { level: string; note: string }> = {
  assistant: { level: '10', note: 'entry pay; rises to Level 11 and 12 under the Career Advancement Scheme' },
  associate: { level: '13A', note: '' },
  professor: { level: '14', note: '' },
};
const NAME: Record<Post, string> = { assistant: 'Assistant Professor', associate: 'Associate Professor', professor: 'Professor' };

const UGC: Record<Post, string[]> = {
  assistant: [
    'Master’s degree in the subject with at least 55% marks (50% for SC/ST/OBC non-creamy layer and persons with disabilities).',
    'NET, SET or SLET is the minimum requirement since 1 July 2023. A Ph.D. awarded under the UGC 2009 or 2016 regulations exempts you.',
  ],
  associate: [
    'Ph.D. in the subject, and a Master’s degree with at least 55% marks.',
    'At least 8 years of teaching or research experience equivalent to Assistant Professor.',
    'At least 7 papers in peer-reviewed or UGC-listed journals, and a research score of at least 75 (Appendix II, Table 2).',
  ],
  professor: [
    'Ph.D. in the subject, and at least 10 years of teaching or research experience as Assistant Professor, Associate Professor or Professor.',
    'At least 10 papers in peer-reviewed or UGC-listed journals, and a research score of at least 120.',
    'Evidence of having guided Ph.D. candidates.',
  ],
};
const AICTE: Record<Post, string[]> = {
  assistant: ['B.E./B.Tech. and M.E./M.Tech. (or the equivalent degrees in management, pharmacy or architecture) in the relevant branch, with first class in either degree.'],
  associate: ['Ph.D. in the relevant field with first class at Bachelor’s or Master’s level, plus several years of teaching, research or industry experience and research publications, as set out in the AICTE regulations.'],
  professor: ['Ph.D. in the relevant field with longer teaching, research or industry experience, research publications and Ph.D. guidance, as set out in the AICTE regulations.'],
};

/** A short factual overview for vacancies whose source gave no description of its own. */
export function overviewFromFacts(job: Job): string {
  const posts = (job.details?.postGroups || []).flatMap(g => g.items);
  const depts = (job.details?.departmentGroups || []).flatMap(g => g.items);
  const place = [job.location?.city, job.location?.state].filter(Boolean).join(', ');
  const lines = [
    `${job.instituteName}${place ? `, ${place},` : ''} has advertised ${posts.length > 1 ? `${posts.length} kinds of post (${posts.slice(0, 4).join(', ')}${posts.length > 4 ? ' and more' : ''})` : `the post of ${job.title}`}${depts.length ? ` in ${depts.length === 1 ? depts[0] : `${depts.length} departments, including ${depts.slice(0, 3).join(', ')}`}` : job.department ? ` in ${job.department}` : ''}.`,
    job.details?.numberOfPosts ? `The notice mentions ${job.details.numberOfPosts} post(s).` : '',
    job.applicationDeadline ? `Applications close on ${new Date(`${job.applicationDeadline}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}.` : job.deadlineText ? `Last date: ${job.deadlineText}.` : 'The notice does not give a last date; apply early and check with the institution.',
    'The details below were taken from the institution’s notice; AcadeXMatch adds the pay level, the minimum qualifications and a checklist to help you decide.',
  ];
  return lines.filter(Boolean).join(' ');
}

export default function JobKnowBeforeApply({ job }: { job: Job }) {
  const posts = postsOf(job);
  const aicte = isAicte(job);
  const rules = aicte ? AICTE : UGC;
  return (
    <section className="p-7 rounded-3xl bg-white border border-brand-100 space-y-5 shadow-sm" aria-labelledby="kba">
      <div>
        <h3 id="kba" className="font-serif font-bold text-slate-900 text-lg flex items-center gap-2"><BookOpenCheck className="w-5 h-5 text-brand-700" aria-hidden="true" /> Know before you apply</h3>
        <p className="text-xs text-slate-500 mt-1">AcadeXMatch guidance based on the national norms. The advertisement and the institution’s own rules always take precedence.</p>
      </div>

      {posts.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><IndianRupee className="w-4 h-4 text-gold-600" aria-hidden="true" /> Pay under the 7th Pay Commission (where the institution follows UGC/AICTE scales)</h4>
          <ul className="mt-2 grid sm:grid-cols-3 gap-2">
            {posts.map(p => {
              const lv = PAY_LEVELS.find(l => l.key === PAY[p].level)!;
              return (
                <li key={p} className="p-3 rounded-xl bg-ivory border border-slate-200 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">{NAME[p]}</p>
                  <p>{lv.label}: {inr(lv.entry)} to {inr(lv.max)} a month (basic){PAY[p].note ? `, ${PAY[p].note}` : ''}.</p>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-slate-500 mt-1">Dearness allowance, HRA and other allowances come on top. Private and self-financing institutions often pay a consolidated salary instead; check the notice. <Link href="/salary-calculator" className="text-brand-800 underline">Estimate your take-home pay</Link>.</p>
        </div>
      )}

      {posts.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><Scale className="w-4 h-4 text-gold-600" aria-hidden="true" /> Minimum qualifications ({aicte ? 'AICTE regulations, technical education' : 'UGC Regulations 2018, universities and colleges'})</h4>
          <div className="mt-2 space-y-3">
            {posts.map(p => (
              <div key={p}>
                <p className="text-xs font-semibold text-slate-800">{NAME[p]}</p>
                <ul className="list-disc pl-5 text-xs text-slate-700 space-y-0.5">{rules[p].map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-2 flex flex-wrap gap-x-3 gap-y-1">
            <Link href="/tools/eligibility-checker" className="text-brand-800 underline inline-flex items-center gap-1"><Calculator className="w-3 h-3" aria-hidden="true" />Check your eligibility</Link>
            <Link href="/tools/ugc-shortlisting-score" className="text-brand-800 underline">UGC short-listing score</Link>
            <Link href="/tools/cas-research-score" className="text-brand-800 underline">Research score (Table 2)</Link>
          </p>
        </div>
      )}

      <div>
        <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><ClipboardList className="w-4 h-4 text-gold-600" aria-hidden="true" /> Application checklist</h4>
        <ul className="mt-2 list-disc pl-5 text-xs text-slate-700 space-y-0.5">
          <li>Read the official notification in full: posts, departments, reservation roster and the exact last date and time.</li>
          <li>Keep self-attested copies of degree certificates and mark sheets, NET/SET/SLET or Ph.D. certificate, experience certificates and caste or disability certificates if they apply.</li>
          <li>For Associate Professor and Professor posts, prepare your research score sheet with the list of papers (journal, ISSN, UGC-CARE status) and Ph.D. guidance details.</li>
          <li>If you are employed in a government or aided institution, apply through proper channel or attach a no-objection certificate.</li>
          <li>Pay any application fee only on the institution’s own website or as the notice says. AcadeXMatch never charges candidates to apply.</li>
        </ul>
      </div>
    </section>
  );
}
