'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, Loader2, Send, ShieldCheck } from 'lucide-react';
import VerifiedTick from '@/components/VerifiedTick';

type Segment = 'all' | 'incomplete' | 'ready' | 'rejected';
interface Summary {
  segments: Record<Segment, { total: number; sendable: number }>;
  gapDays: number;
  defaults: { subject: string; intro: string };
  log: { at: string; by: string; segment: Segment; subject: string; messaged: number; emailed: number; skippedRecent: number }[];
}

const SEGMENTS: { key: Segment; label: string; help: string }[] = [
  { key: 'all', label: 'Everyone without the tick', help: 'All candidates who are not verified and have no request waiting for review.' },
  { key: 'incomplete', label: 'Profile or documents incomplete', help: 'They still have items missing from the checklist; each is told exactly which.' },
  { key: 'ready', label: 'Ready, but not asked', help: 'Checklist complete — they only need to press “Request verification”.' },
  { key: 'rejected', label: 'Request was rejected', help: 'Told the reason again and asked to update and re-apply.' },
];

const field = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-100';
const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Admin → Users: message every candidate without the green verified tick, asking them to complete their
 * profile, upload documents and request verification. Personal (their own missing items), to their inbox and by e-mail.
 */
export default function VerificationNudgeCard() {
  const [sum, setSum] = useState<Summary | null>(null);
  const [open, setOpen] = useState(false);
  const [segment, setSegment] = useState<Segment>('all');
  const [subject, setSubject] = useState('');
  const [intro, setIntro] = useState('');
  const [email, setEmail] = useState(true);
  const [preview, setPreview] = useState<{ to: { name: string; email: string }; body: string } | null>(null);
  const [busy, setBusy] = useState<'' | 'preview' | 'send'>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/verification-nudge', { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return;
    const d: Summary = await r.json();
    setSum(d);
    setSubject(s => s || d.defaults.subject);
    setIntro(s => s || d.defaults.intro);
  }, []);
  useEffect(() => { load(); }, [load]);

  const call = async (body: Record<string, unknown>) => {
    const r = await fetch('/api/admin/verification-nudge', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? d : { ok: false, error: d.error || `Request failed (${r.status}).` };
  };

  if (!sum) return null;
  const seg = sum.segments[segment];
  const notVerified = sum.segments.all.total;

  const doPreview = async () => {
    setBusy('preview'); setMsg(null);
    const d = await call({ action: 'preview', segment, intro });
    setBusy('');
    if (d.ok) setPreview(d); else setMsg({ ok: false, text: d.error });
  };
  const send = async () => {
    if (!confirm(`Send “${subject}” to ${seg.sendable} candidate${seg.sendable === 1 ? '' : 's'} now?${email ? '\n\nThey get it in their AcadeXMatch messages and by e-mail (unless they switched off announcement e-mails).' : '\n\nIn their AcadeXMatch messages only (no e-mail).'}`)) return;
    setBusy('send'); setMsg(null);
    const d = await call({ action: 'send', segment, subject, intro, email, expected: seg.sendable });
    setBusy('');
    if (!d.ok) { setMsg({ ok: false, text: d.error }); return; }
    setMsg({ ok: true, text: `Sent to ${d.messaged} candidate${d.messaged === 1 ? '' : 's'}${email ? `; ${d.emailed} also by e-mail` : ''}${d.skippedRecent ? `. ${d.skippedRecent} skipped (messaged in the last ${sum.gapDays} days)` : ''}.` });
    setPreview(null);
    load();
  };

  return (
    <section className="rounded-2xl bg-white border border-emerald-200 shadow-sm">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-left">
        <span className="flex items-center gap-2 font-semibold text-slate-900">
          {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
          <ShieldCheck className="w-4 h-4 text-emerald-600" /> Ask candidates to get the verified tick <VerifiedTick size={16} />
        </span>
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gold-50 text-gold-900 border border-gold-200">{notVerified} not verified</span>
      </button>
      {open && (
        <div className="px-5 pb-5 space-y-4">
          <p className="text-xs text-slate-500">Each candidate gets a personal message listing exactly what is still missing on their profile, with a link to the verification checklist. It arrives in their AcadeXMatch messages and, unless they switched off announcement e-mails, by e-mail. Candidates whose request is already waiting for review are left out, and nobody is messaged twice within {sum.gapDays} days.</p>

          <fieldset className="grid sm:grid-cols-2 gap-2">
            <legend className="sr-only">Who</legend>
            {SEGMENTS.map(s => (
              <label key={s.key} className={`flex items-start gap-2 p-3 rounded-xl border cursor-pointer ${segment === s.key ? 'border-brand-900 bg-brand-50/40' : 'border-slate-200'}`}>
                <input type="radio" name="nudge-seg" className="mt-1" checked={segment === s.key} onChange={() => { setSegment(s.key); setPreview(null); }} />
                <span className="text-sm"><span className="font-semibold text-slate-900">{s.label}</span> <span className="text-slate-500">({sum.segments[s.key].total})</span><span className="block text-xs text-slate-500">{s.help}</span></span>
              </label>
            ))}
          </fieldset>

          <label className="block text-xs font-semibold text-slate-700">Subject
            <input value={subject} maxLength={140} onChange={e => setSubject(e.target.value)} className={`${field} mt-1 font-normal`} />
          </label>
          <label className="block text-xs font-semibold text-slate-700">Message <span className="font-normal text-slate-500">— {'{name}'} becomes the candidate’s first name; their own missing items and the profile link are added below it automatically.</span>
            <textarea value={intro} rows={8} maxLength={3000} onChange={e => { setIntro(e.target.value); setPreview(null); }} className={`${field} mt-1 font-normal leading-relaxed`} />
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={email} onChange={e => setEmail(e.target.checked)} /> Also send by e-mail</label>
            <button type="button" onClick={() => { setSubject(sum.defaults.subject); setIntro(sum.defaults.intro); setPreview(null); }} className="text-xs font-semibold text-slate-600 underline">Restore the suggested text</button>
          </div>

          {preview && (
            <div className="p-4 rounded-xl bg-ivory border border-slate-200 space-y-2">
              <p className="text-xs text-slate-500">Preview for <strong>{preview.to.name}</strong> ({preview.to.email})</p>
              <p className="text-sm font-semibold text-slate-900">{subject}</p>
              <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700">{preview.body}</pre>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={!!busy || !seg.total} onClick={doPreview} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50">{busy === 'preview' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />} Preview</button>
            <button type="button" disabled={!!busy || !seg.sendable || subject.trim().length < 5 || intro.trim().length < 20} onClick={send} className="px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">{busy === 'send' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send to {seg.sendable} candidate{seg.sendable === 1 ? '' : 's'}</button>
            {seg.total > seg.sendable && <span className="text-xs text-slate-500">{seg.total - seg.sendable} messaged in the last {sum.gapDays} days — skipped.</span>}
          </div>
          {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`}>{msg.text}</p>}

          {sum.log.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-700">Sent before</p>
              <ul className="text-xs text-slate-600 space-y-0.5">
                {sum.log.slice(0, 5).map((l, i) => <li key={i}>{fmt(l.at)} — {l.messaged} candidates ({SEGMENTS.find(s => s.key === l.segment)?.label.toLowerCase()}), {l.emailed} by e-mail · {l.by}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
