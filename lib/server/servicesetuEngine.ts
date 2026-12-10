import { readJson, writeJson } from './persist';
import { withDb } from './db';
import { STORAGE_KEYS } from '@/lib/storage';
import { SERVICESETU_API, SS_FACULTY_POSITIONS, parseServiceSetuJob, type SsRawJob } from '@/lib/servicesetu';
import { findDuplicate, type DupCandidate } from '@/lib/jobDuplicates';
import { getFtStore } from './facultytickEngine';
import { getFpStore } from './facultyplusEngine';
import type { Job } from '@/types';

/*
 * ServiceSetu import engine (same design as the FacultyPlus engine), run on the owner's instruction.
 *
 * Reads the newest faculty listings from ServiceSetu's public job list, keeps only the facts of each vacancy
 * (lib/servicesetu.ts) and queues it for the platform administrator. Nothing is published until the administrator
 * approves it. Possible duplicates (already on the job board, waiting in the FacultyTick or FacultyPlus queue, or
 * twice here) are flagged. Politeness: one request at a time, a pause between requests, an honest user agent,
 * once a day, only recent listings.
 */

export type SsStatus = 'pending' | 'approved' | 'rejected';

export interface SsSettings {
  dailyEnabled: boolean;
  /** 24-hour IST time, e.g. "08:45". */
  dailyTime: string;
  lastDailyRunDate?: string;
  /** How many days back to look (listings older than this are not read). */
  lookbackDays: number;
  maxJobs: number;
}

export interface SsQueueItem {
  id: string;
  ssId: string;
  /** ServiceSetu listing address: shown to the administrator only, never published. */
  link: string;
  postDate: string;
  foundAt: string;
  status: SsStatus;
  decidedAt?: string;
  reason?: string;
  issues: string[];
  job: Job;
}

export interface SsRun {
  id: string;
  trigger: 'schedule' | 'manual';
  startedAt: string;
  finishedAt?: string;
  requests: number;
  read: number;
  added: number;
  skippedSeen: number;
  skippedExpired: number;
  skippedNotVacancy: number;
  error?: string;
}

export interface SsStore {
  settings: SsSettings;
  queue: SsQueueItem[];
  runs: SsRun[];
  seen: string[];
  running?: boolean;
}

const STORE = 'servicesetu';
const USER_AGENT = 'AcadeXMatchBot/1.0 (+https://acadexmatch.com/about; info@acadexmatch.com)';
const PAUSE_MS = 2000;
const PAGE_SIZE = 24;
const MAX_SEEN = 20000;
const MAX_DECIDED = 1500;
const MAX_RUNS = 60;

const DEFAULT_STORE: SsStore = {
  settings: { dailyEnabled: true, dailyTime: '08:45', lookbackDays: 3, maxJobs: 120 },
  queue: [],
  runs: [],
  seen: [],
};

let chain: Promise<unknown> = Promise.resolve();
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

export const nowIst = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
export const todayIst = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const hhmmIst = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
const newId = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

async function read(): Promise<SsStore> {
  const s = await readJson<Partial<SsStore>>(STORE);
  const d: SsStore = JSON.parse(JSON.stringify(DEFAULT_STORE));
  if (!s) return d;
  return { settings: { ...d.settings, ...(s.settings || {}) }, queue: s.queue || [], runs: s.runs || [], seen: s.seen || [], running: s.running };
}

async function write(s: SsStore): Promise<void> {
  const pending = s.queue.filter(q => q.status === 'pending');
  const decided = s.queue.filter(q => q.status !== 'pending').slice(0, MAX_DECIDED);
  s.queue = [...pending, ...decided];
  s.runs = s.runs.slice(0, MAX_RUNS);
  s.seen = s.seen.slice(-MAX_SEEN);
  await writeJson(STORE, s);
}

export const getSsStore = (): Promise<SsStore> => locked(read);
export function updateSsStore(fn: (s: SsStore) => void | Promise<void>): Promise<SsStore> {
  return locked(async () => { const s = await read(); await fn(s); await write(s); return s; });
}

// ------------------------------------------------------------------ fetching

/** SERVICESETU_API_ORIGIN is only for automated tests (a local stand-in server). */
const apiOrigin = () => process.env.SERVICESETU_API_ORIGIN?.replace(/\/$/, '') || SERVICESETU_API;
const testing = () => !!process.env.SERVICESETU_API_ORIGIN;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let lastRequestAt = 0;

async function ssGet(page: number, run: SsRun): Promise<{ jobs: SsRawJob[]; totalPages: number }> {
  const q = `${SS_FACULTY_POSITIONS.map(p => `position=${encodeURIComponent(p)}`).join('&')}&page=${page}&limit=${PAGE_SIZE}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const wait = lastRequestAt + (testing() ? 10 : PAUSE_MS) - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    run.requests++;
    let res: Response;
    try {
      res = await fetch(`${apiOrigin()}/api/jobs?${q}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', Origin: 'https://www.servicesetu.org', Referer: 'https://www.servicesetu.org/jobs/faculty' },
        signal: AbortSignal.timeout(25_000), cache: 'no-store',
      });
    } catch (e) {
      if (attempt === 0) { await sleep(testing() ? 10 : 5000); continue; }
      throw new Error(`ServiceSetu did not respond (${(e as Error).name === 'TimeoutError' ? 'timed out' : (e as Error).message}).`);
    }
    if ((res.status === 429 || res.status >= 500) && attempt === 0) { await sleep(testing() ? 10 : Math.min(60, Number(res.headers.get('retry-after')) || 15) * 1000); continue; }
    if (res.status === 401 || res.status === 403) throw new Error(`ServiceSetu refused the request (${res.status}). It may be blocking automated reading; try again later or add vacancies by hand.`);
    if (!res.ok) throw new Error(`ServiceSetu answered ${res.status} ${res.statusText}.`);
    if (!/json/i.test(res.headers.get('content-type') || '')) throw new Error('ServiceSetu sent a web page instead of data. Try again later.');
    const body = await res.json() as { data?: { jobs?: SsRawJob[]; totalPages?: number } };
    return { jobs: Array.isArray(body?.data?.jobs) ? body.data!.jobs! : [], totalPages: Number(body?.data?.totalPages) || 1 };
  }
  throw new Error('ServiceSetu did not respond.');
}

const isRaw = (x: unknown): x is SsRawJob => !!x && typeof (x as SsRawJob).id === 'string' && typeof (x as SsRawJob).content === 'string';
const listingUrl = (j: SsRawJob) => `https://www.servicesetu.org/jobs/faculty${j.slug ? `?job=${encodeURIComponent(j.slug)}` : ''}`;

function enqueue(s: SsStore, jobs: SsRawJob[], run: SsRun): void {
  const seen = new Set(s.seen);
  const today = todayIst();
  for (const j of jobs) {
    if (!isRaw(j)) continue;
    run.read++;
    if (seen.has(j.id)) { run.skippedSeen++; continue; }
    seen.add(j.id);
    s.seen.push(j.id);
    if (j.isArchived || (j.approvalStatus && j.approvalStatus !== 'approved')) { run.skippedNotVacancy++; continue; }
    const p = parseServiceSetuJob(j, { today });
    if (!p.isVacancy) { run.skippedNotVacancy++; continue; }
    if (p.expired) { run.skippedExpired++; continue; }
    s.queue.unshift({ id: newId('ss'), ssId: j.id, link: listingUrl(j), postDate: (j.createdAt || '').slice(0, 10), foundAt: nowIst(), status: 'pending', issues: p.issues, job: p.job });
    run.added++;
  }
}

let active: Promise<SsRun> | null = null;
export const ssRunning = () => active !== null;

/** Reads the newest ServiceSetu faculty listings and queues them for approval. */
export function runServiceSetu(trigger: 'schedule' | 'manual'): Promise<SsRun> {
  if (active) return active;
  active = (async () => {
    const run: SsRun = { id: newId('run'), trigger, startedAt: nowIst(), requests: 0, read: 0, added: 0, skippedSeen: 0, skippedExpired: 0, skippedNotVacancy: 0 };
    const s0 = await updateSsStore(s => { s.running = true; if (trigger === 'schedule') s.settings.lastDailyRunDate = todayIst(); });
    try {
      const { settings } = s0;
      const floor = new Date(Date.now() - Math.max(1, settings.lookbackDays) * 86400_000).toISOString();
      const maxPages = Math.max(1, Math.ceil(Math.min(500, settings.maxJobs) / PAGE_SIZE) + 1);
      const jobs: SsRawJob[] = [];
      for (let page = 1; page <= maxPages; page++) {
        const { jobs: list, totalPages } = await ssGet(page, run);
        // Featured listings come first regardless of date; the rest are newest first.
        const recent = list.filter(j => (j.createdAt || '') >= floor);
        jobs.push(...recent);
        const plain = list.filter(j => !(j as { featured?: boolean }).featured);
        const reachedOld = plain.length > 0 && plain.every(j => (j.createdAt || '') < floor);
        if (!list.length || page >= totalPages || reachedOld || jobs.length >= settings.maxJobs) break;
      }
      await updateSsStore(s => { enqueue(s, jobs.slice(0, settings.maxJobs), run); });
    } catch (e) {
      run.error = (e as Error).message;
    } finally {
      run.finishedAt = nowIst();
      await updateSsStore(s => { s.running = false; s.runs.unshift(run); });
      active = null;
    }
    return run;
  })();
  return active;
}

/** Called by the server's 10-minute scheduler: once a day after the configured IST time. */
export async function maybeRunServiceSetuDaily(): Promise<void> {
  const s = await getSsStore();
  if (!s.settings.dailyEnabled || ssRunning()) return;
  if (s.settings.lastDailyRunDate === todayIst()) return;
  if (hhmmIst() < s.settings.dailyTime) return;
  const run = await runServiceSetu('schedule');
  console.log(`[AcadeXMatch] ServiceSetu: read ${run.read}, ${run.added} new for approval${run.error ? `, error: ${run.error}` : ''}`);
}

// ------------------------------------------------------------------ duplicates

export interface SsDuplicateOf { where: 'board' | 'facultytick' | 'facultyplus' | 'servicesetu'; id: string; title: string; instituteName: string; applicationDeadline: string | null }

const asCandidate = (j: Job): DupCandidate => ({
  id: j.id, title: j.title, instituteName: j.instituteName, applicationDeadline: j.applicationDeadline,
  postedAt: j.postedAt, officialWebsite: j.details?.officialWebsite || null,
});

/** For each waiting item, the vacancy it seems to repeat (job board, FacultyTick or FacultyPlus queue, or earlier here). */
export async function ssDuplicatesFor(s: SsStore): Promise<Record<string, SsDuplicateOf>> {
  const pending = s.queue.filter(q => q.status === 'pending');
  if (!pending.length) return {};
  const board = await withDb(null, db => ((db[STORAGE_KEYS.JOBS] as Job[]) || []).filter(j => j.status !== 'closed' && j.status !== 'draft'));
  const ft = await getFtStore().then(f => f.queue.filter(q => q.status === 'pending').map(q => q.job)).catch(() => [] as Job[]);
  const fp = await getFpStore().then(f => f.queue.filter(q => q.status === 'pending').map(q => q.job)).catch(() => [] as Job[]);
  const lists: [SsDuplicateOf['where'], Job[]][] = [['board', board], ['facultytick', ft], ['facultyplus', fp]];
  const out: Record<string, SsDuplicateOf> = {};
  const earlier: SsQueueItem[] = [];
  for (const q of [...pending].sort((a, b) => a.postDate.localeCompare(b.postDate))) {
    const c = asCandidate(q.job);
    let hit: { where: SsDuplicateOf['where']; job: Job; id: string } | null = null;
    for (const [where, jobs] of lists) {
      const d = findDuplicate(c, jobs.map(asCandidate));
      if (d) { const job = jobs.find(j => j.id === d.id)!; hit = { where, job, id: job.id }; break; }
    }
    if (!hit) { const e = earlier.find(x => findDuplicate(c, [asCandidate(x.job)])); if (e) hit = { where: 'servicesetu', job: e.job, id: e.id }; }
    if (hit) out[q.id] = { where: hit.where, id: hit.id, title: hit.job.title, instituteName: hit.job.instituteName, applicationDeadline: hit.job.applicationDeadline };
    earlier.push(q);
  }
  return out;
}
