/*
 * Admin service control centre: is everything that takes money working, what needs fixing, what is active,
 * and every fee in one place. Used by /api/admin/services and the Services & prices tab.
 */
import { withDb, accountOf } from './db';
import { readJson, writeJson } from './persist';
import { STORAGE_KEYS, StorageService, isInstituteSubscribed } from '@/lib/storage';
import { razorpayPublic, paymentProblems, type PaymentProblem } from './payments';
import { aiConfigured, lastAiProblem } from './ai';
import { emailConfigured } from './mailer';
import { smsConfigured } from './sms';
import { adsSettings } from './adsense';
import { productLabel, paymentState } from '@/lib/paymentLabel';
import { feesOf, validateFees, applyFees, feeChanges, type Fees } from '@/lib/serviceFees';
import type { AcademicEvent, Institute, Job, Payment, PlanSettings } from '@/types';

export type CheckState = 'ok' | 'warning' | 'error' | 'off';
export interface HealthCheck { id: string; title: string; state: CheckState; detail: string; help?: string }
export interface ServiceIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  /** reapply: switch the service on again · reconcile: ask Razorpay about unfinished orders. */
  fix?: 'reapply' | 'reconcile';
  paymentId?: string;
  /** Admin tab where it is handled. */
  tab?: string;
}
export interface ActiveService { paymentId: string; label: string; customer: string; email: string; source: string; amount: number; listPrice?: number; activeUntil?: string; endable: boolean; reason?: string }
export interface FeeChange { at: string; by: string; label: string; from: string; to: string }

const FEE_HISTORY = 'fee-history';
const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const addDays = (iso: string, d: number) => { const x = new Date(`${iso}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const rs = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export async function healthChecks(): Promise<HealthCheck[]> {
  const rzp = razorpayPublic();
  const problem = lastAiProblem();
  const ads = await adsSettings().catch(() => null);
  return [
    {
      id: 'razorpay', title: 'Online payments (Razorpay)',
      state: !rzp.configured ? 'error' : rzp.testMode ? 'warning' : !rzp.webhook ? 'warning' : 'ok',
      detail: !rzp.configured ? 'Not connected: customers cannot pay online.' : rzp.testMode ? 'Connected in TEST mode: no real money is collected.' : !rzp.webhook ? 'Live, but the webhook secret is not set: a payment whose browser closes early is only picked up by “Check unfinished orders”.' : 'Live, with webhook.',
      help: !rzp.configured ? 'Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the hosting secrets.' : !rzp.webhook ? 'Add RAZORPAY_WEBHOOK_SECRET and the webhook URL https://www.acadexmatch.com/api/payments/webhook in Razorpay.' : undefined,
    },
    {
      id: 'ai', title: 'AI services (Claude)',
      state: !aiConfigured() ? 'error' : problem ? 'error' : 'ok',
      detail: !aiConfigured() ? 'No AI key: the AI resume builder and AI features cannot run.' : problem ? `Last request failed: ${problem.message}` : 'Working (no recent failure).',
      help: problem && /credit|billing/i.test(problem.message) ? 'Add credit at console.anthropic.com → Plans & Billing.' : problem && /key|auth/i.test(problem.message) ? 'Check ANTHROPIC_API_KEY in the hosting secrets.' : undefined,
    },
    { id: 'email', title: 'E-mail (receipts, invoices)', state: emailConfigured() ? 'ok' : 'error', detail: emailConfigured() ? 'Configured.' : 'Not configured: receipts and sign-in codes cannot be sent.' },
    { id: 'sms', title: 'SMS', state: smsConfigured() ? 'ok' : 'off', detail: smsConfigured() ? 'Configured.' : 'Not configured (optional).' },
    {
      id: 'adsense', title: 'Advertising (AdSense)',
      state: !ads?.publisherId ? 'off' : ads.enabled ? 'ok' : 'off',
      detail: !ads?.publisherId ? 'No publisher ID.' : ads.enabled ? `Ads on (${ads.publisherId}).` : `Ready (${ads.publisherId}); ads switched off.`,
    },
  ];
}

/** Everything that needs the administrator's attention, most serious first. */
export async function serviceIssues(): Promise<ServiceIssue[]> {
  const today = todayIso();
  return withDb(null, db => {
    const out: ServiceIssue[] = [];
    const payments = (db[STORAGE_KEYS.PAYMENTS] as Payment[]) || [];
    const s = (db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>) || {};

    for (const p of paymentProblems(db) as PaymentProblem[]) {
      out.push({ id: `problem:${p.paymentId}`, severity: p.canFix ? 'error' : 'warning', title: `${p.label} — ${p.customer}`, detail: p.problem, fix: p.canFix ? 'reapply' : undefined, paymentId: p.paymentId, tab: p.canFix ? undefined : 'premium' });
    }

    const stuck = payments.filter(p => p.status === 'created' && (p.source || 'razorpay') === 'razorpay' && Date.now() - Date.parse(p.createdAt) > 30 * 60_000 && Date.now() - Date.parse(p.createdAt) < 30 * 86400_000);
    if (stuck.length) out.push({ id: 'stuck-orders', severity: 'warning', title: `${stuck.length} unfinished order${stuck.length === 1 ? '' : 's'}`, detail: 'Orders started more than 30 minutes ago that never finished. If money was taken, checking with Razorpay switches the service on; otherwise the order is closed.', fix: 'reconcile' });

    const fees = feesOf(s);
    const zero = [fees.featured.price, fees.urgent.price, fees.events.event, fees.events.conference, fees.aiResume.price, ...Object.values(fees.institution.prices)].some(v => !v || v < 1);
    if (zero) out.push({ id: 'price-missing', severity: 'error', title: 'A paid service has no price', detail: 'Customers will see an error when they try to pay. Set it in All fees below.' });

    const events = (db[STORAGE_KEYS.EVENTS] as AcademicEvent[]) || [];
    const waiting = events.filter(e => e.status === 'under_review' && e.endDate >= today && e.paidAt && Date.now() - Date.parse(e.paidAt) > 2 * 86400_000);
    if (waiting.length) out.push({ id: 'events-review', severity: 'warning', title: `${waiting.length} paid listing${waiting.length === 1 ? '' : 's'} waiting for review for over 2 days`, detail: 'The organisers have paid; approve or reject them so they are not left waiting.', tab: 'events' });

    const jobs = (db[STORAGE_KEYS.JOBS] as Job[]) || [];
    const promotedClosed = jobs.filter(j => j.status !== 'published' && ((j.featuredUntil && j.featuredUntil >= today) || (j.urgentUntil && j.urgentUntil >= today)));
    if (promotedClosed.length) out.push({ id: 'promoted-closed', severity: 'info', title: `${promotedClosed.length} promoted vacanc${promotedClosed.length === 1 ? 'y is' : 'ies are'} no longer published`, detail: `Paid promotion time is running on vacancies that are not shown: ${promotedClosed.slice(0, 3).map(j => j.title).join('; ')}${promotedClosed.length > 3 ? '…' : ''}. Consider a refund or a complimentary promotion on their new vacancy.`, tab: 'vacancies' });

    const insts = (db[STORAGE_KEYS.INSTITUTES] as Institute[]) || [];
    const soon = insts.filter(i => isInstituteSubscribed(i) && i.subscription?.activeUntil && i.subscription.activeUntil <= addDays(today, 14));
    if (soon.length) out.push({ id: 'plans-ending', severity: 'info', title: `${soon.length} institution plan${soon.length === 1 ? '' : 's'} end within 14 days`, detail: soon.slice(0, 5).map(i => `${i.name} (${i.subscription!.activeUntil})`).join('; ') + '. Renewal reminders are e-mailed automatically.', tab: 'premium' });

    const order = { error: 0, warning: 1, info: 2 };
    return out.sort((a, b) => order[a.severity] - order[b.severity]);
  });
}

/** Services currently switched on (paid, offline, complimentary and administrator tests), newest first. */
export async function activeServices(limit = 150): Promise<ActiveService[]> {
  const today = todayIso();
  return withDb(null, db => ((db[STORAGE_KEYS.PAYMENTS] as Payment[]) || [])
    .filter(p => p.status === 'paid' && p.product !== 'donation' && !p.testEnded && paymentState(p) !== 'refunded' && !(p.events || []).some(e => e.type === 'access_ended') && (!p.activeUntil || p.activeUntil >= today))
    .sort((a, b) => (b.paidAt || b.createdAt).localeCompare(a.paidAt || a.createdAt))
    .slice(0, limit)
    .map(p => ({
      paymentId: p.id, label: productLabel(p), customer: p.instituteName || p.userName || '', email: p.userEmail || '',
      source: p.source === 'complimentary' ? 'Complimentary' : p.source === 'admin_test' ? 'Administrator test' : p.source === 'offline' ? 'Paid offline' : 'Paid online',
      amount: p.amount, listPrice: p.listPrice, activeUntil: p.activeUntil, endable: p.source === 'complimentary' || p.source === 'admin_test', reason: p.grantReason,
    })));
}

export async function currentFees(): Promise<Fees> {
  return withDb(null, db => feesOf(db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>));
}

export async function feeHistory(): Promise<FeeChange[]> {
  try { return ((await readJson<FeeChange[]>(FEE_HISTORY)) || []).slice(0, 100); } catch { return []; }
}

/** Saves every fee at once (server-side, validated), logs each change and keeps a history. */
export async function saveFees(adminId: string, input: unknown): Promise<{ ok: true; fees: Fees; changes: FeeChange[] } | { ok: false; error: string }> {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Nothing to save.' };
  const r = await withDb(adminId, (db, c) => {
    const me = accountOf(db, adminId);
    if (me?.role !== 'super_admin') return { ok: false as const, error: 'Only the platform administrator can change fees.' };
    const raw = (db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>) || {};
    const before = feesOf(raw);
    // Start from the current fees so a partial form never wipes a value it did not send.
    const x = input as Partial<Fees>;
    const next: Fees = {
      institution: { prices: { ...before.institution.prices, ...(x.institution?.prices || {}) }, months: x.institution?.months ?? before.institution.months },
      featured: { ...before.featured, ...(x.featured || {}) },
      urgent: { ...before.urgent, ...(x.urgent || {}) },
      events: { ...before.events, ...(x.events || {}) },
      aiResume: { ...before.aiResume, ...(x.aiResume || {}) },
      aiTools: Object.fromEntries(Object.entries(before.aiTools).map(([k, v]) => [k, { ...v, ...((x.aiTools || {})[k as keyof Fees['aiTools']] || {}) }])) as Fees['aiTools'],
      gstPercent: x.gstPercent ?? before.gstPercent,
    };
    const err = validateFees(next);
    if (err) return { ok: false as const, error: err };
    const changes = feeChanges(before, next);
    if (!changes.length) return { ok: true as const, fees: before, changes: [] as FeeChange[] };
    c.set(STORAGE_KEYS.PLAN_SETTINGS, applyFees(raw, next));
    const at = new Date().toISOString();
    for (const ch of changes) StorageService.addAuditLog(`Fee changed — ${ch.label}: ${ch.from} → ${ch.to}`, 'plan-settings', 'AUTHENTICATION');
    return { ok: true as const, fees: next, changes: changes.map(ch => ({ at, by: me.email, ...ch })) };
  }, { write: true });
  if (r.ok && r.changes.length) {
    const hist = await feeHistory();
    await writeJson(FEE_HISTORY, [...r.changes, ...hist].slice(0, 200)).catch(() => undefined);
  }
  return r;
}

export { rs as formatInr };
