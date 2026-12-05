'use client';

import React, { useState } from 'react';
import { CheckCircle2, Loader2, MessageSquareHeart, Send, Star } from 'lucide-react';
import { useCurrentUser } from '@/lib/useAuth';
import { FEEDBACK_AREAS, type FeedbackArea } from '@/lib/feedback';

const RATING_WORDS = ['', 'Poor', 'Needs work', 'Okay', 'Good', 'Excellent'];

/** Home page: feedback about the portal and its services. Read only by the AcadeXMatch team. */
export default function FeedbackSection() {
  const { user } = useCurrentUser();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [area, setArea] = useState<FeedbackArea>('overall');
  const [recommend, setRecommend] = useState<'' | 'yes' | 'maybe' | 'no'>('');
  const [comment, setComment] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [contactOk, setContactOk] = useState(true);
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const needComment = rating > 0 && rating <= 3;
  const shown = hover || rating;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!rating) { setError('Please choose a rating from 1 to 5 stars.'); return; }
    if (needComment && comment.trim().length < 5) { setError('Please tell us briefly what we should improve.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rating, area, recommend: recommend || undefined, comment, name, email, contactOk, website }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) { setError(d.error || 'Could not send your feedback. Please try again.'); return; }
      setDone(true);
    } catch {
      setError('Could not send your feedback. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const reset = () => { setDone(false); setRating(0); setComment(''); setRecommend(''); setArea('overall'); };

  return (
    <section id="feedback" className="max-w-7xl mx-auto px-4 sm:px-8 pb-10 lg:pb-12 scroll-mt-24" aria-labelledby="feedback-heading">
      <div className="rounded-3xl border border-brand-100 bg-gradient-to-br from-white via-blush/40 to-white p-5 sm:p-7 grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700 flex items-center gap-3"><span className="gold-rule" />Your feedback</p>
          <h2 id="feedback-heading" className="font-serif text-2xl sm:text-3xl font-bold text-slate-900 mt-1.5 flex items-center gap-3">
            <MessageSquareHeart className="w-8 h-8 text-brand-700 shrink-0" aria-hidden="true" /> How are we doing?
          </h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Tell us what works and what should be better: searching vacancies, your profile, institution tools, events or the AI features. Every response is read by the AcadeXMatch team and helps decide what we improve next.
          </p>
          <p className="text-xs text-slate-500 mt-3">Your feedback is private: it is not published on the site. Leave your e-mail only if you would like a reply.</p>
        </div>

        <div className="lg:col-span-3 p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-sm">
          {done ? (
            <div className="text-center py-6" role="status">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" aria-hidden="true" />
              <p className="font-serif text-xl font-bold text-slate-900 mt-2">Thank you for your feedback!</p>
              <p className="text-sm text-slate-600 mt-1">It has reached our team.{email || user?.email ? ' If you asked for a reply, we will write to you.' : ''}</p>
              <button type="button" onClick={reset} className="mt-4 text-sm font-semibold text-brand-800 underline">Send more feedback</button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <fieldset>
                <legend className="text-sm font-semibold text-slate-800">Your overall rating <span className="text-crimson-600">*</span></legend>
                <div className="mt-2 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
                  {[1, 2, 3, 4, 5].map(n => (
                    <button key={n} type="button" onClick={() => { setRating(n); setError(""); }} onMouseEnter={() => setHover(n)} aria-label={`${n} star${n > 1 ? 's' : ''} — ${RATING_WORDS[n]}`} aria-pressed={rating === n}
                      className="p-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
                      <Star className={`w-8 h-8 transition ${n <= shown ? 'fill-gold-400 text-gold-500' : 'text-slate-300'}`} aria-hidden="true" />
                    </button>
                  ))}
                  <span className="ml-2 text-sm font-semibold text-slate-700 min-w-[6rem]">{shown ? RATING_WORDS[shown] : ''}</span>
                </div>
              </fieldset>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-sm font-semibold text-slate-800">What is it about?</span>
                  <select value={area} onChange={e => setArea(e.target.value as FeedbackArea)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-700">
                    {(Object.keys(FEEDBACK_AREAS) as FeedbackArea[]).map(a => <option key={a} value={a}>{FEEDBACK_AREAS[a]}</option>)}
                  </select>
                </label>
                <fieldset>
                  <legend className="text-sm font-semibold text-slate-800">Would you recommend us to a colleague?</legend>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    {([['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']] as const).map(([v, l]) => (
                      <button key={v} type="button" onClick={() => setRecommend(recommend === v ? '' : v)} aria-pressed={recommend === v}
                        className={`py-2.5 rounded-xl border text-sm font-semibold transition ${recommend === v ? 'bg-brand-900 border-brand-900 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{l}</button>
                    ))}
                  </div>
                </fieldset>
              </div>

              <label className="block">
                <span className="text-sm font-semibold text-slate-800">{needComment ? <>What should we improve? <span className="text-crimson-600">*</span></> : 'Your comments or suggestions'}</span>
                <textarea value={comment} onChange={e => setComment(e.target.value)} rows={4} maxLength={2000}
                  placeholder={needComment ? 'What went wrong, or what was missing?' : 'What do you like? What would make AcadeXMatch more useful to you?'}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-brand-700" />
                <span className="block text-right text-[11px] text-slate-400">{comment.length}/2000</span>
              </label>

              {user ? (
                <p className="text-xs text-slate-500">Sending as <strong className="text-slate-700">{user.name}</strong> ({user.email}).</p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-sm font-semibold text-slate-800">Name <span className="font-normal text-slate-500">(optional)</span></span>
                    <input value={name} onChange={e => setName(e.target.value)} maxLength={80} autoComplete="name" className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-700" />
                  </label>
                  <label className="block">
                    <span className="text-sm font-semibold text-slate-800">E-mail <span className="font-normal text-slate-500">(optional, for a reply)</span></span>
                    <input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={120} autoComplete="email" className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-700" />
                  </label>
                </div>
              )}
              {(user || email) && (
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={contactOk} onChange={e => setContactOk(e.target.checked)} className="w-4 h-4 accent-brand-800" />
                  You may reply to me about this feedback
                </label>
              )}

              {/* Hidden from people; bots that fill it are ignored. */}
              <div className="hidden" aria-hidden="true">
                <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} /></label>
              </div>

              {error && <p className="text-sm text-crimson-700" role="alert">{error}</p>}
              <button type="submit" disabled={busy} className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send feedback
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
