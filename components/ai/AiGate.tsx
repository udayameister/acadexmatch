'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Lock, Sparkles } from 'lucide-react';
import PayButton, { useOnlinePayment } from '@/components/PayButton';
import { AI_FEATURES, inr, type AiFeature } from '@/lib/aiTools';

export interface AiStatus { feature: AiFeature; enabled: boolean; price: number; perDay: number; admin: boolean; blocked: string; credits: number; usedToday: number; includedLetters: number; units: { id: string; key: string; createdAt: string; expiresAt: string; runs: number; source: string; data: Record<string, unknown> }[] }

/** POST to /api/ai; throws with the server's message. */
export async function aiCall<T = Record<string, unknown>>(feature: AiFeature, body: Record<string, unknown>): Promise<T> {
  const r = await fetch('/api/ai', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ feature, ...body }) });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(d?.error || (r.status >= 500 ? `The server did not answer (error ${r.status}). Please try again in a minute.` : 'Something went wrong. Please try again.'));
  return d as T;
}

export function useAiStatus(feature: AiFeature) {
  const [st, setSt] = useState<AiStatus | null>(null);
  const reload = useCallback(async () => {
    const r = await fetch(`/api/ai?feature=${feature}`, { credentials: 'same-origin', cache: 'no-store' });
    setSt(r.ok ? await r.json() : null);
  }, [feature]);
  useEffect(() => { reload(); }, [reload]);
  return { st, reload };
}

/** Can the person start a new paid/free use now? */
export const canStart = (st: AiStatus | null) => !!st && st.enabled && !st.blocked && (st.admin || (st.price === 0 ? st.usedToday < st.perDay : st.credits > 0 || st.includedLetters > 0));

/** Price, uses left and the pay button for a feature. */
export function AiAccess({ st, onPaid, compact }: { st: AiStatus | null; onPaid: () => void; compact?: boolean }) {
  const online = useOnlinePayment();
  if (!st) return <div className="py-3"><Loader2 className="w-5 h-5 animate-spin text-brand-700" aria-label="Loading" /></div>;
  const info = AI_FEATURES[st.feature];
  const box = `rounded-2xl border ${compact ? 'p-3' : 'p-4'} text-sm`;
  if (!st.enabled) return <p className={`${box} bg-slate-50 border-slate-200 text-slate-700`}>{info.name} is not available at the moment.</p>;
  if (st.blocked) return <p className={`${box} bg-gold-50 border-gold-200 text-gold-900 flex gap-2`}><Lock className="w-4 h-4 mt-0.5 shrink-0" />{st.blocked}{/sign in/i.test(st.blocked) && <> <Link className="font-semibold underline" href={`/login?next=${encodeURIComponent(typeof window !== 'undefined' ? location.pathname + location.search : '/')}`}>Sign in</Link></>}</p>;
  if (st.admin) return <p className={`${box} bg-brand-50 border-brand-100 text-brand-900`}><strong>Administrator test:</strong> free, up to 10 a day. Candidates see {st.price ? `${inr(st.price)} per use` : 'it free'}.</p>;
  if (st.price === 0) return <p className={`${box} bg-emerald-50 border-emerald-200 text-emerald-900 flex gap-2`}><Sparkles className="w-4 h-4 mt-0.5 shrink-0" />Free · {Math.max(0, st.perDay - st.usedToday)} of {st.perDay} left today.</p>;
  return (
    <div className={`${box} bg-white border-gold-200 space-y-2`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-slate-900">{inr(st.price)} <span className="font-normal text-slate-600">for {info.unit}</span></span>
        {(st.credits > 0 || st.includedLetters > 0) && <span className="text-xs font-semibold text-emerald-700">{st.includedLetters ? 'Included with your AI resume session' : `${st.credits} paid use${st.credits === 1 ? '' : 's'} ready`}</span>}
      </div>
      {st.credits === 0 && !st.includedLetters && (online === null ? <p className="text-xs text-slate-500">Checking payment options…</p> : !online.configured ? <p className="text-xs text-slate-600">Online payment is not available right now.</p>
        : <PayButton product="ai_addon" aiFeature={st.feature} label={`Pay ${inr(st.price)}`} description={info.name} onPaid={onPaid} />)}
      {st.feature === 'cover_letter' && <p className="text-[11px] text-slate-500">Each <Link className="underline" href="/candidate/ai-resume">AI resume session</Link> includes 3 cover letters.</p>}
    </div>
  );
}

export function AiHeader({ icon: Icon, title, intro, back = '/candidate/ai-tools' }: { icon: React.ElementType; title: string; intro: React.ReactNode; back?: string }) {
  return (
    <div className="space-y-1">
      <Link href={back} className="text-xs text-slate-500 hover:text-brand-700 font-medium">← AI tools</Link>
      <h1 className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2"><Icon className="w-7 h-7 text-gold-500" /> {title}</h1>
      <p className="text-sm text-slate-600 max-w-3xl">{intro}</p>
    </div>
  );
}

export const card = 'p-5 rounded-2xl bg-white border border-slate-200 shadow-sm';
export const input = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-100';
export const btn = 'px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50';
export const btn2 = 'px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50';
export const AI_NOTE = 'AI can make mistakes. Read every line and correct anything that is not exactly right before you use it.';

/** Browser dictation (Chrome, Edge, Safari): appends recognised speech to a text field. */
export function useDictation(onText: (t: string) => void) {
  const [on, setOn] = useState(false);
  const [supported, setSupported] = useState(false);
  const rec = React.useRef<{ stop: () => void } | null>(null);
  useEffect(() => { setSupported(typeof window !== 'undefined' && !!((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition)); }, []);
  const toggle = () => {
    if (on) { rec.current?.stop(); setOn(false); return; }
    const W = window as unknown as Record<string, new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void; onend: () => void; start: () => void; stop: () => void }>;
    const R = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!R) return;
    const r = new R();
    r.lang = 'en-IN'; r.continuous = true; r.interimResults = false;
    r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim()); };
    r.onend = () => setOn(false);
    rec.current = r; r.start(); setOn(true);
  };
  return { on, supported, toggle };
}
