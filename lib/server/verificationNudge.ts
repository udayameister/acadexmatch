/*
 * Admin → Users: ask candidates who do not have the green verified tick yet to complete their profile,
 * upload their documents and request verification. Each candidate gets a personal message (their own
 * missing items) in their AcadeXMatch inbox and, if they allow announcement e-mails, by e-mail too.
 *
 * Nobody is messaged twice within NUDGE_GAP_DAYS, candidates whose request is already waiting for review are
 * never included, and every send is logged (who sent it, to how many) for the administrator.
 */
import { withDb, accountOf, DOCUMENTS_KEY, type StoredDocument } from './db';
import { readJson, writeJson } from './persist';
import { STORAGE_KEYS, StorageService } from '@/lib/storage';
import { verificationReadiness } from '@/lib/verification';
import { adminStartMany } from './messages';
import { notify, prefsOf } from './notifications';
import { appUrl } from './mailer';
import type { CandidateProfile, UserAccount } from '@/types';

export type NudgeSegment = 'all' | 'incomplete' | 'ready' | 'rejected';
export const NUDGE_GAP_DAYS = 7;
const STORE = 'verification-nudges';

export const DEFAULT_NUDGE = {
  subject: 'Get your green verified tick on AcadeXMatch',
  intro: [
    'Dear {name},',
    'Institutions on AcadeXMatch see a green verified tick next to candidates whose profile and documents our team has checked. Verified profiles stand out in applicant lists and in talent search — including when you apply for featured and urgent vacancies — and institutions can trust your details at a glance.',
    'To get the tick: complete your profile, upload your documents (photo, degree certificates, and Ph.D. / NET / SET and experience proofs where they apply), then press “Request verification” on your profile page. It is free.',
  ].join('\n\n'),
};

interface NudgeLog { at: string; by: string; segment: NudgeSegment; subject: string; messaged: number; emailed: number; skippedRecent: number }
interface Store { last: Record<string, string>; log: NudgeLog[] }

export interface NudgeTarget {
  userId: string; name: string; email: string; emailConfirmed: boolean;
  status: 'incomplete' | 'ready' | 'rejected';
  missing: string[]; rejectNote?: string; lastNudgedAt?: string;
}

async function readStore(): Promise<Store> {
  const s = await readJson<Partial<Store>>(STORE).catch(() => null);
  return { last: s?.last || {}, log: Array.isArray(s?.log) ? s!.log : [] };
}

/** Candidates without the tick and without a request under review, with their missing checklist items. */
export async function nudgeTargets(): Promise<NudgeTarget[]> {
  const store = await readStore();
  return withDb(null, db => {
    const profiles = (db[STORAGE_KEYS.CANDIDATE_PROFILES] as Record<string, CandidateProfile>) || {};
    const docs = (db[DOCUMENTS_KEY] as StoredDocument[]) || [];
    const cats = new Map<string, Set<string>>();
    for (const d of docs) { if (!cats.has(d.userId)) cats.set(d.userId, new Set()); cats.get(d.userId)!.add(d.category); }
    const out: NudgeTarget[] = [];
    for (const u of (db[STORAGE_KEYS.USERS] as UserAccount[]) || []) {
      if (u.role !== 'candidate') continue;
      const p = profiles[u.id];
      if (p?.documentsVerified) continue;
      if (p?.verificationRequest?.status === 'pending') continue;
      const r = verificationReadiness(p, [...(cats.get(u.id) || [])], u.emailVerified !== false);
      const rejected = p?.verificationRequest?.status === 'rejected';
      out.push({
        userId: u.id, name: u.name || u.email, email: u.email, emailConfirmed: u.emailVerified !== false,
        status: rejected ? 'rejected' : r.ready ? 'ready' : 'incomplete',
        missing: r.missing, rejectNote: rejected ? p?.verificationRequest?.note : undefined, lastNudgedAt: store.last[u.id],
      });
    }
    return out;
  });
}

const inSegment = (t: NudgeTarget, s: NudgeSegment) => s === 'all' || t.status === s;
const recent = (iso: string | undefined, now: number) => !!iso && now - Date.parse(iso) < NUDGE_GAP_DAYS * 86400_000;

export async function nudgeSummary() {
  const targets = await nudgeTargets();
  const now = Date.now();
  const store = await readStore();
  const count = (s: NudgeSegment) => ({ total: targets.filter(t => inSegment(t, s)).length, sendable: targets.filter(t => inSegment(t, s) && !recent(t.lastNudgedAt, now)).length });
  return {
    segments: { all: count('all'), incomplete: count('incomplete'), ready: count('ready'), rejected: count('rejected') },
    gapDays: NUDGE_GAP_DAYS, defaults: DEFAULT_NUDGE, log: store.log.slice(0, 20),
    sample: targets.find(t => t.status === 'incomplete') || targets[0] || null,
  };
}

/** The personal message one candidate receives (inbox text and e-mail paragraphs). */
export function composeNudge(t: NudgeTarget, intro: string): { body: string; paragraphs: string[] } {
  const url = `${appUrl()}/candidate/profile#verification`;
  const first = (t.name || '').replace(/^(dr|prof|mr|ms|mrs|shri|smt)\.?\s+/i, '').split(/\s+/)[0] || 'there';
  const introText = intro.replace(/\{name\}/g, first).trim();
  const tail: string[] = [];
  if (t.status === 'rejected') tail.push(`Your last request was not approved${t.rejectNote ? ` — our team noted: “${t.rejectNote}”` : ''}. Please update your profile or documents and ask again.`);
  if (t.missing.length) tail.push(`Still to do on your profile:\n${t.missing.map(m => `• ${m}`).join('\n')}`);
  else tail.push('Your checklist is complete — just open your profile and press “Request verification”.');
  tail.push(`Open your profile: ${url}`);
  const body = [introText, ...tail, 'AcadeXMatch team'].join('\n\n');
  return { body, paragraphs: [...introText.split(/\n{2,}/), ...tail.slice(0, -1).flatMap(x => x.split('\n'))] };
}

/** Sends the message to every candidate in the segment who was not messaged in the last NUDGE_GAP_DAYS. */
export async function sendNudge(adminId: string, input: { segment?: unknown; subject?: unknown; intro?: unknown; email?: unknown; expected?: unknown; wait?: boolean }): Promise<{ ok: true; messaged: number; emailed: number; skippedRecent: number } | { ok: false; error: string }> {
  const segment: NudgeSegment = (['all', 'incomplete', 'ready', 'rejected'] as const).includes(input.segment as NudgeSegment) ? input.segment as NudgeSegment : 'all';
  const subject = String(input.subject ?? DEFAULT_NUDGE.subject).trim().slice(0, 140);
  const intro = String(input.intro ?? DEFAULT_NUDGE.intro).trim().slice(0, 3000);
  if (subject.length < 5) return { ok: false, error: 'Please write a subject.' };
  if (intro.length < 20) return { ok: false, error: 'Please write the message.' };
  const admin = await withDb(adminId, db => accountOf(db, adminId));
  if (admin?.role !== 'super_admin') return { ok: false, error: 'Only the platform administrator can do this.' };

  const now = Date.now();
  const all = (await nudgeTargets()).filter(t => inSegment(t, segment));
  const targets = all.filter(t => !recent(t.lastNudgedAt, now));
  // The admin confirmed a number on screen; refuse if the audience grew a lot since (stale page).
  const expected = Number(input.expected);
  if (Number.isFinite(expected) && targets.length > expected + 10) return { ok: false, error: `The list has changed (now ${targets.length}). Reload and check before sending.` };
  if (!targets.length) return { ok: false, error: `Nobody to message: everyone in this group was messaged in the last ${NUDGE_GAP_DAYS} days.` };

  const composed = targets.map(t => ({ t, ...composeNudge(t, intro) }));
  const messaged = await adminStartMany(composed.map(c => ({ to: { id: c.t.userId, name: c.t.name, email: c.t.email, role: 'candidate' }, subject, body: c.body })));

  // E-mails go through the notification queue (preferences, unsubscribe, retries). Queuing hundreds of them can
  // take a while, so it continues in the background; `emailed` counts the candidates who will get one.
  let emailed = 0;
  if (input.email !== false) {
    const campaign = new Date(now).toISOString().slice(0, 16);
    const accounts = await withDb(null, db => new Map(((db[STORAGE_KEYS.USERS] as UserAccount[]) || []).map(u => [u.id, u])));
    const jobs = composed.map(c => ({ c, acc: accounts.get(c.t.userId) })).filter(x => x.acc && x.acc.emailVerified !== false && prefsOf(x.acc).announcements);
    emailed = jobs.length;
    const queueAll = async () => {
      for (const { c, acc } of jobs) {
        await notify({
          key: `verify-nudge:${c.t.userId}:${campaign}`, category: 'announcements', kind: 'verification_nudge', user: acc!,
          subject, heading: 'Get your green verified tick', paragraphs: c.paragraphs,
          button: { label: 'Complete my profile', url: `${appUrl()}/candidate/profile#verification` },
        }).catch(e => console.error('[AcadeXMatch] Verification reminder e-mail failed', (e as Error).message));
      }
    };
    const run = queueAll();
    if (input.wait) await run; else void run;
  }

  const store = await readStore();
  const at = new Date(now).toISOString();
  for (const c of composed) store.last[c.t.userId] = at;
  const entry: NudgeLog = { at, by: admin.email, segment, subject, messaged, emailed, skippedRecent: all.length - targets.length };
  store.log = [entry, ...store.log].slice(0, 100);
  await writeJson(STORE, store);
  await withDb(adminId, () => { StorageService.addAuditLog(`Verification reminder sent to ${messaged} candidate${messaged === 1 ? '' : 's'} (${segment}); ${emailed} e-mailed`, 'verification-nudge', 'AUTHENTICATION'); }, { write: true });
  return { ok: true, messaged, emailed, skippedRecent: entry.skippedRecent };
}
