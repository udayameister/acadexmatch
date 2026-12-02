/*
 * Hybrid academic job matching: mandatory eligibility (UGC rules, lib/profileScore.ts) is checked separately from
 * the similarity score, and every part of the score comes with the evidence behind it.
 *
 *   overall = eligibility alignment × w1 + semantic similarity × w2 + research alignment × w3 + teaching/experience × w4
 *   (initial weights 40 / 35 / 15 / 10 — configurable starting values, not validated optimal weights)
 *
 * Eligibility has three states: meets · possible (verification required) · does not meet. A candidate who fails a
 * confirmed mandatory requirement is never shown as eligible, and the overall score is capped below 50 so a high
 * semantic similarity cannot lift them above eligible candidates. The score describes how closely the profile fits
 * the advertisement; it is not a probability of selection or employment.
 */
import { explainFit, profileNumbers } from './profileScore';
import { termSet, words, stem, STOPWORDS, GENERIC } from './resume/text';
import type { CandidateProfile, Job } from '@/types';

export type EligibilityState = 'meets' | 'possible' | 'fails';
export interface MatchWeights { eligibility: number; semantic: number; research: number; teaching: number }
export interface MatchConfig { weights: MatchWeights; semanticFloor: number; semanticCeiling: number }
export const DEFAULT_MATCH_CONFIG: MatchConfig = { weights: { eligibility: 40, semantic: 35, research: 15, teaching: 10 }, semanticFloor: 0.3, semanticCeiling: 0.85 };

export interface MatchResult {
  jobId: string;
  score: number;
  /** Subject-relevant enough to recommend (shared specialisation terms or clear semantic similarity). */
  relevant: boolean;
  eligibility: EligibilityState;
  parts: { eligibility: number; semantic: number; research: number; teaching: number };
  semanticSource: 'model' | 'keyword';
  matchingQualifications: string[];
  matchingResearch: string[];
  teaching: string[];
  missing: string[];
  explanation: string;
}

export const ELIGIBILITY_LABEL: Record<EligibilityState, string> = {
  meets: 'Meets the stated requirements',
  possible: 'May meet the requirements — verification needed',
  fails: 'Does not meet one or more confirmed mandatory requirements',
};
export const SCORE_NOTE = 'The match score shows how closely the profile fits this advertisement. It is not a probability of selection or employment.';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ok = (w: string) => w.length > 2 && !STOPWORDS.has(w) && !GENERIC.has(w) && !/^\d+$/.test(w);
const GENERIC_ACADEMIC = new Set(['professor', 'assistant', 'associate', 'department', 'faculty', 'lecturer', 'post', 'engineering', 'college', 'university', 'institute', 'recruitment', 'teaching', 'vacancy', 'notification', 'advertisement', 'school', 'science', 'sciences', 'studies'].map(stem));

/** The meaningful words of a job's specialisation (department, tags, requirements). */
function jobPhrases(j: Job): string[] {
  const raw = [j.department, ...(j.specializationTags || []), ...(j.requiredQualifications?.specializationRequirements || [])].filter(Boolean) as string[];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) for (const part of r.split(/[,;/|]| and | & /i)) {
    const p = part.trim();
    const ws = words(p).filter(ok).map(stem).filter(w => !GENERIC_ACADEMIC.has(w));
    if (!ws.length) continue;
    const k = ws.join(' ');
    if (!seen.has(k)) { seen.add(k); out.push(p.length > 60 ? p.slice(0, 60) : p); }
  }
  return out.slice(0, 20);
}

function researchTerms(p: CandidateProfile): Set<string> {
  return termSet([
    ...(p.researchInterests || []), ...(p.skills || []), p.phdStatus?.thesisTitle, p.netSletStatus?.subject,
    ...(p.education || []).map(e => e.field), ...(p.publications || []).slice(0, 30).map(x => x.title), p.currentDesignation,
    ...(p.experience || []).map(x => x.department),
  ].filter(Boolean).join(' . '));
}

/** Meaningful terms without words every academic advertisement shares (professor, department, faculty…). */
function specificTerms(text: string): Set<string> {
  const out = new Set<string>();
  for (const t of termSet(text)) if (!t.split(' ').every(w => GENERIC_ACADEMIC.has(w))) out.add(t);
  return out;
}

/** Keyword similarity (used when the embedding model is not connected): overlap of specific terms. */
export function keywordSimilarity(a: string, b: string): number {
  const A = specificTerms(a), B = specificTerms(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of B) if (A.has(t)) inter++;
  return inter / Math.min(A.size, B.size);
}

/**
 * Keyword search: the share of the query's specific words found in the vacancy text (0–1). Generic words such as
 * "assistant professor" only count when the query has nothing more specific.
 */
export function queryCoverage(query: string, text: string): number {
  const all = [...new Set(words(query).filter(ok).map(stem))];
  const specific = all.filter(w => !GENERIC_ACADEMIC.has(w));
  const need = specific.length ? specific : all;
  if (!need.length) return 0;
  const have = new Set(words(text).filter(ok).map(stem));
  return need.filter(w => have.has(w)).length / need.length;
}

export function computeMatch(p: CandidateProfile, j: Job, sim: { cosine: number | null; keyword: number }, cfg: MatchConfig = DEFAULT_MATCH_CONFIG): MatchResult {
  const fit = explainFit(p, j);
  const n = profileNumbers(p);

  // 1. Eligibility (separate from similarity).
  const hard = fit.lines.filter(l => l.ok !== null);
  const okShare = hard.length ? hard.filter(l => l.ok).length / hard.length : 0.5;
  let eligibility: EligibilityState = fit.eligible === true ? 'meets' : fit.eligible === false ? 'fails' : 'possible';

  // 2. Semantic similarity (embedding cosine, mapped to 0–1; keyword overlap when no model is connected).
  const semanticSource: MatchResult['semanticSource'] = sim.cosine == null ? 'keyword' : 'model';
  const semPart = sim.cosine == null ? clamp01(sim.keyword * 1.4) : clamp01((sim.cosine - cfg.semanticFloor) / Math.max(0.01, cfg.semanticCeiling - cfg.semanticFloor));

  // 3. Research / specialisation alignment, with the matching phrases as evidence.
  const phrases = jobPhrases(j);
  const mine = researchTerms(p);
  const matched = phrases.filter(ph => words(ph).filter(ok).map(stem).filter(w => !GENERIC_ACADEMIC.has(w)).some(w => mine.has(w)));
  const resPart = phrases.length ? clamp01(matched.length / Math.min(phrases.length, 4)) : clamp01(semPart);

  // The UGC rules do not look at the subject: when nothing in the profile points to the advertised subject,
  // "meets" becomes "verification needed" (the degree must be in the relevant subject).
  const subjectUnclear = phrases.length > 0 && matched.length === 0 && semPart < 0.45;
  if (eligibility === 'meets' && subjectUnclear) eligibility = 'possible';
  const eligPart = eligibility === 'meets' ? 1 : eligibility === 'possible' ? 0.4 + 0.4 * okShare : 0.4 * okShare;

  // 4. Teaching and experience.
  const need = j.requiredQualifications?.minExperienceYears || 0;
  const yrs = n.teachingYears;
  const teachPart = need > 0 ? clamp01(yrs / need) : yrs > 0 ? clamp01(0.6 + yrs / 10) : 0.4;
  const teaching: string[] = [];
  if (yrs > 0) teaching.push(`${yrs} year${yrs === 1 ? '' : 's'} of teaching / research experience${need ? `; ${need} asked for` : ''}`);
  else teaching.push(need ? `No experience with dates on the profile; ${need} years asked for` : 'No teaching experience with dates on the profile');
  const teachingRoles = (p.experience || []).filter(x => x.type !== 'Industry / R&D').slice(0, 3).map(x => [x.designation, x.instituteOrCompany].filter(Boolean).join(', '));
  teaching.push(...teachingRoles.filter(Boolean));

  const w = cfg.weights;
  let score = Math.round((eligPart * w.eligibility + semPart * w.semantic + resPart * w.research + teachPart * w.teaching) / Math.max(1, w.eligibility + w.semantic + w.research + w.teaching) * 100);
  if (eligibility === 'fails') score = Math.min(score, 49);

  const missing = [
    ...fit.lines.filter(l => l.ok === false).map(l => l.text),
    ...fit.lines.filter(l => l.ok === null).map(l => `To verify: ${l.text}`),
    ...fit.missingProfile.map(m => `Not on the profile: ${m}`),
    ...(subjectUnclear ? [`To verify: the post is in ${phrases.slice(0, 3).join(', ')} — the profile does not show this subject`] : []),
  ];
  const matchingQualifications = fit.lines.filter(l => l.ok === true).map(l => l.text);
  const simWord = semPart >= 0.7 ? 'closely matches' : semPart >= 0.45 ? 'partly matches' : 'is distant from';
  const explanation = [
    `${ELIGIBILITY_LABEL[eligibility]}.`,
    `The profile ${simWord} this advertisement${semanticSource === 'keyword' ? ' (keyword comparison)' : ''}.`,
    matched.length ? `Shared specialisation: ${matched.slice(0, 4).join(', ')}.` : phrases.length ? 'No shared specialisation terms were found.' : '',
    need ? (yrs >= need ? `Experience meets the ${need} years asked for.` : `Experience is short of the ${need} years asked for.`) : '',
  ].filter(Boolean).join(' ');

  return {
    jobId: j.id, score, eligibility, relevant: matched.length > 0 || semPart >= 0.4,
    parts: { eligibility: Math.round(eligPart * 100), semantic: Math.round(semPart * 100), research: Math.round(resPart * 100), teaching: Math.round(teachPart * 100) },
    semanticSource, matchingQualifications, matchingResearch: matched, teaching, missing: [...new Set(missing)], explanation,
  };
}

/** Rank by score (eligibility is already part of it, and failing candidates are capped below 50); ties: eligibility. */
export const ELIGIBILITY_ORDER: Record<EligibilityState, number> = { meets: 0, possible: 1, fails: 2 };
export const compareMatches = (a: MatchResult, b: MatchResult) => b.score - a.score || ELIGIBILITY_ORDER[a.eligibility] - ELIGIBILITY_ORDER[b.eligibility];
