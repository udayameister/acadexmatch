import React from 'react';
import { renderSections, type BuilderData, type TemplateId } from '@/lib/resume/builder';

/** The printable resume. Plain black text on white, one column, so "Save as PDF" stays ATS-readable. */
export default function ResumePreview({ d, t, id = 'resume-print' }: { d: BuilderData; t: TemplateId; id?: string }) {
  const accent = t === 'modern' ? '#1F4E79' : '#111827';
  const clean = { ...d, certifications: d.certifications.filter(Boolean), awards: d.awards.filter(Boolean), research: d.research.filter(Boolean), teaching: d.teaching.filter(Boolean), trainings: d.trainings.filter(Boolean), memberships: d.memberships.filter(Boolean), publications: d.publications.filter(Boolean), experience: d.experience.map(e => ({ ...e, bullets: e.bullets.filter(b => b.trim()) })) };
  return (
    <article id={id} className="bg-white text-slate-900 border border-slate-200 shadow-sm print:shadow-none print:border-0 p-6 sm:p-10 text-[13px] leading-snug" style={{ fontFamily: 'Calibri, Carlito, Arial, sans-serif', color: '#111827' }}>
      <h1 className="text-2xl font-bold" style={{ color: t === 'modern' ? accent : undefined }}>{d.fullName || 'Your Name'}</h1>
      {d.headline && <p className="text-[15px]">{d.headline}</p>}
      <p className="mt-1 break-words">{[d.email, d.phone, d.location].filter(Boolean).join(' | ')}</p>
      {!!d.links.length && <p className="break-words">{d.links.join(' | ')}</p>}
      {renderSections(clean, t).map(s => (
        <section key={s.heading} className="mt-4">
          <h2 className="font-bold uppercase text-[13px] tracking-wide border-b pb-0.5 mb-1.5" style={{ color: accent, borderColor: '#9ca3af' }}>{s.heading}</h2>
          {s.paragraph && <p className="whitespace-pre-line">{s.paragraph}</p>}
          {s.kind === 'inline' && <p>{s.items?.join(', ')}</p>}
          {s.kind === 'list' && <ul className="list-disc pl-5 space-y-0.5">{s.items?.map((i, k) => <li key={k}>{i}</li>)}</ul>}
          {s.entries?.map((e, k) => (
            <div key={k} className="mt-1.5 break-inside-avoid">
              <div className="flex justify-between gap-3"><span className="font-bold">{e.title}</span>{e.dates && <span className="shrink-0">{e.dates}</span>}</div>
              {e.sub && <p className="italic">{e.sub}</p>}
              {!!e.bullets.length && <ul className="list-disc pl-5 space-y-0.5">{e.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>}
            </div>
          ))}
        </section>
      ))}
    </article>
  );
}
