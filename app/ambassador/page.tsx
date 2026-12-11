'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Copy, Gift, Link2, Loader2, Mail, Megaphone, MousePointerClick, Share2, Star, UserCheck, UserPlus, XCircle } from 'lucide-react';
import { useCurrentUser } from '@/lib/useAuth';
import { STAR_REWARDS, STAR_THRESHOLDS, rewardsText } from '@/lib/ambassadors';
import { Stars } from '@/components/AmbassadorsSection';

type Me = {
  id: string; code: string; status: 'pending' | 'approved' | 'rejected' | 'paused'; name: string; designation: string; affiliation: string; city: string; bio: string;
  linkedin?: string; showOnSite: boolean; photoUrl: string | null; link: string; adminNote?: string;
  stats: { clicks: number; signups: number; verified: number; stars: number; next: { star: number; needed: number; at: number } | null };
  rewards: { star: number; at: string; text: string; ok: boolean; error?: string }[];
};

const input = 'w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-normal focus:outline-none focus:ring-2 focus:ring-brand-700';

export default function AmbassadorPage() {
  const { user, ready } = useCurrentUser();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch('/api/ambassadors/me', { cache: 'no-store' });
    setMe(r.ok ? (await r.json()).ambassador : null);
  }, []);
  useEffect(() => { if (user) load(); else if (ready) setMe(null); }, [user, ready, load]);

  const audience = user?.role === 'candidate' || !user ? 'candidate' : 'institution';

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-8 py-10 space-y-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700 flex items-center gap-3"><span className="gold-rule" />Ambassador programme</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-slate-900 mt-2 flex items-center gap-3"><Megaphone className="w-9 h-9 text-brand-700 shrink-0" aria-hidden="true" /> Become an AcadeXMatch ambassador</h1>
        <p className="text-slate-600 mt-3 max-w-3xl">Help faculty, scholars and institutions across India find transparent academic jobs. Share your personal link, earn stars as people join, and get free premium services. Approved ambassadors appear with their photo and affiliation on our home page.</p>
      </header>

      {me && me.status === 'approved' && !editing ? <Dashboard me={me} onEdit={() => setEditing(true)} /> : null}
      {me && me.status !== 'approved' && !editing ? <Status me={me} onEdit={() => setEditing(true)} /> : null}

      <section className="grid md:grid-cols-3 gap-4" aria-label="How it works">
        {[
          { icon: UserPlus, h: '1. Apply', p: 'Tell us your designation and institution, and add a photo. We review every application.' },
          { icon: Share2, h: '2. Share your link', p: 'Send your personal link on WhatsApp, LinkedIn, e-mail or in your department groups.' },
          { icon: Gift, h: '3. Earn stars and rewards', p: 'Each person who joins and confirms their e-mail counts. Stars unlock free premium services automatically.' },
        ].map(s => (
          <div key={s.h} className="p-5 rounded-2xl bg-white border border-slate-200">
            <s.icon className="w-6 h-6 text-brand-700" aria-hidden="true" />
            <h2 className="font-semibold text-slate-900 mt-2">{s.h}</h2>
            <p className="text-sm text-slate-600 mt-1">{s.p}</p>
          </div>
        ))}
      </section>

      <section className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200" aria-labelledby="levels">
        <h2 id="levels" className="font-serif text-xl font-bold text-slate-900">Stars and rewards</h2>
        <p className="text-sm text-slate-600 mt-1">Counted: people who create an account with your link and confirm their e-mail. Rewards are added to your account the moment you reach each star{user ? ` (shown for ${audience === 'candidate' ? 'candidate' : 'institution'} accounts)` : ''}.</p>
        <ol className="mt-4 divide-y divide-slate-100">
          {STAR_THRESHOLDS.map((t, i) => (
            <li key={t} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span className="w-28 shrink-0"><Stars n={i + 1} /></span>
              <span className="text-sm font-semibold text-slate-800 w-40 shrink-0">{t} verified referrals</span>
              <span className="text-sm text-slate-600">
                {user ? rewardsText(STAR_REWARDS[audience][i]) : <>Candidates: {rewardsText(STAR_REWARDS.candidate[i])}. Institutions: {rewardsText(STAR_REWARDS.institution[i])}.</>}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {!ready || me === undefined ? (
        <div className="py-6 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-brand-700" aria-label="Loading" /></div>
      ) : !user ? (
        <div className="p-6 rounded-2xl bg-blush/40 border border-brand-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-slate-700">Sign in or create a free account to apply.</p>
          <div className="flex gap-2">
            <Link href="/login?next=/ambassador" className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold">Sign in</Link>
            <Link href="/register" className="px-4 py-2.5 rounded-xl bg-brand-900 text-white text-sm font-semibold">Create account</Link>
          </div>
        </div>
      ) : user.role === 'super_admin' ? (
        <p className="text-sm text-slate-600">Administrators manage ambassadors in Admin → Ambassadors.</p>
      ) : (!me || editing) ? (
        <ApplyForm me={me || null} defaultName={user.name} onDone={async () => { setEditing(false); await load(); }} onCancel={me ? () => setEditing(false) : undefined} />
      ) : null}

      <p className="text-xs text-slate-500">Fair play: referring yourself, fake or duplicate accounts do not count, and we may pause an ambassador who sends spam. Your referral link records only that a new account came from it; we never share referred people’s details with you.</p>
    </main>
  );
}

function Status({ me, onEdit }: { me: Me; onEdit: () => void }) {
  const s = {
    pending: { icon: Clock, cls: 'bg-gold-50 border-gold-200 text-gold-900', text: 'Thank you for applying! We review applications within a few days and will e-mail you when you are approved.' },
    rejected: { icon: XCircle, cls: 'bg-crimson-50 border-crimson-100 text-crimson-800', text: 'Your application was not accepted this time. You can update your details and apply again a week after the decision.' },
    paused: { icon: XCircle, cls: 'bg-slate-50 border-slate-200 text-slate-700', text: 'Your ambassador link is paused. Please contact info@acadexmatch.com.' },
  }[me.status as 'pending' | 'rejected' | 'paused'];
  return (
    <div className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${s.cls}`} role="status">
      <p className="text-sm flex items-start gap-2"><s.icon className="w-5 h-5 shrink-0" aria-hidden="true" />{s.text}{me.adminNote ? ` Note: ${me.adminNote}` : ''}</p>
      <button type="button" onClick={onEdit} className="px-4 py-2 rounded-xl border border-current text-sm font-semibold shrink-0">Edit my details</button>
    </div>
  );
}

function Dashboard({ me, onEdit }: { me: Me; onEdit: () => void }) {
  const [copied, setCopied] = useState(false);
  const msg = `I use AcadeXMatch to find faculty and academic jobs across India: transparent vacancies, eligibility checks and alerts. Join free with my link:`;
  const enc = encodeURIComponent;
  const shares = [
    { name: 'WhatsApp', href: `https://wa.me/?text=${enc(`${msg} ${me.link}`)}`, cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
    { name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(me.link)}`, cls: 'bg-[#0a66c2] hover:opacity-90 text-white' },
    { name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(me.link)}`, cls: 'bg-[#1877f2] hover:opacity-90 text-white' },
    { name: 'X', href: `https://twitter.com/intent/tweet?text=${enc(msg)}&url=${enc(me.link)}`, cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
    { name: 'Telegram', href: `https://t.me/share/url?url=${enc(me.link)}&text=${enc(msg)}`, cls: 'bg-[#229ed9] hover:opacity-90 text-white' },
  ];
  const copy = async () => { try { await navigator.clipboard.writeText(me.link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* the link stays visible to copy by hand */ } };
  const native = async () => { try { await navigator.share({ title: 'AcadeXMatch', text: msg, url: me.link }); } catch { /* cancelled */ } };
  const s = me.stats;
  const pct = s.next ? Math.round(((s.verified - (STAR_THRESHOLDS[s.stars - 1] || 0)) / (s.next.at - (STAR_THRESHOLDS[s.stars - 1] || 0))) * 100) : 100;

  return (
    <section className="p-5 sm:p-6 rounded-3xl bg-white border border-brand-200 shadow-sm space-y-5" aria-labelledby="my-amb">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {me.photoUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={me.photoUrl} alt="" width={64} height={64} className="w-16 h-16 rounded-full object-cover border border-slate-200" />
          : <span className="w-16 h-16 rounded-full bg-brand-50 border border-brand-100 grid place-items-center"><Star className="w-7 h-7 text-brand-700" aria-hidden="true" /></span>}
        <div className="flex-1 min-w-0">
          <h2 id="my-amb" className="font-serif text-xl font-bold text-slate-900">You are an AcadeXMatch ambassador</h2>
          <p className="text-sm text-slate-600">{me.name} · {me.designation}, {me.affiliation}{me.showOnSite ? ' · shown on our home page' : ' · not shown on the site'}</p>
        </div>
        <button type="button" onClick={onEdit} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold self-start">Edit my details</button>
      </div>

      <div>
        <label htmlFor="ref-link" className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><Link2 className="w-4 h-4" aria-hidden="true" /> Your referral link</label>
        <div className="mt-1 flex flex-col sm:flex-row gap-2">
          <input id="ref-link" readOnly value={me.link} onFocus={e => e.currentTarget.select()} className={`${input} font-mono`} />
          <button type="button" onClick={copy} className="px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0">{copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? 'Copied' : 'Copy link'}</button>
        </div>
        <p className="text-xs text-slate-500 mt-1">Your code: <strong className="font-mono">{me.code}</strong></p>
        <div className="mt-3 flex flex-wrap gap-2">
          {shares.map(x => <a key={x.name} href={x.href} target="_blank" rel="noopener noreferrer" className={`px-3 py-2 rounded-lg text-xs font-semibold ${x.cls}`}>Share on {x.name}</a>)}
          <a href={`mailto:?subject=${enc('Faculty jobs on AcadeXMatch')}&body=${enc(`${msg}\n${me.link}`)}`} className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> E-mail</a>
          {typeof navigator !== 'undefined' && 'share' in navigator && <button type="button" onClick={native} className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 inline-flex items-center gap-1"><Share2 className="w-3.5 h-3.5" /> More…</button>}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon={MousePointerClick} label="Link visits" value={s.clicks} />
        <Stat icon={UserPlus} label="Signed up" value={s.signups} />
        <Stat icon={UserCheck} label="Verified (count for stars)" value={s.verified} strong />
        <div className="p-4 rounded-2xl bg-gold-50/60 border border-gold-200">
          <p className="text-xs text-slate-600">Your stars</p>
          <div className="mt-1"><Stars n={s.stars} size="w-5 h-5" /></div>
          <p className="text-xs text-slate-600 mt-1">{s.next ? `${s.next.needed} more for ★${s.next.star}` : 'Top level reached — thank you!'}</p>
          <div className="mt-2 h-2 rounded-full bg-white overflow-hidden border border-gold-200"><div className="h-full bg-gold-500" style={{ width: `${Math.max(3, Math.min(100, pct))}%` }} /></div>
        </div>
      </div>

      {me.rewards.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><Gift className="w-4 h-4" aria-hidden="true" /> Your rewards</h3>
          <ul className="mt-2 space-y-1">
            {me.rewards.sort((a, b) => a.star - b.star).map(r => (
              <li key={r.star} className="text-sm text-slate-700 flex items-center gap-2">
                {r.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" /> : <Clock className="w-4 h-4 text-gold-600" aria-hidden="true" />}
                ★{r.star}: {r.text}{r.ok ? ` (added ${new Date(r.at).toLocaleDateString('en-IN', { dateStyle: 'medium' })})` : ' — being arranged by our team'}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stat({ icon: Icon, label, value, strong }: { icon: typeof Star; label: string; value: number; strong?: boolean }) {
  return (
    <div className={`p-4 rounded-2xl border ${strong ? 'bg-brand-50 border-brand-200' : 'bg-white border-slate-200'}`}>
      <p className="text-xs text-slate-600 flex items-center gap-1"><Icon className="w-3.5 h-3.5" aria-hidden="true" />{label}</p>
      <p className="text-3xl font-bold text-slate-900 tabular-nums mt-1">{value}</p>
    </div>
  );
}

function ApplyForm({ me, defaultName, onDone, onCancel }: { me: Me | null; defaultName: string; onDone: () => void; onCancel?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<string | null>(me?.photoUrl || null);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true); setError('');
    const fd = new FormData(e.currentTarget);
    fd.set('showOnSite', (e.currentTarget.elements.namedItem('showOnSite') as HTMLInputElement).checked ? 'true' : 'false');
    try {
      const r = await fetch('/api/ambassadors/me', { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'Could not save. Please try again.'); return; }
      onDone();
    } catch { setError('Could not save. Please check your connection.'); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200 space-y-4" aria-labelledby="apply-h">
      <h2 id="apply-h" className="font-serif text-xl font-bold text-slate-900">{me ? 'Your ambassador details' : 'Apply to become an ambassador'}</h2>
      <div className="flex items-center gap-4">
        {preview
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={preview} alt="" className="w-20 h-20 rounded-full object-cover border border-slate-200" />
          : <span className="w-20 h-20 rounded-full bg-slate-100 border border-slate-200 grid place-items-center text-xs text-slate-500">Photo</span>}
        <label className="text-sm text-slate-700">
          <span className="font-semibold">Photo</span> <span className="text-slate-500">(JPG, PNG or WebP, up to 2 MB; a clear, professional photo)</span>
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="block mt-1 text-sm" onChange={e => { const f = e.target.files?.[0]; if (f) setPreview(URL.createObjectURL(f)); }} />
        </label>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block text-sm"><span className="font-semibold text-slate-800">Name as shown</span><input name="name" defaultValue={me?.name || defaultName} maxLength={120} className={`${input} mt-1`} /></label>
        <label className="block text-sm"><span className="font-semibold text-slate-800">Designation *</span><input name="designation" defaultValue={me?.designation} required maxLength={140} placeholder="Assistant Professor, CSE" className={`${input} mt-1`} /></label>
        <label className="block text-sm"><span className="font-semibold text-slate-800">Institution / affiliation *</span><input name="affiliation" defaultValue={me?.affiliation} required maxLength={160} placeholder="Your college or university" className={`${input} mt-1`} /></label>
        <label className="block text-sm"><span className="font-semibold text-slate-800">City</span><input name="city" defaultValue={me?.city} maxLength={80} className={`${input} mt-1`} /></label>
        <label className="block text-sm sm:col-span-2"><span className="font-semibold text-slate-800">LinkedIn or profile link</span><input name="linkedin" defaultValue={me?.linkedin} maxLength={300} placeholder="https://www.linkedin.com/in/…" className={`${input} mt-1`} /></label>
        <label className="block text-sm sm:col-span-2"><span className="font-semibold text-slate-800">A line about you</span><textarea name="bio" defaultValue={me?.bio} maxLength={400} rows={3} placeholder="Why you would recommend AcadeXMatch to colleagues" className={`${input} mt-1`} /></label>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" name="showOnSite" defaultChecked={me ? me.showOnSite : true} className="w-4 h-4 mt-0.5 accent-brand-800" />
        <span>Show my photo, name, designation, affiliation and referral count on the AcadeXMatch home and About pages once I am approved.</span>
      </label>
      {error && <p className="text-sm text-crimson-700" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="px-5 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{me ? 'Save' : 'Apply'}</button>
        {onCancel && <button type="button" onClick={onCancel} className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">Cancel</button>}
      </div>
    </form>
  );
}
