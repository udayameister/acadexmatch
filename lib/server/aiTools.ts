/*
 * Server side of the AI features (lib/aiTools.ts): access rules, paid "uses", free daily limits, usage statistics
 * and the call to Claude. Every model prompt in the features forbids inventing facts; the features pass only the
 * data the person is entitled to see.
 */
import { randomBytes } from 'crypto';
import { readJson, writeJson } from './persist';
import { withDb, accountOf, unverified } from './db';
import { STORAGE_KEYS, hasInstitutionAccess, DEFAULT_PLAN_SETTINGS, extrasFreeActive } from '@/lib/storage';
import { paymentState } from '@/lib/paymentLabel';
import { AI_FEATURES, AI_ADDON_DAYS, LETTERS_WITH_RESUME, aiToolSettings, type AiFeature } from '@/lib/aiTools';
import { aiConfigured, callClaude, AI_MODELS, AiError, type AiMessage, type AiTool } from './ai';
import type { CandidateProfile, Institute, Payment, PlanSettings, UserAccount } from '@/types';

export type Err = { ok: false; error: string; status: number };
export const fail = (error: string, status = 400): Err => ({ ok: false, error, status });

const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

// ------------------------------------------------------------------ who is asking

export interface Ctx {
  me: UserAccount | null;
  settings: PlanSettings;
  profile: CandidateProfile | null;
  institute: Institute | null;
  payments: Payment[];
  unconfirmed: boolean;
}

export async function context(userId: string | null): Promise<Ctx> {
  return withDb(userId, db => {
    const me = userId ? accountOf(db, userId) || null : null;
    const settings = { ...DEFAULT_PLAN_SETTINGS, ...((db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>) || {}) } as PlanSettings;
    const profile = me ? (((db[STORAGE_KEYS.CANDIDATE_PROFILES] as Record<string, CandidateProfile>) || {})[me.id] || null) : null;
    const institute = me?.instituteId ? ((db[STORAGE_KEYS.INSTITUTES] as Institute[]) || []).find(i => i.id === me.instituteId) || null : null;
    const payments = me ? ((db[STORAGE_KEYS.PAYMENTS] as Payment[]) || []).filter(p => p.userId === me.id && (p.product === 'ai_addon' || p.product === 'ai_resume')) : [];
    return { me, settings, profile, institute, payments, unconfirmed: !!me && unverified(me, db) };
  });
}

const isAdmin = (c: Ctx) => c.me?.role === 'super_admin';
const isStaff = (c: Ctx) => c.me?.role === 'institute_admin' || c.me?.role === 'recruiter';

/** Can this person use the feature at all (not counting payment or limits)? */
export function allowed(c: Ctx, f: AiFeature): Err | null {
  const info = AI_FEATURES[f];
  if (!aiConfigured()) return fail('The AI service is not set up yet.', 409);
  if (!aiToolSettings(c.settings, f).enabled) return fail(`${info.name} is switched off at the moment.`, 409);
  if (!c.me) return info.anonymous ? null : fail('Please sign in.', 401);
  if (c.unconfirmed) return fail('Please confirm your email address first: open the link we emailed you, or send a new one from My account.', 403);
  if (isAdmin(c)) return null;
  if (info.audience === 'candidate' && c.me.role !== 'candidate') return fail(`${info.name} is for candidate accounts.`, 403);
  if (info.audience === 'institution') {
    if (!isStaff(c)) return fail(`${info.name} is for institution accounts.`, 403);
    if (!hasInstitutionAccess(c.institute, c.settings)) return fail('This is part of the institution plan. Your institute needs to be verified (and subscribed once the launch offer ends).', 403);
  }
  return null;
}

// ------------------------------------------------------------------ paid uses ("units") and daily limits

export interface Unit {
  id: string; feature: AiFeature; key: string;
  /** payment:<id> | resume:<AI resume session id> | free | admin */
  source: string;
  createdAt: string; expiresAt: string;
  runs: number;
  data: Record<string, unknown>;
}
interface Store { units: Unit[]; day: string; counts: Partial<Record<AiFeature, number>> }

const locks = new Map<string, Promise<unknown>>();
export async function withStore<T>(userId: string, fn: (s: Store) => T | Promise<T>, write = true): Promise<T> {
  const key = safe(userId);
  const prev = locks.get(key) || Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>(r => { release = r; });
  const chain = prev.then(() => mine);
  locks.set(key, chain);
  await prev.catch(() => undefined);
  try {
    const s: Store = { units: [], day: '', counts: {}, ...((await readJson<Store>(`aitools-${key}`)) || {}) };
    if (s.day !== today()) { s.day = today(); s.counts = {}; }
    const out = await fn(s);
    if (write) await writeJson(`aitools-${key}`, s);
    return out;
  } finally { release(); if (locks.get(key) === chain) locks.delete(key); }
}

/** During the free launch offer a paid AI tool is free, with the feature's daily limit. */
const offerSettings = (s: Partial<PlanSettings>, f: AiFeature) => { const st = aiToolSettings(s, f); return extrasFreeActive(s) ? { ...st, price: 0 } : st; };
const paidOk = (p: Payment) => p.status === 'paid' && paymentState(p) === 'paid' && !p.testEnded;
const addonExpiry = (p: Payment) => new Date(Date.parse(p.paidAt || p.createdAt) + AI_ADDON_DAYS * 86400_000).toISOString();

/** Unused paid uses of a feature. */
export function credits(c: Ctx, units: Unit[], f: AiFeature): Payment[] {
  const used = new Set(units.map(u => u.source));
  const now = new Date().toISOString();
  return c.payments.filter(p => p.product === 'ai_addon' && p.aiFeature === f && paidOk(p) && !used.has(`payment:${p.id}`) && addonExpiry(p) > now)
    .sort((a, b) => (a.paidAt || '').localeCompare(b.paidAt || ''));
}

/** Active AI resume sessions with cover letters left (each includes LETTERS_WITH_RESUME). */
async function resumeLetterSource(c: Ctx, units: Unit[]): Promise<string | null> {
  if (!c.me) return null;
  const st = await readJson<{ sessions: { id: string; paymentId: string; expiresAt: string }[] }>(`airesume-${safe(c.me.id)}`);
  const now = new Date().toISOString();
  for (const s of st?.sessions || []) {
    const p = c.payments.find(x => x.id === s.paymentId && x.product === 'ai_resume');
    if (!p || !paidOk(p) || s.expiresAt < now) continue;
    if (units.filter(u => u.source === `resume:${s.id}`).length < LETTERS_WITH_RESUME) return `resume:${s.id}`;
  }
  return null;
}

/** What this person has for a feature: price, free uses left today, paid uses, letters included with the AI resume. */
export async function status(userId: string | null, f: AiFeature) {
  const c = await context(userId);
  const st = offerSettings(c.settings, f);
  const base = { feature: f, enabled: st.enabled && aiConfigured(), price: st.price, perDay: st.perDay, admin: isAdmin(c), blocked: allowed(c, f)?.error || '' };
  if (!c.me) return { ...base, credits: 0, usedToday: 0, includedLetters: 0, units: [] as ReturnType<typeof publicUnit>[] };
  return withStore(c.me.id, async s => ({
    ...base, credits: credits(c, s.units, f).length, usedToday: s.counts[f] || 0,
    includedLetters: f === 'cover_letter' && (await resumeLetterSource(c, s.units)) ? 1 : 0,
    units: s.units.filter(u => u.feature === f).slice(0, 30).map(publicUnit),
  }), false);
}
export const publicUnit = (u: Unit) => ({ id: u.id, key: u.key, createdAt: u.createdAt, expiresAt: u.expiresAt, runs: u.runs, source: u.source.startsWith('payment') ? 'paid' : u.source.startsWith('resume') ? 'resume' : u.source, data: u.data });

const anonUsed = new Map<string, number>();
const ADMIN_PER_DAY = 10;

/**
 * Starts (or continues) a use of a feature. With a price, it opens a unit paid by an unused payment (or a cover letter
 * included with an AI resume session). Free features and continuing units count against the daily limit.
 * `key` identifies a continuing use (e.g. the vacancy of a cover letter), so rewrites reuse the same unit.
 */
export async function begin(userId: string | null, ip: string, f: AiFeature, opts: { key?: string; maxRuns?: number; newUnit?: boolean; days?: number } = {}): Promise<{ ok: true; c: Ctx; unit: Unit | null } | Err> {
  const c = await context(userId);
  const no = allowed(c, f);
  if (no) return no;
  const st = offerSettings(c.settings, f);
  if (!c.me) {
    const k = `${f}|${ip}|${today()}`;
    const n = anonUsed.get(k) || 0;
    if (n >= st.perDay) return fail(`You have used today’s ${st.perDay} free ${AI_FEATURES[f].name} requests. Sign in or come back tomorrow.`, 429);
    if (anonUsed.size > 50_000) anonUsed.clear();
    anonUsed.set(k, n + 1);
    return { ok: true, c, unit: null };
  }
  return withStore(c.me.id, async s => {
    const now = new Date().toISOString();
    const key = opts.key || '';
    if (opts.key && !opts.newUnit) {
      const u = s.units.find(x => x.feature === f && x.key === key && x.expiresAt > now);
      if (u) {
        if (opts.maxRuns && u.runs >= opts.maxRuns) return fail(`This ${AI_FEATURES[f].name.toLowerCase()} has used its ${opts.maxRuns} AI runs.`, 429);
        u.runs++;
        return { ok: true as const, c, unit: u };
      }
    }
    const make = (source: string, expiresAt: string): Unit => {
      const u: Unit = { id: `u${Date.now().toString(36)}${randomBytes(3).toString('hex')}`, feature: f, key, source, createdAt: now, expiresAt, runs: 1, data: {} };
      s.units.unshift(u); s.units = s.units.slice(0, 300);
      return u;
    };
    const days = (opts.days || AI_ADDON_DAYS) * 86400_000;
    if (isAdmin(c)) {
      if ((s.counts[f] || 0) >= ADMIN_PER_DAY) return fail(`Administrator test limit reached (${ADMIN_PER_DAY} a day).`, 429);
      s.counts[f] = (s.counts[f] || 0) + 1;
      return { ok: true as const, c, unit: opts.key !== undefined ? make('admin', new Date(Date.now() + days).toISOString()) : null };
    }
    if (st.price > 0) {
      const letter = f === 'cover_letter' ? await resumeLetterSource(c, s.units) : null;
      const pay = letter ? null : credits(c, s.units, f)[0];
      if (!letter && !pay) return fail(`Pay ${'₹' + st.price} for ${AI_FEATURES[f].unit}.`, 402);
      return { ok: true as const, c, unit: make(letter || `payment:${pay!.id}`, letter ? new Date(Date.now() + days).toISOString() : addonExpiry(pay!)) };
    }
    if ((s.counts[f] || 0) >= st.perDay) return fail(`You have used today’s ${st.perDay} free ${AI_FEATURES[f].name} requests. Please come back tomorrow.`, 429);
    s.counts[f] = (s.counts[f] || 0) + 1;
    return { ok: true as const, c, unit: opts.key !== undefined ? make('free', new Date(Date.now() + days).toISOString()) : null };
  });
}

/** Loads one of the person's units (to continue a chat, download a file…). */
export async function getUnit(userId: string, id: string, f: AiFeature): Promise<Unit | null> {
  return withStore(userId, s => s.units.find(u => u.id === id && u.feature === f) || null, false);
}
export async function saveUnit(userId: string, id: string, fn: (u: Unit) => void): Promise<Unit | null> {
  return withStore(userId, s => { const u = s.units.find(x => x.id === id); if (u) fn(u); return u || null; });
}
/** Gives back a use that failed before anything was produced. */
export async function refundRun(userId: string | null, f: AiFeature, unitId?: string, created = false): Promise<void> {
  if (!userId) return;
  await withStore(userId, s => {
    if (unitId) {
      const u = s.units.find(x => x.id === unitId);
      if (u && created && u.runs <= 1) s.units = s.units.filter(x => x.id !== unitId);
      else if (u) u.runs = Math.max(0, u.runs - 1);
    }
    if (s.counts[f]) s.counts[f] = Math.max(0, (s.counts[f] || 0) - 1);
  });
}

// ------------------------------------------------------------------ statistics

interface Stats { [f: string]: { runs: number; failures: number; tokensIn: number; tokensOut: number } }
let statsQ: Promise<unknown> = Promise.resolve();
function bump(f: AiFeature, fn: (s: Stats[string]) => void) {
  statsQ = statsQ.then(async () => {
    const s: Stats = (await readJson<Stats>('aitools-stats')) || {};
    s[f] = s[f] || { runs: 0, failures: 0, tokensIn: 0, tokensOut: 0 };
    fn(s[f]);
    await writeJson('aitools-stats', s);
  }).catch(() => undefined);
}
export async function aiToolStats(): Promise<Stats> { await statsQ; return (await readJson<Stats>('aitools-stats')) || {}; }

// ------------------------------------------------------------------ the model call

export const TRUTH = 'Truthfulness is mandatory: use only facts given in the input. Never invent names, institutions, dates, numbers, publications, grants, rules or requirements. When something needed is missing, leave it out or say plainly that it is not given. Use Indian English and a formal, professional tone.';

export async function ask(f: AiFeature, o: { role: 'chat' | 'writer' | 'improver'; system: string; messages: AiMessage[]; maxTokens: number; tool?: AiTool; timeoutMs?: number }) {
  try {
    const r = await callClaude({ model: AI_MODELS[o.role](), system: o.system, messages: o.messages, maxTokens: o.maxTokens, tool: o.tool, timeoutMs: o.timeoutMs ?? 90_000 });
    bump(f, x => { x.runs++; x.tokensIn += r.usage.input; x.tokensOut += r.usage.output; });
    return r;
  } catch (e) {
    bump(f, x => { x.failures++; });
    throw e instanceof AiError ? e : new AiError('The AI service could not answer. Please try again.');
  }
}

/** Calls a tool-using model and returns its structured input, or an error. */
export async function askTool<T>(f: AiFeature, o: Parameters<typeof ask>[1] & { tool: AiTool }): Promise<{ ok: true; data: T } | Err> {
  try {
    const r = await ask(f, o);
    if (!r.tool?.input) return fail('The AI could not finish this time. Please try again.', 424);
    return { ok: true, data: r.tool.input as T };
  } catch (e) { return fail((e as Error).message, (e as AiError).status || 424); }
}

export const str = (v: unknown, max = 4000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/\u0000/g, '').trim().slice(0, max);
export const strList = (v: unknown, n: number, max = 600) => (Array.isArray(v) ? v.map(x => str(x, max)).filter(Boolean).slice(0, n) : []);
