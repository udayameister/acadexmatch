'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Mail, RefreshCw, Star } from 'lucide-react';

type Item = { id: string; createdAt: string; rating: number; area: string; recommend?: string; comment: string; name?: string; email?: string; role: string; contactOk: boolean; status: 'new' | 'read' | 'done'; adminNote?: string };
type Overview = { total: number; unread: number; avg: number; stars: number[]; byArea: { area: string; label: string; count: number; avg: number }[]; recommend: { yes: number; maybe: number; no: number } | null; items: Item[]; areas: Record<string, string> };

const ROLE: Record<string, string> = { candidate: 'Candidate', institute_admin: 'Institution', recruiter: 'Recruiter', super_admin: 'Administrator', visitor: 'Visitor' };
const STATUS_CLS = { new: 'bg-brand-50 text-brand-800 border-brand-200', read: 'bg-slate-50 text-slate-600 border-slate-200', done: 'bg-emerald-50 text-emerald-800 border-emerald-200' };

const Stars = ({ n }: { n: number }) => (
  <span className="inline-flex" aria-label={`${n} out of 5 stars`}>{[1, 2, 3, 4, 5].map(i => <Star key={i} className={`w-4 h-4 ${i <= n ? 'fill-gold-400 text-gold-500' : 'text-slate-300'}`} aria-hidden="true" />)}</span>
);

/** Admin → Feedback: what people say about the portal and its services. */
export default function FeedbackAdminPanel() {
  const [o, setO] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<'all' | 'new' | 'low' | 'reply'>('all');
  const [area, setArea] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setErr('');
    const r = await fetch('/api/admin/feedback', { cache: 'no-store' });
    if (!r.ok) { setErr('Could not load feedback.'); return; }
    setO(await r.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  const update = async (id: string, patch: { status?: Item['status']; adminNote?: string }) => {
    const r = await fetch('/api/admin/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...patch }) });
    const d = await r.json().catch(() => ({}));
    if (!d.ok) { setErr(d.error || 'Could not save.'); return; }
    setO(prev => prev ? { ...prev, items: prev.items.map(x => x.id === id ? { ...x, ...patch } : x), unread: prev.items.filter(x => (x.id === id ? patch.status ?? x.status : x.status) === 'new').length } : prev);
  };

  const items = useMemo(() => (o?.items || []).filter(f =>
    (filter === 'all' || (filter === 'new' && f.status === 'new') || (filter === 'low' && f.rating <= 2) || (filter === 'reply' && f.contactOk && f.email && f.status !== 'done')) && (!area || f.area === area)), [o, filter, area]);

  if (!o) return <div className="p-6 text-sm text-slate-500 flex items-center gap-2">{err || <><Loader2 className="w-4 h-4 animate-spin" /> Loading feedback…</>}</div>;
  const maxStar = Math.max(1, ...o.stars);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-serif text-xl font-bold text-slate-900 mr-auto">Feedback about the portal</h2>
        <button type="button" onClick={load} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold inline-flex items-center gap-1.5"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
        <a href="/api/admin/feedback?format=csv" className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold inline-flex items-center gap-1.5"><Download className="w-3.5 h-3.5" /> Download CSV</a>
      </div>
      <p className="text-xs text-slate-500">Sent from the “How are we doing?” form on the home page. Private: never shown on the site.</p>

      {o.total === 0 ? (
        <div className="p-8 rounded-3xl bg-white border border-slate-200 text-center text-sm text-slate-500">No feedback yet. It will appear here as soon as someone sends the form on the home page.</div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white border border-slate-200"><p className="text-xs text-slate-500">Average rating</p><p className="text-3xl font-bold text-slate-900 tabular-nums">{o.avg.toFixed(1)}<span className="text-base text-slate-400"> / 5</span></p><Stars n={Math.round(o.avg)} /></div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200"><p className="text-xs text-slate-500">Responses</p><p className="text-3xl font-bold text-slate-900 tabular-nums">{o.total}</p><p className="text-xs text-brand-800 font-semibold">{o.unread} new</p></div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200"><p className="text-xs text-slate-500">Would recommend</p>{o.recommend ? <><p className="text-3xl font-bold text-slate-900 tabular-nums">{Math.round((o.recommend.yes / (o.recommend.yes + o.recommend.maybe + o.recommend.no)) * 100)}%</p><p className="text-xs text-slate-500">Yes {o.recommend.yes} · Maybe {o.recommend.maybe} · No {o.recommend.no}</p></> : <p className="text-sm text-slate-400 mt-2">Not answered yet</p>}</div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-1">
              <p className="text-xs text-slate-500">Ratings</p>
              {[5, 4, 3, 2, 1].map(s => (
                <div key={s} className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="w-3 tabular-nums">{s}</span><Star className="w-3 h-3 fill-gold-400 text-gold-500" aria-hidden="true" />
                  <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-brand-800" style={{ width: `${(o.stars[s - 1] / maxStar) * 100}%` }} /></div>
                  <span className="w-6 text-right tabular-nums">{o.stars[s - 1]}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200">
            <p className="text-xs font-semibold text-slate-700 mb-2">By topic</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setArea('')} className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${!area ? 'bg-brand-900 text-white border-brand-900' : 'bg-white text-slate-700 border-slate-200'}`}>All topics</button>
              {o.byArea.map(a => (
                <button key={a.area} type="button" onClick={() => setArea(a.area === area ? '' : a.area)} className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${area === a.area ? 'bg-brand-900 text-white border-brand-900' : 'bg-white text-slate-700 border-slate-200'}`}>
                  {a.label} · {a.count} · {a.avg.toFixed(1)}★
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter feedback">
            {([['all', 'All'], ['new', `New (${o.unread})`], ['low', '1–2 stars'], ['reply', 'Waiting for a reply']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}>{l}</button>
            ))}
          </div>

          {err && <p className="text-sm text-crimson-700">{err}</p>}
          <div className="space-y-3">
            {items.length === 0 && <p className="text-sm text-slate-500 p-4">Nothing matches this filter.</p>}
            {items.map(f => (
              <article key={f.id} className={`p-4 sm:p-5 rounded-2xl bg-white border ${f.status === 'new' ? 'border-brand-300' : 'border-slate-200'} space-y-2`}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Stars n={f.rating} />
                  <span className="font-semibold text-slate-800">{o.areas[f.area] || f.area}</span>
                  {f.recommend && <span className="text-slate-500">· Recommend: {f.recommend}</span>}
                  <span className={`ml-auto px-2 py-0.5 rounded-full border font-semibold ${STATUS_CLS[f.status]}`}>{f.status === 'new' ? 'New' : f.status === 'read' ? 'Read' : 'Done'}</span>
                </div>
                {f.comment ? <p className="text-sm text-slate-800 whitespace-pre-wrap">{f.comment}</p> : <p className="text-sm text-slate-400 italic">No comment.</p>}
                <p className="text-xs text-slate-500">
                  {new Date(f.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} · {ROLE[f.role] || f.role}{f.name ? ` · ${f.name}` : ''}{f.email ? ` · ${f.email}` : ''}{f.email && !f.contactOk ? ' (does not want a reply)' : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {f.status !== 'read' && <button type="button" onClick={() => update(f.id, { status: 'read' })} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold">Mark read</button>}
                  {f.status !== 'done' && <button type="button" onClick={() => update(f.id, { status: 'done' })} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold">Mark done</button>}
                  {f.status !== 'new' && <button type="button" onClick={() => update(f.id, { status: 'new' })} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold">Mark new</button>}
                  {f.email && f.contactOk && <a href={`mailto:${f.email}?subject=${encodeURIComponent('Your feedback on AcadeXMatch')}`} className="px-3 py-1.5 rounded-lg border border-brand-200 text-brand-800 text-xs font-semibold inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> Reply by e-mail</a>}
                </div>
                <div className="flex gap-2">
                  <input value={notes[f.id] ?? f.adminNote ?? ''} onChange={e => setNotes(n => ({ ...n, [f.id]: e.target.value }))} placeholder="Private note (e.g. fixed on 10 Dec)" maxLength={1000} className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-normal" />
                  {notes[f.id] !== undefined && notes[f.id] !== (f.adminNote ?? '') && <button type="button" onClick={() => { update(f.id, { adminNote: notes[f.id] }); }} className="px-3 py-1.5 rounded-lg bg-brand-900 text-white text-xs font-semibold">Save note</button>}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
