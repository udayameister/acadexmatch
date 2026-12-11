'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, Gift, Loader2, Pause, Play, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { Stars } from '@/components/AmbassadorsSection';
import { STAR_REWARDS, STAR_THRESHOLDS, rewardsText } from '@/lib/ambassadors';

type A = {
  id: string; userId: string; code: string; status: 'pending' | 'approved' | 'rejected' | 'paused'; name: string; designation: string; affiliation: string; city: string; bio: string;
  linkedin?: string; showOnSite: boolean; photoUrl: string | null; appliedAt: string; decidedAt?: string; adminNote?: string; email: string; role: string;
  stats: { clicks: number; signups: number; verified: number; stars: number };
  rewards: { star: number; at: string; text: string; ok: boolean; error?: string }[];
};

const STATUS_CLS = { pending: 'bg-gold-50 text-gold-900 border-gold-200', approved: 'bg-emerald-50 text-emerald-800 border-emerald-200', rejected: 'bg-crimson-50 text-crimson-700 border-crimson-100', paused: 'bg-slate-100 text-slate-600 border-slate-200' };
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50';

/** Admin → Ambassadors: applications, approval, site display, counts and rewards. */
export default function AmbassadorsAdminPanel() {
  const [list, setList] = useState<A[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | A['status']>('all');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/ambassadors', { cache: 'no-store' });
    if (!r.ok) { setErr('Could not load ambassadors.'); return; }
    setList((await r.json()).ambassadors);
  }, []);
  useEffect(() => { load(); }, [load]);

  const post = async (body: object, ok?: string) => {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/admin/ambassadors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Could not save.'); return d; }
      if (d.ambassadors) setList(d.ambassadors);
      if (ok) { setMsg(ok); setTimeout(() => setMsg(''), 5000); }
      return d;
    } finally { setBusy(false); }
  };

  const counts = useMemo(() => {
    const l = list || [];
    return { all: l.length, pending: l.filter(a => a.status === 'pending').length, approved: l.filter(a => a.status === 'approved').length, rejected: l.filter(a => a.status === 'rejected').length, paused: l.filter(a => a.status === 'paused').length, referrals: l.reduce((s, a) => s + a.stats.verified, 0) };
  }, [list]);
  const shown = (list || []).filter(a => filter === 'all' || a.status === filter);

  if (!list) return <div className="p-6 text-sm text-slate-500 flex items-center gap-2">{err || <><Loader2 className="w-4 h-4 animate-spin" /> Loading ambassadors…</>}</div>;

  return (
    <div className="space-y-5">
      {msg && <div className="fixed bottom-6 right-6 z-[60] px-4 py-3 rounded-xl text-sm shadow-xl text-white bg-brand-950" role="status">{msg}</div>}
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="font-serif text-xl font-bold text-slate-900">Ambassadors</h2>
          <p className="text-xs text-slate-500">People apply at <a href="/ambassador" target="_blank" className="underline">/ambassador</a>. Approved ambassadors who agreed are shown on the home and About pages. Only referred accounts with a confirmed e-mail count.</p>
        </div>
        <button type="button" onClick={load} className={`${btn} border border-slate-200 bg-white`}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
        <button type="button" disabled={busy} onClick={async () => { const d = await post({ action: 'rewards' }); if (d && typeof d.granted === 'number') { setMsg(`${d.granted} reward(s) given${d.failed ? `, ${d.failed} could not be given (see below)` : ''}.`); setTimeout(() => setMsg(''), 6000); } }} className={`${btn} bg-brand-900 text-white`}><Gift className="w-3.5 h-3.5" /> Give due rewards now</button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[['Ambassadors', counts.approved], ['Waiting for approval', counts.pending], ['Verified referrals', counts.referrals], ['Rewards given', list.reduce((s, a) => s + a.rewards.filter(r => r.ok).length, 0)]].map(([l, v]) => (
          <div key={l as string} className="p-4 rounded-2xl bg-white border border-slate-200"><p className="text-xs text-slate-500">{l}</p><p className="text-2xl font-bold text-slate-900 tabular-nums">{v}</p></div>
        ))}
      </div>

      <details className="p-4 rounded-2xl bg-white border border-slate-200 text-sm">
        <summary className="cursor-pointer font-semibold text-slate-800">Star levels and automatic rewards</summary>
        <table className="mt-3 w-full text-xs">
          <thead><tr className="text-left text-slate-500"><th className="py-1 pr-3">Star</th><th className="pr-3">Verified referrals</th><th className="pr-3">Candidate reward</th><th>Institution reward</th></tr></thead>
          <tbody>{STAR_THRESHOLDS.map((t, i) => <tr key={t} className="border-t border-slate-100"><td className="py-1.5 pr-3">★{i + 1}</td><td className="pr-3">{t}</td><td className="pr-3">{rewardsText(STAR_REWARDS.candidate[i])}</td><td>{rewardsText(STAR_REWARDS.institution[i])}</td></tr>)}</tbody>
        </table>
        <p className="text-xs text-slate-500 mt-2">Given once per star as complimentary services (₹0, listed under Transactions, never revenue).</p>
      </details>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter ambassadors">
        {(['all', 'pending', 'approved', 'paused', 'rejected'] as const).map(k => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}>
            {k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1)} ({counts[k]})
          </button>
        ))}
      </div>
      {err && <p className="text-sm text-crimson-700">{err}</p>}

      <div className="space-y-3">
        {shown.length === 0 && <p className="text-sm text-slate-500 p-4">No ambassadors here yet.</p>}
        {shown.map(a => (
          <article key={a.id} className={`p-4 sm:p-5 rounded-2xl bg-white border ${a.status === 'pending' ? 'border-gold-300' : 'border-slate-200'}`}>
            <div className="flex flex-col sm:flex-row gap-4">
              {a.photoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={a.photoUrl} alt={`Photo of ${a.name}`} className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0" />
                : <span className="w-16 h-16 rounded-full bg-slate-100 border border-slate-200 grid place-items-center text-[10px] text-slate-500 shrink-0">No photo</span>}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-slate-900">{a.name}</h3>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${STATUS_CLS[a.status]}`}>{a.status}</span>
                  <Stars n={a.stats.stars} />
                  <span className="text-xs text-slate-500 font-mono">{a.code}</span>
                </div>
                <p className="text-sm text-slate-700">{a.designation} · {[a.affiliation, a.city].filter(Boolean).join(', ')}</p>
                <p className="text-xs text-slate-500">{a.email} · {a.role === 'candidate' ? 'Candidate' : 'Institution'} · applied {new Date(a.appliedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}{a.linkedin && <> · <a href={a.linkedin} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-800 underline inline-flex items-center gap-0.5">profile <ExternalLink className="w-3 h-3" /></a></>}</p>
                {a.bio && <p className="text-sm text-slate-600">{a.bio}</p>}
                <p className="text-xs text-slate-600">Visits {a.stats.clicks} · signed up {a.stats.signups} · <strong>verified {a.stats.verified}</strong></p>
                {a.rewards.length > 0 && <ul className="text-xs text-slate-600">{a.rewards.map(r => <li key={r.star}>★{r.star}: {r.text} {r.ok ? '✓' : <span className="text-crimson-700">— not given: {r.error}</span>}</li>)}</ul>}
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                  <input type="checkbox" checked={a.showOnSite} disabled={busy} onChange={e => post({ action: 'update', id: a.id, showOnSite: e.target.checked }, e.target.checked ? 'Shown on the site.' : 'Hidden from the site.')} className="accent-brand-800" />
                  Show on the home and About pages (the ambassador chose: {a.showOnSite ? 'yes' : 'no'})
                </label>
              </div>
              <div className="flex sm:flex-col gap-2 shrink-0">
                {a.status !== 'approved' && <button type="button" disabled={busy} onClick={() => post({ action: 'update', id: a.id, status: 'approved' }, `${a.name} approved.`)} className={`${btn} bg-emerald-700 text-white`}><CheckCircle2 className="w-3.5 h-3.5" /> Approve</button>}
                {a.status === 'pending' && <button type="button" disabled={busy} onClick={() => { const note = prompt('Reason (optional, shown to the applicant):') ?? undefined; post({ action: 'update', id: a.id, status: 'rejected', adminNote: note }, 'Application rejected.'); }} className={`${btn} border border-crimson-200 text-crimson-700`}><XCircle className="w-3.5 h-3.5" /> Reject</button>}
                {a.status === 'approved' && <button type="button" disabled={busy} onClick={() => post({ action: 'update', id: a.id, status: 'paused' }, 'Paused: the link no longer counts.')} className={`${btn} border border-slate-200`}><Pause className="w-3.5 h-3.5" /> Pause</button>}
                {a.status === 'paused' && <button type="button" disabled={busy} onClick={() => post({ action: 'update', id: a.id, status: 'approved' }, 'Resumed.')} className={`${btn} border border-slate-200`}><Play className="w-3.5 h-3.5" /> Resume</button>}
                <button type="button" disabled={busy} onClick={() => { if (confirm(`Delete ${a.name}'s ambassador record, photo and referral history permanently? This cannot be undone.`)) post({ action: 'delete', id: a.id }, 'Deleted.'); }} className={`${btn} border border-slate-200 text-slate-600`}><Trash2 className="w-3.5 h-3.5" /> Delete</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
