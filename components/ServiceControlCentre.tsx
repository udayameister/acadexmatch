'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleOff, Gift, History, Info, Loader2, RefreshCw, Save, Search, Stethoscope, Wrench, XCircle } from 'lucide-react';
import { StorageService, INSTITUTION_CATEGORIES } from '@/lib/storage';
import { useStorageValue } from '@/lib/useAuth';
import { hydrate } from '@/lib/clientSync';
import { AI_FEATURES, AI_FEATURE_KEYS, type AiFeature } from '@/lib/aiTools';
import { feeChanges, validateFees, type Fees } from '@/lib/serviceFees';
import { EVENT_KIND_SHORT, productForKind } from '@/lib/events';
import type { AcademicEvent, Institute, Job, PaymentProduct } from '@/types';
import type { ActiveService, FeeChange, HealthCheck, ServiceIssue } from '@/lib/server/serviceCentre';

type Tab = 'premium' | 'events' | 'site' | 'vacancies';
interface Overview { checks: HealthCheck[]; issues: ServiceIssue[]; active: ActiveService[]; fees: Fees; history: FeeChange[] }

const card = 'p-5 rounded-2xl bg-white border border-slate-200 shadow-sm';
const field = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-100';
const btn = 'px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50';
const btn2 = 'px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50';
const fmtDate = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const rs = (n: number) => `₹${n.toLocaleString('en-IN')}`;

async function post(body: Record<string, unknown>): Promise<Record<string, unknown> & { ok?: boolean; error?: string }> {
  const r = await fetch('/api/admin/services', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return r.ok ? { ok: true, ...d } : { ok: false, error: d.error || `Request failed (${r.status}).` };
}

const STATE: Record<HealthCheck['state'], { icon: React.ElementType; cls: string; label: string }> = {
  ok: { icon: CheckCircle2, cls: 'text-emerald-700 bg-emerald-50 border-emerald-200', label: 'Working' },
  warning: { icon: AlertTriangle, cls: 'text-gold-900 bg-gold-50 border-gold-200', label: 'Check' },
  error: { icon: XCircle, cls: 'text-crimson-700 bg-crimson-50 border-crimson-200', label: 'Problem' },
  off: { icon: CircleOff, cls: 'text-slate-600 bg-slate-50 border-slate-200', label: 'Off' },
};
const SEVERITY: Record<ServiceIssue['severity'], { icon: React.ElementType; cls: string }> = {
  error: { icon: XCircle, cls: 'border-crimson-200 bg-crimson-50/50' },
  warning: { icon: AlertTriangle, cls: 'border-gold-200 bg-gold-50/50' },
  info: { icon: Info, cls: 'border-slate-200 bg-slate-50' },
};

/**
 * Admin: one place to manage every paid service — health, problems with one-click fixes, all fees,
 * complimentary services and everything currently switched on.
 */
export default function ServiceControlCentre({ onOpen }: { onOpen: (tab: Tab) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/services', { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) { setErr('Could not load the service overview.'); return; }
    setErr(''); setData(await r.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!data) return <div className={`${card} text-sm text-slate-500 flex items-center gap-2`}>{err || <><Loader2 className="w-4 h-4 animate-spin" /> Checking every service…</>}</div>;
  return (
    <div className="space-y-6">
      <Health checks={data.checks} onReload={load} />
      <Issues issues={data.issues} onDone={load} onOpen={onOpen} />
      <FeesEditor fees={data.fees} history={data.history} onSaved={load} />
      <GrantService onDone={load} />
      <ActiveList rows={data.active} onDone={load} onOpen={onOpen} />
    </div>
  );
}

function Health({ checks, onReload }: { checks: HealthCheck[]; onReload: () => void }) {
  return (
    <div className={`${card} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Stethoscope className="w-4 h-4 text-gold-600" /> Service health</h3>
        <button type="button" onClick={onReload} className={btn2}><RefreshCw className="w-3.5 h-3.5" /> Check again</button>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {checks.map(c => {
          const st = STATE[c.state];
          return (
            <div key={c.id} className="p-3 rounded-xl border border-slate-200 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-800">{c.title}</span>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${st.cls}`}><st.icon className="w-3 h-3" />{st.label}</span>
              </div>
              <p className="text-xs text-slate-600">{c.detail}</p>
              {c.help && <p className="text-xs text-brand-900 font-medium">{c.help}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Issues({ issues, onDone, onOpen }: { issues: ServiceIssue[]; onDone: () => void; onOpen: (t: Tab) => void }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fix = async (i: ServiceIssue) => {
    setBusy(i.id); setMsg(null);
    const r = await post(i.fix === 'reconcile' ? { action: 'reconcile' } : { action: 'fix', paymentId: i.paymentId });
    setBusy('');
    if (!r.ok) { setMsg({ ok: false, text: r.error || 'Could not fix it.' }); return; }
    setMsg({ ok: true, text: i.fix === 'reconcile' ? `Checked ${r.checked ?? 0} order(s): ${r.paid ?? 0} paid and switched on, ${r.failed ?? 0} closed.` : String(r.note || 'Fixed.') });
    await hydrate().catch(() => undefined);
    onDone();
  };
  return (
    <div className={`${card} space-y-3`}>
      <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Wrench className="w-4 h-4 text-gold-600" /> Needs attention {issues.length > 0 && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-crimson-50 text-crimson-700 border border-crimson-200">{issues.length}</span>}</h3>
      {issues.length === 0 ? <p className="text-sm text-emerald-700 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Nothing needs fixing: every paid service has switched on as it should.</p> : (
        <ul className="space-y-2">
          {issues.map(i => {
            const sv = SEVERITY[i.severity];
            return (
              <li key={i.id} className={`p-3 rounded-xl border flex flex-wrap items-start gap-3 ${sv.cls}`}>
                <sv.icon className="w-4 h-4 mt-0.5 shrink-0 text-slate-600" />
                <div className="flex-1 min-w-[200px]"><p className="text-sm font-semibold text-slate-900">{i.title}</p><p className="text-xs text-slate-600">{i.detail}</p></div>
                {i.fix && <button type="button" disabled={!!busy} onClick={() => fix(i)} className={btn2}>{busy === i.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}{i.fix === 'reconcile' ? 'Check with Razorpay' : 'Fix now'}</button>}
                {i.tab && <button type="button" onClick={() => onOpen(i.tab as Tab)} className={btn2}>Open</button>}
              </li>
            );
          })}
        </ul>
      )}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`}>{msg.text}</p>}
    </div>
  );
}

/* ----------------------------------------------- Fees ----------------------------------------------- */

function Num({ label, value, onChange, prefix, suffix, min = 1, ariaLabel }: { label: string; value: number; onChange: (n: number) => void; prefix?: string; suffix?: string; min?: number; ariaLabel?: string }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { setTxt(String(value)); }, [value]);
  const bad = !/^\d+$/.test(txt) || Number(txt) < min;
  return (
    <label className="block text-xs font-semibold text-slate-700">{label}
      <span className={`mt-1 flex items-center rounded-xl border bg-white ${bad ? 'border-crimson-300' : 'border-slate-200'} focus-within:ring-2 focus-within:ring-brand-100`}>
        {prefix && <span className="pl-3 text-sm text-slate-500">{prefix}</span>}
        <input inputMode="numeric" aria-label={ariaLabel || label} aria-invalid={bad || undefined} value={txt} onChange={e => { setTxt(e.target.value); if (/^\d+$/.test(e.target.value)) onChange(Number(e.target.value)); else onChange(NaN); }} className="w-full px-2 py-2 text-sm bg-transparent focus:outline-none min-w-0" />
        {suffix && <span className="pr-3 text-xs text-slate-500 whitespace-nowrap">{suffix}</span>}
      </span>
    </label>
  );
}

function FeesEditor({ fees, history, onSaved }: { fees: Fees; history: FeeChange[]; onSaved: () => void }) {
  const [f, setF] = useState<Fees>(fees);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  useEffect(() => { setF(fees); }, [fees]);
  const problem = validateFees(f);
  const changes = useMemo(() => (problem ? [] : feeChanges(fees, f)), [fees, f, problem]);
  const set = (fn: (x: Fees) => void) => setF(prev => { const x: Fees = JSON.parse(JSON.stringify(prev)); fn(x); return x; });
  const ai = (k: AiFeature) => f.aiTools[k];

  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await post({ action: 'fees', fees: f });
    setBusy(false); setReview(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error || 'Could not save.' }); return; }
    const n = (r.changes as unknown[] | undefined)?.length || 0;
    setMsg({ ok: true, text: n ? `${n} fee${n === 1 ? '' : 's'} saved. New orders use them now; earlier payments keep what was charged.` : 'Nothing changed.' });
    await hydrate().catch(() => undefined);
    onSaved();
  };

  return (
    <div className={`${card} space-y-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900">All fees</h3>
        <button type="button" onClick={() => setShowHistory(v => !v)} className={btn2}><History className="w-3.5 h-3.5" /> {showHistory ? 'Hide' : 'Show'} fee history</button>
      </div>
      <p className="text-xs text-slate-500">Every price the platform charges, in rupees including GST. Changes apply to new orders only; a payment already made keeps its amount. Each change is written to the audit log.</p>

      {showHistory && (
        <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
          {history.length === 0 ? <p className="p-3 text-xs text-slate-500">No fee changes recorded yet.</p> : (
            <table className="w-full text-xs"><tbody>
              {history.map((h, i) => <tr key={i} className="border-b border-slate-100 last:border-0"><td className="p-2 text-slate-500 whitespace-nowrap">{new Date(h.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td><td className="p-2 font-semibold text-slate-800">{h.label}</td><td className="p-2 text-slate-600 whitespace-nowrap">{h.from} → {h.to}</td><td className="p-2 text-slate-500">{h.by}</td></tr>)}
            </tbody></table>
          )}
        </div>
      )}

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-slate-800">Institution plan</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {INSTITUTION_CATEGORIES.map(c => <Num key={c.key} label={c.label} prefix="₹" value={f.institution.prices[c.key]} onChange={n => set(x => { x.institution.prices[c.key] = n; })} />)}
          <Num label="Plan length" suffix="months" value={f.institution.months} onChange={n => set(x => { x.institution.months = n; })} />
        </div>
      </section>

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-slate-800">Vacancy promotions and event listings</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Num label="Featured vacancy" prefix="₹" value={f.featured.price} onChange={n => set(x => { x.featured.price = n; })} />
          <Num label="Featured for" suffix="days" value={f.featured.days} onChange={n => set(x => { x.featured.days = n; })} />
          <Num label="Urgent vacancy" prefix="₹" value={f.urgent.price} onChange={n => set(x => { x.urgent.price = n; })} />
          <Num label="Urgent for" suffix="days" value={f.urgent.days} onChange={n => set(x => { x.urgent.days = n; })} />
          <Num label="FDP / workshop / seminar" prefix="₹" value={f.events.event} onChange={n => set(x => { x.events.event = n; })} />
          <Num label="Conference" prefix="₹" value={f.events.conference} onChange={n => set(x => { x.events.conference = n; })} />
        </div>
      </section>

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-slate-800">AI resume builder</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 items-end">
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 pb-2"><input type="checkbox" checked={f.aiResume.enabled} onChange={e => set(x => { x.aiResume.enabled = e.target.checked; })} /> On</label>
          <Num label="Per session" prefix="₹" value={f.aiResume.price} onChange={n => set(x => { x.aiResume.price = n; })} />
          <Num label="Premium members" prefix="₹" value={f.aiResume.premiumPrice} onChange={n => set(x => { x.aiResume.premiumPrice = n; })} />
        </div>
      </section>

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-slate-800">AI features</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200"><th className="py-2 pr-2">Feature</th><th className="py-2 pr-2">For</th><th className="py-2 pr-2">On</th><th className="py-2 pr-2 w-32">Price per use</th><th className="py-2 w-32">Free uses / day</th></tr></thead>
            <tbody>
              {AI_FEATURE_KEYS.map(k => {
                const info = AI_FEATURES[k];
                return (
                  <tr key={k} className="border-b border-slate-100 last:border-0 align-middle">
                    <td className="py-1.5 pr-2 font-medium text-slate-800">{info.name}</td>
                    <td className="py-1.5 pr-2 text-xs text-slate-500">{info.audience === 'candidate' ? 'Candidates' : info.audience === 'institution' ? 'Institutions (in plan)' : 'Everyone'}</td>
                    <td className="py-1.5 pr-2"><input type="checkbox" aria-label={`${info.name} on`} checked={ai(k).enabled} onChange={e => set(x => { x.aiTools[k].enabled = e.target.checked; })} /></td>
                    <td className="py-1.5 pr-2">{info.audience === 'candidate' ? <Num label="" ariaLabel={`${info.name} price`} prefix="₹" min={0} value={ai(k).price} onChange={n => set(x => { x.aiTools[k].price = n; })} /> : <span className="text-xs text-slate-500">—</span>}</td>
                    <td className="py-1.5"><Num label="" ariaLabel={`${info.name} free uses a day`} value={ai(k).perDay} onChange={n => set(x => { x.aiTools[k].perDay = n; })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-500">A candidate feature at ₹0 is free, limited to the daily uses. Institution features are included in the institution plan.</p>
      </section>

      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Num label="GST included in prices" suffix="%" min={0} value={f.gstPercent} onChange={n => set(x => { x.gstPercent = n; })} />
      </section>

      {problem && <p className="text-sm text-crimson-700">{problem}</p>}
      {review && changes.length > 0 && (
        <div className="p-3 rounded-xl bg-ivory border border-gold-200 space-y-2">
          <p className="text-sm font-semibold text-slate-900">Confirm {changes.length} change{changes.length === 1 ? '' : 's'}</p>
          <ul className="text-sm text-slate-700 space-y-0.5">{changes.map(c => <li key={c.label}><strong>{c.label}:</strong> {c.from} → {c.to}</li>)}</ul>
          <div className="flex gap-2"><button type="button" disabled={busy} onClick={save} className={btn}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save these fees</button><button type="button" onClick={() => setReview(false)} className={btn2}>Back</button></div>
        </div>
      )}
      {!review && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!!problem || changes.length === 0} onClick={() => setReview(true)} className={btn}><Save className="w-4 h-4" /> Review {changes.length || ''} change{changes.length === 1 ? '' : 's'}</button>
          {changes.length > 0 && <button type="button" onClick={() => setF(fees)} className={btn2}>Undo changes</button>}
        </div>
      )}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`}>{msg.text}</p>}
    </div>
  );
}

/* ------------------------------------------ Complimentary -------------------------------------------- */

const GRANT_OPTIONS: { product: PaymentProduct; label: string }[] = [
  { product: 'featured_listing', label: 'Featured vacancy' },
  { product: 'urgent_listing', label: 'Urgent vacancy' },
  { product: 'institution_premium', label: 'Institution plan' },
  { product: 'event_listing', label: 'FDP / workshop / seminar listing' },
  { product: 'conference_listing', label: 'Conference listing' },
  { product: 'ai_resume', label: 'AI resume builder session' },
  { product: 'ai_addon', label: 'Paid AI feature uses' },
];

function GrantService({ onDone }: { onDone: () => void }) {
  const jobs = useStorageValue<Job[]>(() => StorageService.getJobs(), []);
  const institutes = useStorageValue<Institute[]>(() => StorageService.getInstitutes(), []);
  const events = useStorageValue<AcademicEvent[]>(() => StorageService.getEvents(), []);
  const [g, setG] = useState({ product: 'featured_listing' as PaymentProduct, jobId: '', instituteId: '', eventId: '', email: '', aiFeature: 'cover_letter', uses: '1', days: '', months: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const published = useMemo(() => jobs.filter(j => j.status === 'published').sort((a, b) => a.title.localeCompare(b.title)), [jobs]);
  const unpaid = useMemo(() => events.filter(e => !e.paidAt && !e.feeWaived && e.endDate >= today && productForKind(e.kind) === g.product), [events, g.product, today]);
  const paidAi = AI_FEATURE_KEYS.filter(k => AI_FEATURES[k].audience === 'candidate');
  const p = g.product;
  const target = p === 'featured_listing' || p === 'urgent_listing' ? !!g.jobId : p === 'institution_premium' ? !!g.instituteId : p === 'event_listing' || p === 'conference_listing' ? !!g.eventId : /\S+@\S+/.test(g.email);
  const ready = target && g.reason.trim().length >= 3;

  const give = async () => {
    setBusy(true); setMsg(null);
    const r = await post({ action: 'grant', grant: { product: p, reason: g.reason, jobId: g.jobId, instituteId: g.instituteId, eventId: g.eventId, email: g.email, aiFeature: g.aiFeature, uses: g.uses, days: g.days, months: g.months } });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error || 'Could not give the service.' }); return; }
    const made = (r.payments as { activeUntil?: string; userEmail: string }[]) || [];
    setMsg({ ok: true, text: `Given free to ${made[0]?.userEmail || 'the customer'}${made.length > 1 ? ` (${made.length} uses)` : ''}${made[0]?.activeUntil ? `, active until ${fmtDate(made[0].activeUntil)}` : ''}. Recorded as complimentary in Transactions and the audit log.` });
    setG(x => ({ ...x, reason: '', jobId: '', eventId: '' }));
    await hydrate().catch(() => undefined);
    onDone();
  };

  return (
    <div className={`${card} space-y-3`}>
      <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Gift className="w-4 h-4 text-gold-600" /> Give a service free</h3>
      <p className="text-xs text-slate-500">For goodwill, a complaint, a partner, or a payment made elsewhere. It switches the service on exactly like a payment — a real change on the live site — with ₹0 charged, no receipt and not counted as revenue. End it any time below.</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <label className="block text-xs font-semibold text-slate-700">Service
          <select value={p} onChange={e => setG({ ...g, product: e.target.value as PaymentProduct, eventId: '' })} className={`${field} mt-1`}>
            {GRANT_OPTIONS.map(o => <option key={o.product} value={o.product}>{o.label}</option>)}
          </select>
        </label>
        {(p === 'featured_listing' || p === 'urgent_listing') && <>
          <label className="block text-xs font-semibold text-slate-700 lg:col-span-1">Vacancy
            <select value={g.jobId} onChange={e => setG({ ...g, jobId: e.target.value })} className={`${field} mt-1`}>
              <option value="">Choose a published vacancy…</option>
              {published.map(j => <option key={j.id} value={j.id}>{j.title.slice(0, 60)} — {(j.instituteName || '').slice(0, 35)}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">Days (empty = standard)<input inputMode="numeric" value={g.days} onChange={e => setG({ ...g, days: e.target.value })} className={`${field} mt-1`} /></label>
        </>}
        {p === 'institution_premium' && <>
          <label className="block text-xs font-semibold text-slate-700">Institution
            <select value={g.instituteId} onChange={e => setG({ ...g, instituteId: e.target.value })} className={`${field} mt-1`}>
              <option value="">Choose an institution…</option>
              {[...institutes].sort((a, b) => a.name.localeCompare(b.name)).map(i => <option key={i.id} value={i.id}>{i.name.slice(0, 80)}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">Months (empty = standard)<input inputMode="numeric" value={g.months} onChange={e => setG({ ...g, months: e.target.value })} className={`${field} mt-1`} /></label>
        </>}
        {(p === 'event_listing' || p === 'conference_listing') && (
          <label className="block text-xs font-semibold text-slate-700 lg:col-span-2">Listing waiting for payment
            <select value={g.eventId} onChange={e => setG({ ...g, eventId: e.target.value })} className={`${field} mt-1`}>
              <option value="">{unpaid.length ? 'Choose a listing…' : 'No unpaid listings of this kind'}</option>
              {unpaid.map(e => <option key={e.id} value={e.id}>{EVENT_KIND_SHORT[e.kind]}: {e.title.slice(0, 70)} ({e.organizer.slice(0, 30)})</option>)}
            </select>
          </label>
        )}
        {(p === 'ai_resume' || p === 'ai_addon') && (
          <label className="block text-xs font-semibold text-slate-700">Candidate e-mail<input type="email" value={g.email} onChange={e => setG({ ...g, email: e.target.value })} placeholder="name@example.com" className={`${field} mt-1`} /></label>
        )}
        {p === 'ai_addon' && <>
          <label className="block text-xs font-semibold text-slate-700">Feature
            <select value={g.aiFeature} onChange={e => setG({ ...g, aiFeature: e.target.value })} className={`${field} mt-1`}>
              {paidAi.map(k => <option key={k} value={k}>{AI_FEATURES[k].name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">Uses (1–20)<input inputMode="numeric" value={g.uses} onChange={e => setG({ ...g, uses: e.target.value })} className={`${field} mt-1`} /></label>
        </>}
        <label className="block text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">Reason (kept in the audit log)
          <input value={g.reason} onChange={e => setG({ ...g, reason: e.target.value })} maxLength={300} placeholder="e.g. Payment failed twice at checkout; customer complaint #12" className={`${field} mt-1`} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!ready || busy} onClick={() => { if (confirm('Give this service free now? It switches on immediately.')) give(); }} className={btn}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />} Give free</button>
        {msg && <span role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`}>{msg.text}</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------- Active list --------------------------------------------- */

function ActiveList({ rows, onDone, onOpen }: { rows: ActiveService[]; onDone: () => void; onOpen: (t: Tab) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = rows.filter(r => !q || `${r.label} ${r.customer} ${r.email} ${r.source}`.toLowerCase().includes(q.toLowerCase()));
  const end = async (r: ActiveService) => {
    if (!confirm(`End “${r.label}” for ${r.email} now?`)) return;
    setBusy(r.paymentId); setMsg(null);
    const x = await post({ action: 'end', paymentId: r.paymentId });
    setBusy('');
    setMsg(x.ok ? { ok: true, text: 'Ended.' } : { ok: false, text: x.error || 'Could not end it.' });
    await hydrate().catch(() => undefined);
    onDone();
  };
  return (
    <div className={`${card} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900">Active services ({rows.length})</h3>
        <label className="relative"><Search className="w-4 h-4 absolute left-2.5 top-2.5 text-slate-400" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search customer or service" className={`${field} pl-8 w-64 max-w-full`} /></label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200"><th className="py-2 pr-2">Service</th><th className="py-2 pr-2">Customer</th><th className="py-2 pr-2">How</th><th className="py-2 pr-2">Until</th><th className="py-2"></th></tr></thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.paymentId} className="border-b border-slate-100 last:border-0 align-top">
                <td className="py-2 pr-2 font-medium text-slate-800">{r.label}{r.reason && <div className="text-[11px] font-normal text-slate-500">Reason: {r.reason}</div>}</td>
                <td className="py-2 pr-2 text-slate-700">{r.customer}<div className="text-[11px] text-slate-500">{r.email}</div></td>
                <td className="py-2 pr-2 text-xs text-slate-600 whitespace-nowrap">{r.source}<div>{r.amount ? rs(r.amount) : r.listPrice ? `₹0 (price ${rs(r.listPrice)})` : '₹0'}</div></td>
                <td className="py-2 pr-2 text-xs text-slate-600 whitespace-nowrap">{fmtDate(r.activeUntil)}</td>
                <td className="py-2 text-right whitespace-nowrap">
                  {r.endable ? <button type="button" disabled={!!busy} onClick={() => end(r)} className={btn2}>{busy === r.paymentId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}End</button>
                    : <button type="button" onClick={() => onOpen('premium')} className={btn2}>Refund…</button>}
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={5} className="py-3 text-sm text-slate-500">{rows.length ? 'No match.' : 'No services are active right now.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`}>{msg.text}</p>}
    </div>
  );
}
