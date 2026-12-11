/*
 * AcadeXMatch ambassadors: people who promote the platform with a personal referral link.
 *
 * - A signed-in user with a verified e-mail applies (photo, designation, affiliation, city, bio, LinkedIn,
 *   and whether to be shown on the site). The administrator approves, rejects or pauses.
 * - An approved ambassador shares acadexmatch.com/r/<CODE>. Clicks are counted (once per visitor per day),
 *   the code is kept in a cookie for 30 days, and a new account created with it is recorded as their referral.
 * - Only referred accounts with a verified e-mail count towards stars; referring yourself never counts.
 * - Each star gives free premium services automatically (lib/ambassadors.ts), recorded as complimentary services.
 *
 * Stored as JSON ("ambassadors"); photos as blobs ("ambassador-photos/<file>").
 */
import { readJson, writeJson, putBlob, deleteBlob } from './persist';
import { withDb, accountOf } from './db';
import { STORAGE_KEYS } from '@/lib/storage';
import { cleanWebsite, sniffImage } from './customers';
import { STAR_REWARDS, STAR_THRESHOLDS, nextStar, rewardsText, starsFor, type RewardAudience } from '@/lib/ambassadors';
import type { UserAccount } from '@/types';

export type AmbassadorStatus = 'pending' | 'approved' | 'rejected' | 'paused';

export interface Referral { userId: string; at: string }
export interface RewardRecord { star: number; at: string; text: string; ok: boolean; error?: string }

export interface Ambassador {
  id: string;
  userId: string;
  code: string;
  status: AmbassadorStatus;
  name: string;
  designation: string;
  affiliation: string;
  city: string;
  bio: string;
  linkedin?: string;
  photoFile?: string;
  mimeType?: string;
  /** The ambassador agreed to be shown on the home and About pages. */
  showOnSite: boolean;
  appliedAt: string;
  decidedAt?: string;
  adminNote?: string;
  clicks: number;
  referrals: Referral[];
  rewards: RewardRecord[];
}

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const photoBlobId = (file: string) => `ambassador-photos/${file.replace(/[^A-Za-z0-9._-]/g, '')}`;
export { sniffImage };
const KEY = 'ambassadors';
const MAX_REFERRALS = 5000;

let chain: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}
async function read(): Promise<Ambassador[]> { const l = await readJson<Ambassador[]>(KEY); return Array.isArray(l) ? l : []; }
async function write(l: Ambassador[]): Promise<void> { await writeJson(KEY, l); }
export const listAmbassadors = () => locked(read);
function mutate<T>(fn: (l: Ambassador[]) => T | Promise<T>): Promise<T> {
  return locked(async () => { const l = await read(); const r = await fn(l); await write(l); return r; });
}

const t = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const normCode = (v: unknown) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);

function makeCode(name: string, taken: Set<string>): string {
  const base = (name.replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, '').split(/\s+/)[0] || 'AMB').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'AMB';
  for (;;) {
    const code = `${base}${Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`;
    if (!taken.has(code)) return code;
  }
}

// ------------------------------------------------------------------ counts

export interface AmbassadorStats { clicks: number; signups: number; verified: number; stars: number; next: ReturnType<typeof nextStar> }

/** Verified = the referred account has confirmed its e-mail and still exists. */
export async function statsFor(list: Ambassador[]): Promise<Record<string, AmbassadorStats>> {
  const verifiedIds = await withDb(null, db => new Set(((db[STORAGE_KEYS.USERS] as UserAccount[]) || []).filter(u => u.emailVerified).map(u => u.id)));
  const existing = await withDb(null, db => new Set(((db[STORAGE_KEYS.USERS] as UserAccount[]) || []).map(u => u.id)));
  const out: Record<string, AmbassadorStats> = {};
  for (const a of list) {
    const refs = a.referrals.filter(r => existing.has(r.userId) && r.userId !== a.userId);
    const verified = refs.filter(r => verifiedIds.has(r.userId)).length;
    out[a.id] = { clicks: a.clicks, signups: refs.length, verified, stars: starsFor(verified), next: nextStar(verified) };
  }
  return out;
}

// ------------------------------------------------------------------ applying

export interface ApplyInput { designation?: unknown; affiliation?: unknown; city?: unknown; bio?: unknown; linkedin?: unknown; showOnSite?: unknown; name?: unknown }

export async function applyAsAmbassador(userId: string, raw: ApplyInput, photo?: { bytes: Buffer; mimeType: string } | null, removePhoto = false): Promise<{ ok: true; ambassador: Ambassador } | { ok: false; error: string }> {
  const me = await withDb(userId, db => accountOf(db, userId) as UserAccount | null);
  if (!me) return { ok: false, error: 'Please sign in.' };
  if (me.role === 'super_admin') return { ok: false, error: 'Administrators cannot be ambassadors.' };
  if (!me.emailVerified) return { ok: false, error: 'Please confirm your e-mail address first (see the link we sent you).' };
  const name = t(raw.name, 120) || me.name;
  const designation = t(raw.designation, 140);
  const affiliation = t(raw.affiliation, 160);
  if (designation.length < 2) return { ok: false, error: 'Enter your designation (for example, Assistant Professor or Research Scholar).' };
  if (affiliation.length < 2) return { ok: false, error: 'Enter your institution or organisation.' };
  const linkRaw = t(raw.linkedin, 300);
  const linkedin = linkRaw ? cleanWebsite(linkRaw) : undefined;
  if (linkRaw && !linkedin) return { ok: false, error: 'The profile link must be a web address (https://…).' };
  const fields = { name, designation, affiliation, city: t(raw.city, 80), bio: t(raw.bio, 400), linkedin, showOnSite: raw.showOnSite === true || raw.showOnSite === 'true' || raw.showOnSite === 'on' };
  return mutate(async l => {
    let a = l.find(x => x.userId === userId);
    if (a?.status === 'rejected' && a.decidedAt && Date.now() - Date.parse(a.decidedAt) < 7 * 86400_000) return { ok: false as const, error: 'Your application was not accepted. You can apply again a week after the decision.' };
    if (!a) {
      a = { id: `amb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, userId, code: makeCode(name, new Set(l.map(x => x.code))), status: 'pending', ...fields, appliedAt: new Date().toISOString(), clicks: 0, referrals: [], rewards: [] };
      l.push(a);
    } else {
      Object.assign(a, fields);
      if (a.status === 'rejected') { a.status = 'pending'; a.appliedAt = new Date().toISOString(); a.decidedAt = undefined; }
    }
    if ((photo || removePhoto) && a.photoFile) { await deleteBlob(photoBlobId(a.photoFile)).catch(() => undefined); a.photoFile = undefined; a.mimeType = undefined; }
    if (photo) {
      a.photoFile = `${a.id}-${Date.now().toString(36)}.${EXT[photo.mimeType]}`;
      a.mimeType = photo.mimeType;
      await putBlob(photoBlobId(a.photoFile), photo.mimeType, photo.bytes);
    }
    return { ok: true as const, ambassador: a };
  });
}

// ------------------------------------------------------------------ admin

export function adminUpdateAmbassador(id: string, patch: { status?: unknown; showOnSite?: unknown; adminNote?: unknown }): Promise<{ ok: boolean; error?: string; ambassador?: Ambassador }> {
  return mutate(l => {
    const a = l.find(x => x.id === id);
    if (!a) return { ok: false, error: 'Ambassador not found.' };
    if (patch.status !== undefined) {
      if (!['pending', 'approved', 'rejected', 'paused'].includes(String(patch.status))) return { ok: false, error: 'Unknown status.' };
      a.status = patch.status as AmbassadorStatus;
      a.decidedAt = new Date().toISOString();
    }
    if (typeof patch.showOnSite === 'boolean') a.showOnSite = patch.showOnSite;
    if (patch.adminNote !== undefined) a.adminNote = t(patch.adminNote, 400) || undefined;
    return { ok: true, ambassador: a };
  });
}

export function deleteAmbassador(id: string): Promise<boolean> {
  return mutate(async l => {
    const i = l.findIndex(x => x.id === id);
    if (i === -1) return false;
    if (l[i].photoFile) await deleteBlob(photoBlobId(l[i].photoFile!)).catch(() => undefined);
    l.splice(i, 1);
    return true;
  });
}

// ------------------------------------------------------------------ referrals

/** An approved (not paused) ambassador with this code. */
export async function activeByCode(code: string): Promise<Ambassador | null> {
  const c = normCode(code);
  if (!c) return null;
  return (await listAmbassadors()).find(a => a.code === c && a.status === 'approved') || null;
}

const seenClicks = new Map<string, number>();
/** Counts a click on a referral link (once per visitor and code per day). */
export async function recordClick(code: string, visitor: string): Promise<Ambassador | null> {
  const a = await activeByCode(code);
  if (!a) return null;
  const day = new Date().toISOString().slice(0, 10);
  const k = `${a.code}|${visitor}|${day}`;
  if (seenClicks.has(k)) return a;
  if (seenClicks.size > 50_000) seenClicks.clear();
  seenClicks.set(k, Date.now());
  await mutate(l => { const x = l.find(y => y.id === a.id); if (x) x.clicks++; });
  return a;
}

/** Called once when an account is created: records it for the ambassador whose code it came with. */
export async function recordReferral(code: string | null | undefined, newUserId: string): Promise<boolean> {
  if (!code || !newUserId) return false;
  const a = await activeByCode(code);
  if (!a || a.userId === newUserId) return false;
  return mutate(l => {
    if (l.some(x => x.referrals.some(r => r.userId === newUserId))) return false;
    const x = l.find(y => y.id === a.id);
    if (!x) return false;
    x.referrals.push({ userId: newUserId, at: new Date().toISOString() });
    if (x.referrals.length > MAX_REFERRALS) x.referrals = x.referrals.slice(-MAX_REFERRALS);
    return true;
  });
}

export const REF_COOKIE = 'acx_ref';

// ------------------------------------------------------------------ rewards

/**
 * Gives each approved ambassador the rewards for every star reached and not yet rewarded. Runs on the
 * 10-minute scheduler and on demand from the admin panel. Each star is rewarded once.
 */
export async function processAmbassadorRewards(): Promise<{ granted: number; failed: number }> {
  const { grantService } = await import('./payments');
  const { notify } = await import('./notifications');
  const list = await listAmbassadors();
  const stats = await statsFor(list);
  let granted = 0, failed = 0;
  for (const a of list) {
    if (a.status !== 'approved') continue;
    const stars = stats[a.id]?.stars || 0;
    for (let star = 1; star <= stars; star++) {
      if (a.rewards.some(r => r.star === star && r.ok)) continue;
      const user = await withDb(null, db => accountOf(db, a.userId) as UserAccount | null);
      if (!user) continue;
      const audience: RewardAudience = user.role === 'candidate' ? 'candidate' : 'institution';
      const grants = STAR_REWARDS[audience][star - 1] || [];
      const text = rewardsText(grants);
      let error = '';
      if (audience === 'institution' && !user.instituteId) error = 'No institution is linked to this account.';
      for (const g of error ? [] : grants) {
        const r = await grantService('system', {
          product: g.product, email: user.email, aiFeature: g.aiFeature, uses: g.uses, instituteId: user.instituteId || undefined, months: g.months,
          reason: `Ambassador reward: ★${star} (${STAR_THRESHOLDS[star - 1]} verified referrals)`,
        }, { system: true });
        if (!r.ok) { error = r.error; break; }
      }
      const rec: RewardRecord = { star, at: new Date().toISOString(), text, ok: !error, ...(error ? { error } : {}) };
      await mutate(l => { const x = l.find(y => y.id === a.id); if (x) { x.rewards = x.rewards.filter(r => r.star !== star); x.rewards.push(rec); } });
      if (error) { failed++; continue; }
      granted++;
      notify({
        key: `ambassador-star-${a.id}-${star}`, category: 'announcements', kind: 'ambassador_star', user,
        subject: `You reached ★${star} as an AcadeXMatch ambassador`, heading: `Congratulations — ★${star}!`,
        paragraphs: [`${STAR_THRESHOLDS[star - 1]} people have joined AcadeXMatch with your referral link and confirmed their e-mail. Thank you for spreading the word.`, `Your reward is ready in your account: ${text}.`],
        button: { label: 'See your ambassador page', url: 'https://www.acadexmatch.com/ambassador' },
      }).catch(() => undefined);
    }
  }
  return { granted, failed };
}

// ------------------------------------------------------------------ views

const photoUrl = (a: Ambassador) => (a.photoFile ? `/api/ambassadors/photo/${a.id}?v=${encodeURIComponent(a.photoFile)}` : null);

/** What visitors see on the home and About pages: approved ambassadors who agreed to be shown. */
export async function publicAmbassadors() {
  const list = (await listAmbassadors()).filter(a => a.status === 'approved' && a.showOnSite);
  const stats = await statsFor(list);
  return list
    .map(a => ({ id: a.id, name: a.name, designation: a.designation, affiliation: a.affiliation, city: a.city, bio: a.bio, linkedin: a.linkedin || null, photoUrl: photoUrl(a), stars: stats[a.id].stars, referrals: stats[a.id].verified, since: (a.decidedAt || a.appliedAt).slice(0, 10) }))
    .sort((x, y) => y.stars - x.stars || y.referrals - x.referrals || x.since.localeCompare(y.since));
}
export type PublicAmbassador = Awaited<ReturnType<typeof publicAmbassadors>>[number];

/** The signed-in user's own record, counts and link. */
export async function myAmbassador(userId: string) {
  const a = (await listAmbassadors()).find(x => x.userId === userId) || null;
  if (!a) return null;
  const s = (await statsFor([a]))[a.id];
  const { referrals: _r, ...rest } = a;
  void _r;
  return { ...rest, photoUrl: photoUrl(a), stats: s, link: `https://www.acadexmatch.com/r/${a.code}` };
}

/** Administrator view: everyone, with counts. */
export async function adminAmbassadors() {
  const list = await listAmbassadors();
  const stats = await statsFor(list);
  const emails = await withDb(null, db => Object.fromEntries(((db[STORAGE_KEYS.USERS] as UserAccount[]) || []).map(u => [u.id, { email: u.email, role: u.role }])));
  return list
    .map(a => { const { referrals: _r, ...rest } = a; void _r; return { ...rest, photoUrl: photoUrl(a), stats: stats[a.id], email: emails[a.userId]?.email || '', role: emails[a.userId]?.role || '' }; })
    .sort((x, y) => (x.status === 'pending' ? -1 : 0) - (y.status === 'pending' ? -1 : 0) || y.stats.verified - x.stats.verified);
}
