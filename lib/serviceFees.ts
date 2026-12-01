/*
 * Every fee the platform charges, in one structure: read from the plan settings, edited in the admin console
 * (Services & prices → All fees), validated and saved on the server (lib/server/serviceCentre.ts).
 * A new fee applies to new orders only; payments already made keep the amount that was charged.
 */
import { INSTITUTION_CATEGORIES, DEFAULT_PROMOTION, categoryPricesOf, DEFAULT_PLAN_SETTINGS } from '@/lib/storage';
import { eventPrices } from '@/lib/events';
import { aiResumePriceFor } from '@/lib/aiResumePricing';
import { AI_FEATURES, AI_FEATURE_KEYS, aiToolSettings, type AiFeature } from '@/lib/aiTools';
import type { InstitutionCategory, PlanSettings } from '@/types';
import { AI_RESUME_DEFAULT_PREMIUM_PRICE_INR } from '@/types';

export interface Fees {
  institution: { prices: Record<InstitutionCategory, number>; months: number };
  featured: { price: number; days: number };
  urgent: { price: number; days: number };
  events: { event: number; conference: number };
  aiResume: { enabled: boolean; price: number; premiumPrice: number };
  aiTools: Record<AiFeature, { enabled: boolean; price: number; perDay: number }>;
  gstPercent: number;
}

export function feesOf(raw: Partial<PlanSettings> | null | undefined): Fees {
  const s = { ...DEFAULT_PLAN_SETTINGS, ...(raw || {}) } as PlanSettings;
  const ev = eventPrices(s);
  return {
    institution: { prices: categoryPricesOf(s), months: s.institutionDurationMonths || 12 },
    featured: { price: Math.round(s.featuredPriceInr ?? DEFAULT_PROMOTION.featuredPriceInr), days: s.featuredDays || DEFAULT_PROMOTION.featuredDays },
    urgent: { price: Math.round(s.urgentPriceInr ?? DEFAULT_PROMOTION.urgentPriceInr), days: s.urgentDays || DEFAULT_PROMOTION.urgentDays },
    events: { event: ev.eventPriceInr, conference: ev.conferencePriceInr },
    aiResume: { enabled: s.aiResumeEnabled !== false, price: aiResumePriceFor(s, false), premiumPrice: Math.round(s.aiResumePremiumPriceInr ?? AI_RESUME_DEFAULT_PREMIUM_PRICE_INR) },
    aiTools: Object.fromEntries(AI_FEATURE_KEYS.map(f => [f, aiToolSettings(s, f)])) as Fees['aiTools'],
    gstPercent: typeof s.gstPercent === 'number' ? s.gstPercent : 18,
  };
}

/** Field rules: [min, max]. A paid service must cost at least ₹1; an AI feature at ₹0 is free with a daily limit. */
export const FEE_LIMITS = { price: [1, 1_000_000], aiPrice: [0, 100_000], days: [1, 365], months: [1, 36], perDay: [1, 1000], gst: [0, 28] } as const;

const intIn = (v: unknown, [min, max]: readonly [number, number]) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Returns the first problem, or null when every fee is valid. */
export function validateFees(f: Fees): string | null {
  for (const c of INSTITUTION_CATEGORIES) if (!intIn(f.institution.prices[c.key], FEE_LIMITS.price)) return `Institution plan — ${c.label}: enter a whole number of rupees from 1 to 10,00,000.`;
  if (!intIn(f.institution.months, FEE_LIMITS.months)) return 'Institution plan length: 1 to 36 months.';
  for (const [k, label] of [['featured', 'Featured vacancy'], ['urgent', 'Urgent vacancy']] as const) {
    if (!intIn(f[k].price, FEE_LIMITS.price)) return `${label}: enter a price from ₹1.`;
    if (!intIn(f[k].days, FEE_LIMITS.days)) return `${label}: 1 to 365 days.`;
  }
  if (!intIn(f.events.event, FEE_LIMITS.price)) return 'FDP / workshop / seminar listing: enter a price from ₹1.';
  if (!intIn(f.events.conference, FEE_LIMITS.price)) return 'Conference listing: enter a price from ₹1.';
  if (!intIn(f.aiResume.price, FEE_LIMITS.price)) return 'AI resume builder: enter a price from ₹1.';
  if (!intIn(f.aiResume.premiumPrice, FEE_LIMITS.price)) return 'AI resume builder (Premium members): enter a price from ₹1.';
  if (f.aiResume.premiumPrice > f.aiResume.price) return 'AI resume builder: the Premium-member price cannot be higher than the normal price.';
  for (const k of AI_FEATURE_KEYS) {
    const t = f.aiTools[k];
    if (!t) return `${AI_FEATURES[k].name}: missing.`;
    if (AI_FEATURES[k].audience === 'candidate' && !intIn(t.price, FEE_LIMITS.aiPrice)) return `${AI_FEATURES[k].name}: price from ₹0 (free) to ₹1,00,000.`;
    if (!intIn(t.perDay, FEE_LIMITS.perDay)) return `${AI_FEATURES[k].name}: 1 to 1000 uses a day.`;
  }
  if (!intIn(f.gstPercent, FEE_LIMITS.gst)) return 'GST: 0 to 28 per cent.';
  return null;
}

/** Writes fees into plan settings (everything else in the settings is kept). */
export function applyFees(raw: Partial<PlanSettings>, f: Fees): Partial<PlanSettings> {
  return {
    ...raw,
    institutionCategoryPrices: { ...f.institution.prices },
    institutionDurationMonths: f.institution.months,
    featuredPriceInr: f.featured.price, featuredDays: f.featured.days,
    urgentPriceInr: f.urgent.price, urgentDays: f.urgent.days,
    eventPriceInr: f.events.event, conferencePriceInr: f.events.conference,
    aiResumeEnabled: f.aiResume.enabled, aiResumePriceInr: f.aiResume.price, aiResumePremiumPriceInr: f.aiResume.premiumPrice,
    aiTools: Object.fromEntries(AI_FEATURE_KEYS.map(k => [k, { ...((raw.aiTools || {})[k] || {}), enabled: f.aiTools[k].enabled, perDay: f.aiTools[k].perDay, ...(AI_FEATURES[k].audience === 'candidate' ? { priceInr: f.aiTools[k].price } : {}) }])),
    gstPercent: f.gstPercent,
  };
}

const rs = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const onOff = (b: boolean) => (b ? 'on' : 'off');

/** Human-readable list of what changed, e.g. "Featured vacancy price: ₹1,999 → ₹2,499". */
export function feeChanges(a: Fees, b: Fees): { label: string; from: string; to: string }[] {
  const out: { label: string; from: string; to: string }[] = [];
  const add = (label: string, x: unknown, y: unknown, fmt: (v: never) => string) => { if (x !== y) out.push({ label, from: fmt(x as never), to: fmt(y as never) }); };
  const days = (n: number) => `${n} days`;
  for (const c of INSTITUTION_CATEGORIES) add(`Institution plan — ${c.label}`, a.institution.prices[c.key], b.institution.prices[c.key], rs);
  add('Institution plan length', a.institution.months, b.institution.months, (n: number) => `${n} months`);
  add('Featured vacancy price', a.featured.price, b.featured.price, rs);
  add('Featured vacancy length', a.featured.days, b.featured.days, days);
  add('Urgent vacancy price', a.urgent.price, b.urgent.price, rs);
  add('Urgent vacancy length', a.urgent.days, b.urgent.days, days);
  add('FDP / workshop / seminar listing', a.events.event, b.events.event, rs);
  add('Conference listing', a.events.conference, b.events.conference, rs);
  add('AI resume builder', a.aiResume.enabled, b.aiResume.enabled, onOff);
  add('AI resume builder price', a.aiResume.price, b.aiResume.price, rs);
  add('AI resume builder — Premium members', a.aiResume.premiumPrice, b.aiResume.premiumPrice, rs);
  for (const k of AI_FEATURE_KEYS) {
    const n = AI_FEATURES[k].name;
    add(n, a.aiTools[k].enabled, b.aiTools[k].enabled, onOff);
    if (AI_FEATURES[k].audience === 'candidate') add(`${n} price`, a.aiTools[k].price, b.aiTools[k].price, (v: number) => (v ? rs(v) : 'free'));
    add(`${n} daily limit`, a.aiTools[k].perDay, b.aiTools[k].perDay, (v: number) => `${v} a day`);
  }
  add('GST rate', a.gstPercent, b.gstPercent, (v: number) => `${v}%`);
  return out;
}
