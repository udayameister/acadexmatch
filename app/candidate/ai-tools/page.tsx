'use client';

import React from 'react';
import Link from 'next/link';
import { BellRing, BookOpenText, Compass, FileSignature, Mic, ScrollText, Sparkles, Target, Wand2 } from 'lucide-react';
import { useAiStatus } from '@/components/ai/AiGate';
import { inr, type AiFeature } from '@/lib/aiTools';

const TOOLS: { f?: AiFeature; href: string; icon: React.ElementType; title: string; text: string }[] = [
  { href: '/candidate/ai-resume', icon: Wand2, title: 'AI resume builder', text: 'Chat interview, an ATS-friendly resume, and a separate AI editor. Includes 3 cover letters.' },
  { f: 'cover_letter', href: '/candidate/ai-tools/cover-letter', icon: FileSignature, title: 'AI cover letter', text: 'One click on a vacancy: a formal letter from your profile and that advertisement, as PDF or Word.' },
  { f: 'mock_interview', href: '/candidate/ai-tools/mock-interview', icon: Mic, title: 'AI mock interview', text: 'Selection-committee questions for your subject and post, scored with feedback — and a demo-lecture review.' },
  { f: 'statements', href: '/candidate/ai-tools/statements', icon: ScrollText, title: 'Research statement & teaching philosophy', text: 'A short chat, then both one-page statements from your own facts.' },
  { f: 'paper_profile', href: '/candidate/ai-tools/research-summary', icon: BookOpenText, title: 'Research summary from ORCID', text: 'A three-line summary, a short profile and LinkedIn text — and a UGC-CARE / Scopus journal check.' },
  { f: 'smart_alert', href: '/candidate/alerts#ai', icon: BellRing, title: 'Job alerts in your own words', text: 'Write what you want — “CSE posts in Tamil Nadu or Kerala” — and AI sets up the alerts.' },
  { href: '/candidate/matches', icon: Compass, title: 'Your job matches & AI search', text: 'Vacancies ranked for your profile with the evidence behind every score — and search in your own words. Free.' },
  { href: '/jobs', icon: Target, title: '“Why don’t I qualify?”', text: 'Open any vacancy: see what you meet, what is missing and your UGC shortlisting score. Free, no AI guesses.' },
];

function Price({ f }: { f: AiFeature }) {
  const { st } = useAiStatus(f);
  if (!st) return null;
  if (!st.enabled) return <span className="text-xs text-slate-500">Not available now</span>;
  return <span className="text-xs font-semibold text-brand-800">{st.admin ? 'Admin test: free' : st.price ? `${inr(st.price)} per use${st.credits ? ` · ${st.credits} paid` : ''}` : 'Free'}</span>;
}

export default function AiToolsHub() {
  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2"><Sparkles className="w-7 h-7 text-gold-500" /> AI tools for your faculty applications</h1>
        <p className="text-sm text-slate-600 max-w-3xl">Each tool uses only the facts in your AcadeXMatch profile and what you tell it — it never invents degrees, papers or experience. Always read the result before you send it.</p>
      </div>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {TOOLS.map(t => (
          <li key={t.href}>
            <Link href={t.href} className="h-full p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-brand-200 transition flex flex-col gap-2">
              <span className="w-10 h-10 rounded-xl bg-brand-900 text-white grid place-items-center"><t.icon className="w-5 h-5" /></span>
              <span className="font-semibold text-slate-900">{t.title}</span>
              <span className="text-sm text-slate-600 flex-1">{t.text}</span>
              {t.f ? <Price f={t.f} /> : <span className="text-xs font-semibold text-brand-800">{t.href === '/jobs' || t.href === '/candidate/matches' ? 'Free' : 'Open'}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
