/*
 * Reads a candidate profile into the inputs of the UGC rules (lib/ugc.ts) and explains, for one vacancy, what the
 * candidate meets and what is missing — in plain words, with what to do next. No AI: every line comes from the
 * profile, the advertisement and the UGC Regulations 2018 tables.
 */
import { eligibility, shortlistScore, type Institution, type NetLevel, type ShortlistInput } from './ugc';
import type { CandidateProfile, Job } from '@/types';

const pct = (s: string | undefined | null): number | null => {
  const t = String(s || '').trim();
  if (!t) return null;
  const n = parseFloat(t.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n)) return null;
  if (/cgpa|gpa|\/\s*10\b/i.test(t) || n <= 10) return Math.round(n * 9.5 * 10) / 10; // CGPA × 9.5 (common UGC/AICTE conversion)
  return n <= 100 ? n : null;
};
const isPg = (d: string) => /\b(m\.?\s?(sc|a|tech|e|com|phil|ed|pharm|ca|ba|s)\b|master|post[-\s]?graduat|\bpg\b|mba|mca|m\.?arch|llm)/i.test(d) && !/m\.?\s?phil/i.test(d);
const isUg = (d: string) => /\b(b\.?\s?(sc|a|tech|e|com|ed|pharm|ca|ba|s)\b|bachelor|under[-\s]?graduat|\bug\b|b\.?arch|llb|mbbs)/i.test(d);
const isMphil = (d: string) => /m\.?\s?phil/i.test(d);

/** Years between two dates ("2019-06", "Jun 2019", "2019-06-01" or "Present"). */
function years(start: string, end: string): number {
  const p = (s: string) => { if (!s || /present|current|till/i.test(s)) return Date.now(); const t = Date.parse(/^\d{4}-\d{2}$/.test(s) ? `${s}-01` : s); return Number.isFinite(t) ? t : NaN; };
  const a = p(start), b = p(end);
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? (b - a) / (365.25 * 86400_000) : 0;
}

export interface ProfileNumbers {
  ugPercent: number | null; pgPercent: number | null; mphilPercent: number | null;
  phd: boolean; phdUgc: boolean; net: NetLevel; netText: string;
  papers: number; teachingYears: number; award: 'none' | 'state' | 'national';
}

export function profileNumbers(p: CandidateProfile): ProfileNumbers {
  const ed = p.education || [];
  const best = (f: (d: string) => boolean) => { const v = ed.filter(e => f(`${e.degree} ${e.field}`)).map(e => pct(e.gradePercentage)).filter((x): x is number => x != null); return v.length ? Math.max(...v) : null; };
  const exam = p.netSletStatus?.isQualified ? p.netSletStatus.examType || '' : '';
  const net: NetLevel = !exam ? 'none' : /JRF/.test(exam) ? 'jrf' : /NET/.test(exam) ? 'net' : /SLET|SET/.test(exam) ? 'set' : 'none';
  const teaching = (p.experience || []).filter(x => x.type !== 'Industry / R&D').reduce((s, x) => s + years(x.startDate, x.isCurrent ? 'Present' : String(x.endDate)), 0);
  return {
    ugPercent: best(isUg), pgPercent: best(isPg), mphilPercent: best(isMphil),
    phd: !!p.phdStatus?.isCompleted, phdUgc: !!p.phdStatus?.isCompleted && !!p.phdStatus?.isUgc2009_2016Compliant,
    net, netText: exam,
    papers: (p.publications || []).filter(x => x.type === 'Journal' && (x.ugcCareListed || x.scopusIndexed || x.sciScieIndexed)).length,
    teachingYears: Math.round(teaching * 10) / 10, award: p.awardLevel || 'none',
  };
}

export const institutionOf = (j: Pick<Job, 'instituteType'>): Institution => (/university|IIT|NIT|IISc|IIIT|national importance/i.test(j.instituteType || '') ? 'university' : 'college');

export function shortlistFor(p: CandidateProfile, j: Pick<Job, 'instituteType'>) {
  const n = profileNumbers(p);
  const input: ShortlistInput = { institution: institutionOf(j), ugPercent: n.ugPercent, pgPercent: n.pgPercent, relaxed: false, mphilPercent: n.mphilPercent, phd: n.phd, net: n.net, papers: n.papers, experienceYears: n.teachingYears, award: n.award };
  return { n, score: shortlistScore(input) };
}

export type PostLevel = 'Assistant Professor' | 'Associate Professor' | 'Professor';
export function postLevel(j: Pick<Job, 'designation' | 'title'>): PostLevel {
  const t = `${j.designation || ''} ${j.title}`;
  if (/associate/i.test(t)) return 'Associate Professor';
  if (/\bprofessor\b/i.test(t) && !/assistant|associate/i.test(t)) return 'Professor';
  return 'Assistant Professor';
}

export interface FitLine { ok: boolean | null; text: string }
export interface Fit { post: PostLevel; eligible: boolean | null; lines: FitLine[]; score: { total: number; table: string; max: number; lines: { label: string; score: number; max: number }[] }; todo: { text: string; href?: string }[]; missingProfile: string[] }

/** Plain-words fit of a candidate for one vacancy. */
export function explainFit(p: CandidateProfile, j: Job): Fit {
  const { n, score } = shortlistFor(p, j);
  const post = postLevel(j);
  const q = j.requiredQualifications;
  const lines: FitLine[] = [];
  const todo: Fit['todo'] = [];
  const missing: string[] = [];
  if (n.pgPercent == null) missing.push('your Master’s degree with marks (Education)');
  if (!(p.experience || []).length) missing.push('your teaching experience with dates');
  if (!(p.publications || []).length) missing.push('your publications (mark UGC-CARE / Scopus)');

  const v = eligibility({ pgPercent: n.pgPercent, relaxed: false, pgBefore1991: false, net: n.net, phd: n.phd, phdUgcCompliant: n.phdUgc, experienceYears: n.teachingYears, papers: n.papers, researchScore: null, phdGuided: false }).find(x => x.post === post)!;
  for (const r of v.reasons) lines.push({ ok: /research score/i.test(r.text) ? null : r.ok, text: r.text });

  const needPhd = /ph\.?\s?d/i.test(q.minDegree || '') || post !== 'Assistant Professor';
  if (needPhd && !lines.some(l => /Ph\.D\. in the concerned/.test(l.text))) lines.push({ ok: n.phd, text: n.phd ? 'You have a Ph.D., which this advertisement asks for' : 'This advertisement asks for a Ph.D.; your profile does not show one' });
  if (q.netSletMandatory && n.net === 'none') {
    if (!lines.some(l => /NET\/SET/.test(l.text))) lines.push({ ok: n.phdUgc, text: n.phdUgc ? 'NET/SET is asked for; your Ph.D. under the UGC 2009/2016 regulations exempts you' : 'This advertisement asks for NET/SET/SLET' });
  }
  if (q.minExperienceYears != null && q.minExperienceYears > 0 && !lines.some(l => /years of teaching|years as Assistant/.test(l.text))) {
    const ok = n.teachingYears >= q.minExperienceYears;
    lines.push({ ok, text: ok ? `You have ${n.teachingYears} years of teaching/research experience; ${q.minExperienceYears} are asked for` : `You are short of ${Math.round((q.minExperienceYears - n.teachingYears) * 10) / 10} years of experience: ${q.minExperienceYears} asked for, your profile shows ${n.teachingYears}` });
  }
  if (q.minUgcCarePubs != null && q.minUgcCarePubs > 0 && !lines.some(l => /papers in peer-reviewed/.test(l.text))) {
    const ok = n.papers >= q.minUgcCarePubs;
    lines.push({ ok, text: ok ? `You have ${n.papers} UGC-CARE/Scopus journal papers; ${q.minUgcCarePubs} are asked for` : `You need ${q.minUgcCarePubs - n.papers} more UGC-CARE/Scopus journal paper(s): ${q.minUgcCarePubs} asked for, your profile shows ${n.papers}` });
  }

  const hard = lines.filter(l => l.ok !== null);
  const eligible = hard.some(l => !l.ok) ? false : missing.length ? null : true;

  // What to do next, from the gaps.
  if (n.net === 'none' && !n.phdUgc) todo.push({ text: 'Qualify UGC-NET or your State SET — see the next exam dates', href: '/tools/net-set-hub' });
  if (!n.phd && (needPhd || post === 'Assistant Professor')) todo.push({ text: post === 'Assistant Professor' ? 'A Ph.D. adds 25–30 points to your shortlisting score and removes the NET/SET requirement (UGC 2016 regulations)' : 'Complete a Ph.D. — it is required for this post' });
  const paperLine = score.lines.find(l => l.key === 'papers')!, expLine = score.lines.find(l => l.key === 'exp')!;
  if (paperLine.score < paperLine.max) todo.push({ text: `Publish in UGC-CARE or peer-reviewed journals: each paper adds 2 points, up to ${paperLine.max} (you have ${paperLine.score})` });
  if (expLine.score < expLine.max) todo.push({ text: `Each year of teaching or post-doctoral experience adds 2 points, up to ${expLine.max} (you have ${expLine.score})` });
  if (post !== 'Assistant Professor') todo.push({ text: 'Work out your research score (Table 2) — 75 is needed for Associate Professor, 120 for Professor', href: '/tools/cas-research-score' });
  if (missing.length) todo.unshift({ text: `Add ${missing.join(', ')} to your profile so this check is complete`, href: '/candidate/profile' });

  return { post, eligible, lines, score: { total: score.total, table: score.table, max: 100, lines: score.lines.map(l => ({ label: l.label, score: l.score, max: l.max })) }, todo: todo.slice(0, 6), missingProfile: missing };
}
