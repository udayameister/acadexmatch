'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ExternalLink, Megaphone, Star, Users } from 'lucide-react';

type Amb = { id: string; name: string; designation: string; affiliation: string; city: string; bio: string; linkedin: string | null; photoUrl: string | null; stars: number; referrals: number };

const initials = (n: string) => n.replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('');

export function Stars({ n, size = 'w-4 h-4' }: { n: number; size?: string }) {
  return (
    <span className="inline-flex" aria-label={`${n} of 5 stars`} title={`${n} of 5 stars`}>
      {[1, 2, 3, 4, 5].map(i => <Star key={i} aria-hidden="true" className={`${size} ${i <= n ? 'fill-gold-400 text-gold-500' : 'text-slate-300'}`} />)}
    </span>
  );
}

/** Home and About pages: approved ambassadors who agreed to be shown, and an invitation to join. */
export default function AmbassadorsSection({ className = '' }: { className?: string }) {
  const [list, setList] = useState<Amb[] | null>(null);
  useEffect(() => {
    fetch('/api/ambassadors').then(r => (r.ok ? r.json() : [])).then(d => setList(Array.isArray(d) ? d : [])).catch(() => setList([]));
  }, []);

  return (
    <section id="ambassadors" className={`max-w-7xl mx-auto px-4 sm:px-8 pb-10 lg:pb-12 scroll-mt-24 ${className}`} aria-labelledby="ambassadors-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700 flex items-center gap-3"><span className="gold-rule" />Community</p>
          <h2 id="ambassadors-heading" className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 mt-1.5">Our ambassadors</h2>
          <p className="text-sm text-slate-600 mt-2 max-w-3xl">Faculty, scholars and academic leaders who help colleagues across India discover AcadeXMatch. Stars show how many people have joined through them.</p>
        </div>
        <Link href="/ambassador" className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold transition">
          <Megaphone className="w-4 h-4" aria-hidden="true" /> Become an ambassador
        </Link>
      </div>

      {list && list.length > 0 ? (
        <ul className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {list.slice(0, 12).map(a => (
            <li key={a.id} className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col">
              <div className="flex items-center gap-3">
                {a.photoUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={a.photoUrl} alt={`Photo of ${a.name}`} width={56} height={56} loading="lazy" className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0" />
                  : <span aria-hidden="true" className="w-14 h-14 rounded-full bg-brand-50 text-brand-800 border border-brand-100 grid place-items-center font-serif text-lg font-bold shrink-0">{initials(a.name)}</span>}
                <div className="min-w-0">
                  <h3 className="font-semibold text-slate-900 break-words leading-snug">{a.name}</h3>
                  <Stars n={a.stars} />
                </div>
              </div>
              <p className="text-sm text-slate-700 mt-3 break-words">{a.designation}</p>
              <p className="text-sm text-slate-500 break-words">{[a.affiliation, a.city].filter(Boolean).join(', ')}</p>
              {a.bio && <p className="text-xs text-slate-600 mt-2 leading-relaxed break-words line-clamp-3">{a.bio}</p>}
              <div className="mt-auto pt-3 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 text-slate-600"><Users className="w-3.5 h-3.5" aria-hidden="true" /> {a.referrals} joined</span>
                {a.linkedin && <a href={a.linkedin} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-brand-800 hover:underline inline-flex items-center gap-1">Profile <ExternalLink className="w-3 h-3" aria-hidden="true" /><span className="sr-only">of {a.name} (opens in a new tab)</span></a>}
              </div>
            </li>
          ))}
        </ul>
      ) : list ? (
        <div className="mt-6 p-6 rounded-2xl border border-dashed border-brand-200 bg-blush/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-slate-700 max-w-2xl">Be one of our first ambassadors. Share your personal link with colleagues, earn stars as they join, and get free premium services: AI resume sessions, cover letters, mock interviews or Institution Premium.</p>
          <Link href="/ambassador" className="shrink-0 inline-flex items-center gap-1 text-sm font-semibold text-brand-800 hover:underline">How it works <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
        </div>
      ) : null}
    </section>
  );
}
