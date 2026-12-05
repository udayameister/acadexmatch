/*
 * Feedback about the portal and its services, sent from the home page by anyone (signed in or not).
 * Read only by administrators (Admin → Feedback). Stored in the JSON store "portal-feedback", newest first.
 */
import { readJson, writeJson } from './persist';
import { withDb, accountOf } from './db';
import type { UserAccount } from '@/types';
import { FEEDBACK_AREAS, type FeedbackArea } from '@/lib/feedback';

export { FEEDBACK_AREAS, type FeedbackArea };
export type FeedbackStatus = 'new' | 'read' | 'done';
export type Recommend = 'yes' | 'maybe' | 'no';

export interface Feedback {
  id: string;
  createdAt: string;
  rating: number;                 // 1–5
  area: FeedbackArea;
  recommend?: Recommend;
  comment: string;
  name?: string;
  email?: string;
  role: string;                   // candidate | institute_admin | recruiter | visitor …
  userId?: string;
  contactOk: boolean;             // may the team reply?
  status: FeedbackStatus;
  adminNote?: string;
  updatedAt?: string;
}

const KEY = 'portal-feedback';
const MAX_KEPT = 5000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

let chain: Promise<unknown> = Promise.resolve();
/** Serialises read-modify-write on the store inside this process. */
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}
const all = async () => (await readJson<Feedback[]>(KEY)) || [];
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);

export type FeedbackInput = { rating?: unknown; area?: unknown; recommend?: unknown; comment?: unknown; name?: unknown; email?: unknown; contactOk?: unknown; website?: unknown };

/** Validates and stores one response. `website` is a hidden field: if a bot fills it, we pretend to accept and keep nothing. */
export async function submitFeedback(input: FeedbackInput, userId: string | null): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (clean(input.website, 200)) return { ok: true, id: 'ignored' };
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: 'Please choose a rating from 1 to 5 stars.' };
  const area = String(input.area || 'overall') as FeedbackArea;
  if (!(area in FEEDBACK_AREAS)) return { ok: false, error: 'Please choose what your feedback is about.' };
  const recommend = ['yes', 'maybe', 'no'].includes(String(input.recommend)) ? String(input.recommend) as Recommend : undefined;
  const comment = clean(input.comment, 2000);
  if (rating <= 3 && comment.length < 5) return { ok: false, error: 'Please tell us briefly what we should improve.' };

  const me = userId ? await withDb(userId, db => accountOf(db, userId) as UserAccount | undefined) : undefined;
  const name = me?.name || clean(input.name, 80) || undefined;
  const email = (me?.email || clean(input.email, 120)).toLowerCase() || undefined;
  if (email && !EMAIL.test(email)) return { ok: false, error: 'Please check the e-mail address (or leave it empty).' };
  const contactOk = !!email && input.contactOk !== false;

  const fb: Feedback = {
    id: `fb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    rating, area, recommend, comment, name, email,
    role: me?.role || 'visitor', userId: me?.id, contactOk, status: 'new',
  };
  await locked(async () => writeJson(KEY, [fb, ...(await all())].slice(0, MAX_KEPT)));
  return { ok: true, id: fb.id };
}

/** Administrator: every response plus the summary figures. */
export async function feedbackOverview() {
  const list = await all();
  const n = list.length;
  const avg = n ? Math.round((list.reduce((s, f) => s + f.rating, 0) / n) * 10) / 10 : 0;
  const stars = [1, 2, 3, 4, 5].map(s => list.filter(f => f.rating === s).length);
  const byArea = (Object.keys(FEEDBACK_AREAS) as FeedbackArea[]).map(a => {
    const xs = list.filter(f => f.area === a);
    return { area: a, label: FEEDBACK_AREAS[a], count: xs.length, avg: xs.length ? Math.round((xs.reduce((s, f) => s + f.rating, 0) / xs.length) * 10) / 10 : 0 };
  }).filter(x => x.count);
  const rec = list.filter(f => f.recommend);
  const recommend = rec.length ? { yes: rec.filter(f => f.recommend === 'yes').length, maybe: rec.filter(f => f.recommend === 'maybe').length, no: rec.filter(f => f.recommend === 'no').length } : null;
  return { total: n, unread: list.filter(f => f.status === 'new').length, avg, stars, byArea, recommend, items: list, areas: FEEDBACK_AREAS };
}

/** Administrator: mark as read / done / new, and keep a private note. */
export async function updateFeedback(id: string, patch: { status?: unknown; adminNote?: unknown }): Promise<{ ok: boolean; error?: string }> {
  return locked(async () => {
    const list = await all();
    const f = list.find(x => x.id === id);
    if (!f) return { ok: false, error: 'Feedback not found.' };
    if (patch.status !== undefined) {
      if (!['new', 'read', 'done'].includes(String(patch.status))) return { ok: false, error: 'Unknown status.' };
      f.status = patch.status as FeedbackStatus;
    }
    if (patch.adminNote !== undefined) f.adminNote = clean(patch.adminNote, 1000) || undefined;
    f.updatedAt = new Date().toISOString();
    await writeJson(KEY, list);
    return { ok: true };
  });
}

/** Administrator: CSV of all responses. */
export function feedbackCsv(items: Feedback[]): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Date', 'Rating', 'About', 'Would recommend', 'Comment', 'Name', 'E-mail', 'May reply', 'Role', 'Status', 'Note'];
  return [head.join(','), ...items.map(f => [f.createdAt.slice(0, 10), f.rating, FEEDBACK_AREAS[f.area] || f.area, f.recommend || '', f.comment, f.name || '', f.email || '', f.contactOk ? 'yes' : 'no', f.role, f.status, f.adminNote || ''].map(q).join(','))].join('\r\n');
}
