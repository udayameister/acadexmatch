/*
 * Matching service: recommendations and semantic search for candidates, and evidence-based applicant ranking for
 * institutions. Uses embeddings when the model server is connected (lib/server/embeddings.ts) and keyword
 * similarity otherwise. AI assists people here — it never rejects or shortlists anyone by itself.
 */
import { withDb, accountOf } from './db';
import { STORAGE_KEYS, StorageService } from '@/lib/storage';
import { computeMatch, compareMatches, keywordSimilarity, queryCoverage, type MatchConfig, type MatchResult } from '@/lib/hybridMatch';
import { candidateText, jobText, cosine } from '@/lib/matchText';
import { vectors, queryVector, openJobs } from './embeddings';
import { modelSettings } from './modelServer';
import type { Application, CandidateProfile, Job, UserAccount } from '@/types';

export interface JobSummary { id: string; title: string; institute: string; department: string | null; location: string; deadline: string | null; featured: boolean; urgent: boolean; url: string }
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const summary = (j: Job): JobSummary => ({
  id: j.id, title: j.title, institute: j.instituteName, department: j.department, location: [j.location?.city, j.location?.state].filter(Boolean).join(', '),
  deadline: j.applicationDeadline || j.deadlineText || null, featured: !!(j.featuredUntil && j.featuredUntil >= today()), urgent: !!(j.urgentUntil && j.urgentUntil >= today()), url: `/jobs/${j.id}`,
});

async function config(): Promise<MatchConfig> {
  const s = await modelSettings();
  return { weights: s.weights, semanticFloor: s.semanticFloor, semanticCeiling: s.semanticCeiling };
}

type Ctx = { jobs: Job[]; profile: CandidateProfile | null; user: UserAccount | null };
async function context(userId: string | null): Promise<Ctx> {
  return withDb(userId, db => {
    const user = userId ? accountOf(db, userId) as UserAccount | null : null;
    const profiles = (db[STORAGE_KEYS.CANDIDATE_PROFILES] as Record<string, CandidateProfile>) || {};
    return { jobs: openJobs(db), profile: user?.role === 'candidate' ? profiles[user.id] || null : null, user };
  });
}

function matcher(profile: CandidateProfile, cfg: MatchConfig, jv: Map<string, Float32Array>, cv: Float32Array | undefined) {
  const ctext = candidateText(profile);
  return (j: Job): MatchResult => {
    const v = jv.get(j.id);
    return computeMatch(profile, j, { cosine: cv && v ? cosine(cv, v) : null, keyword: keywordSimilarity(ctext, jobText(j)) }, cfg);
  };
}

export class MatchError extends Error { constructor(message: string, public status = 400) { super(message); } }

function needCandidate(c: Ctx): CandidateProfile {
  if (!c.user) throw new MatchError('Please sign in.', 401);
  if (c.user.role !== 'candidate') throw new MatchError('Job matching is for candidate accounts.', 403);
  if (!c.profile) throw new MatchError('Complete your profile first.');
  if (c.profile.aiMatchingConsent === false) throw new MatchError('Automated match scoring is switched off in your profile settings.', 403);
  return c.profile;
}

/** Recommended open vacancies for a candidate (subject-relevant ones; failing ones only if asked). */
export async function recommendationsFor(userId: string, opts: { limit?: number; includeIneligible?: boolean; page?: number } = {}) {
  const c = await context(userId);
  const p = needCandidate(c);
  const [cfg, jv, cvs] = await Promise.all([config(), vectors('jobs'), vectors('candidates')]);
  const applied = await withDb(userId, db => new Set(((db[STORAGE_KEYS.APPLICATIONS] as Application[]) || []).filter(a => a.candidateId === userId).map(a => a.jobId)));
  const m = matcher(p, cfg, jv, cvs.get(userId));
  const all = c.jobs.filter(j => !applied.has(j.id)).map(j => ({ job: j, match: m(j) })).filter(x => x.match.relevant && (opts.includeIneligible || x.match.eligibility !== 'fails'));
  all.sort((a, b) => compareMatches(a.match, b.match));
  const limit = Math.min(50, Math.max(1, opts.limit || 20)), page = Math.max(1, opts.page || 1);
  return {
    total: all.length, page, limit, semantic: cvs.has(userId) && jv.size > 0,
    results: all.slice((page - 1) * limit, page * limit).map(x => ({ job: summary(x.job), match: x.match })),
  };
}

/** Match detail for one vacancy. */
export async function matchForJob(userId: string, jobId: string) {
  const c = await context(userId);
  const p = needCandidate(c);
  const job = await withDb(userId, db => ((db[STORAGE_KEYS.JOBS] as Job[]) || []).find(j => j.id === jobId && j.status === 'published'));
  if (!job) throw new MatchError('Vacancy not found.', 404);
  const [cfg, jv, cvs] = await Promise.all([config(), vectors('jobs'), vectors('candidates')]);
  return { job: summary(job), match: matcher(p, cfg, jv, cvs.get(userId))(job) };
}

/** Semantic search over open vacancies (anyone); signed-in candidates also get their match for each result. */
export async function searchJobs(q: string, userId: string | null, opts: { limit?: number; page?: number } = {}) {
  const query = q.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (query.length < 2) throw new MatchError('Type what you are looking for.');
  const c = await context(userId);
  const [qv, jv] = await Promise.all([queryVector(query), vectors('jobs')]);
  const semantic = !!qv && jv.size > 0;
  const scored = c.jobs.map(j => {
    const v = jv.get(j.id);
    const s = semantic && v ? cosine(qv!, v) : queryCoverage(query, jobText(j));
    return { job: j, s };
  }).filter(x => x.s >= (semantic ? 0.35 : 0.6)).sort((a, b) => b.s - a.s || (a.job.applicationDeadline || '9').localeCompare(b.job.applicationDeadline || '9'));
  const limit = Math.min(50, Math.max(1, opts.limit || 20)), page = Math.max(1, opts.page || 1);
  const pageItems = scored.slice((page - 1) * limit, page * limit);
  let personal: ((j: Job) => MatchResult) | null = null;
  if (c.profile && c.profile.aiMatchingConsent !== false) {
    const [cfg, cvs] = await Promise.all([config(), vectors('candidates')]);
    personal = matcher(c.profile, cfg, jv, cvs.get(c.profile.userId));
  }
  return {
    total: scored.length, page, limit, semantic,
    results: pageItems.map(x => ({ job: summary(x.job), relevance: Math.round(x.s * 100), match: personal ? personal(x.job) : null })),
  };
}

/**
 * Institution: applicants for one of its own vacancies, ranked with the evidence behind each match.
 * Never decides: no one is rejected or shortlisted automatically. Every view is written to the audit log.
 */
export async function rankApplicants(userId: string, jobId: string) {
  const r = await withDb(userId, db => {
    const me = accountOf(db, userId) as UserAccount | null;
    if (!me) return { error: 'Please sign in.', status: 401 };
    const job = ((db[STORAGE_KEYS.JOBS] as Job[]) || []).find(j => j.id === jobId);
    if (!job) return { error: 'Vacancy not found.', status: 404 };
    const staff = (me.role === 'institute_admin' || me.role === 'recruiter') && me.instituteId && me.instituteId === job.instituteId;
    if (!staff && me.role !== 'super_admin') return { error: 'You can only see applicants for your own institution’s vacancies.', status: 403 };
    const apps = ((db[STORAGE_KEYS.APPLICATIONS] as Application[]) || []).filter(a => a.jobId === jobId);
    const profiles = (db[STORAGE_KEYS.CANDIDATE_PROFILES] as Record<string, CandidateProfile>) || {};
    return { me, job, apps: apps.map(a => ({ a, p: profiles[a.candidateId] || null })) };
  });
  if ('error' in r) throw new MatchError(r.error!, r.status);
  const [cfg, jv, cvs] = await Promise.all([config(), vectors('jobs'), vectors('candidates')]);
  const jvec = jv.get(r.job.id);
  const jt = jobText(r.job);
  const rows = r.apps.map(({ a, p }) => {
    if (!p) return { applicationId: a.id, candidateId: a.candidateId, name: a.candidateName, designation: a.currentDesignation, stage: (a as { stage?: string }).stage || 'applied', match: null as MatchResult | null, note: 'Profile not available.' };
    if (p.aiMatchingConsent === false) return { applicationId: a.id, candidateId: a.candidateId, name: a.candidateName, designation: a.currentDesignation, stage: (a as { stage?: string }).stage || 'applied', match: null, note: 'The candidate switched off automated match scoring — review the application yourself.' };
    const cv = cvs.get(p.userId);
    const match = computeMatch(p, r.job, { cosine: cv && jvec ? cosine(cv, jvec) : null, keyword: keywordSimilarity(candidateText(p), jt) }, cfg);
    return { applicationId: a.id, candidateId: a.candidateId, name: a.candidateName, designation: a.currentDesignation, stage: (a as { stage?: string }).stage || 'applied', match, note: '' };
  }).sort((x, y) => (x.match && y.match ? compareMatches(x.match, y.match) : x.match ? -1 : y.match ? 1 : 0));
  await withDb(userId, () => { StorageService.addAuditLog(`Viewed AI match ranking of ${rows.length} applicant(s) for “${r.job.title}”`, r.job.id, 'AUTHENTICATION'); }, { write: true }).catch(() => undefined);
  return { job: summary(r.job), semantic: !!jvec, count: rows.length, rows };
}
