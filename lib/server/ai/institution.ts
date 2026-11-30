/*
 * Institution AI features: vacancy advertisement writer, shortlisting assistant and interview questions.
 * Eligibility text comes from the UGC Regulations 2018 (not from the model). The shortlisting assistant scores
 * applicants with UGC Table 3A/3B from their profiles; the model only adds a subject-fit note, and it never sees
 * names, gender, category, age, photo or location (DPDP Act 2023: data minimisation; fairness).
 */
import { withDb } from '../db';
import { STORAGE_KEYS } from '@/lib/storage';
import { begin, askTool, refundRun, fail, str, strList, TRUTH, type Err } from '../aiTools';
import { jobFacts } from './candidate';
import { explainFit, postLevel, shortlistFor } from '@/lib/profileScore';
import type { Application, CandidateProfile, Job } from '@/types';

const sArr = { type: 'array', items: { type: 'string' } };

// ------------------------------------------------------------------ 7. advertisement writer

export interface AdInput { title: string; department: string; designation: string; payLevel: string; category: string; positions: string; specializations: string; extra: string }

/** Eligibility lines by post (UGC Regulations 2018; AICTE 2019 for technical posts at Assistant Professor). */
export function eligibilityText(designation: string, technical: boolean): { lines: string[]; minDegree: string; net: boolean; exp: number; pubs: number } {
  const post = postLevel({ designation: designation as Job['designation'], title: designation });
  if (post === 'Associate Professor') return {
    lines: ['A Ph.D. degree in the concerned or allied or relevant discipline.', 'A Master’s degree with at least 55% marks (or an equivalent grade on a point scale).', 'A minimum of eight years of experience of teaching and/or research in an academic or research position equivalent to that of Assistant Professor, with a minimum of seven publications in peer-reviewed or UGC-listed journals.', 'A total research score of 75 as per Table 2 of Appendix II of the UGC Regulations 2018.'],
    minDegree: 'Ph.D. in the concerned/allied discipline; Master’s with at least 55%', net: false, exp: 8, pubs: 7,
  };
  if (post === 'Professor') return {
    lines: ['An eminent scholar with a Ph.D. degree in the concerned or allied or relevant discipline, and published work of high quality, actively engaged in research.', 'A minimum of ten years of teaching experience in a university or college as Assistant Professor, Associate Professor or Professor, and/or research experience at an equivalent level.', 'A minimum of ten research publications in peer-reviewed or UGC-listed journals.', 'A total research score of 120 as per Table 2 of Appendix II of the UGC Regulations 2018.', 'Evidence of having guided doctoral candidates is desirable.'],
    minDegree: 'Ph.D. in the concerned/allied discipline', net: false, exp: 10, pubs: 10,
  };
  if (technical) return {
    lines: ['B.E./B.Tech./B.S. and M.E./M.Tech./M.S. or integrated M.Tech. in the relevant branch, with First Class or equivalent in either the Bachelor’s or Master’s degree (AICTE Regulations 2019).'],
    minDegree: 'B.E./B.Tech. and M.E./M.Tech. in the relevant branch, First Class in either', net: false, exp: 0, pubs: 0,
  };
  return {
    lines: ['A Master’s degree with at least 55% marks (50% for SC/ST/OBC (non-creamy layer)/persons with disabilities) or an equivalent grade in the concerned or relevant subject from a recognised university.', 'Qualified in the National Eligibility Test (NET) conducted by the UGC/CSIR or a similar test accredited by the UGC such as SLET/SET; or awarded a Ph.D. in accordance with the UGC (Minimum Standards and Procedure for Award of M.Phil./Ph.D. Degree) Regulations 2009 or 2016, which exempts the candidate from NET/SLET/SET.'],
    minDegree: 'Master’s with at least 55% (50% relaxed) and NET/SET/SLET, or Ph.D. under UGC 2009/2016', net: true, exp: 0, pubs: 0,
  };
}

export async function writeAd(userId: string, ip: string, raw: Partial<AdInput>) {
  const a: AdInput = { title: str(raw.title, 160), department: str(raw.department, 160), designation: str(raw.designation, 120), payLevel: str(raw.payLevel, 160), category: str(raw.category, 80), positions: str(raw.positions, 20), specializations: str(raw.specializations, 400), extra: str(raw.extra, 1500) };
  if (!a.department && !a.title) return fail('Enter the post title and department first.');
  const g = await begin(userId, ip, 'ad_writer');
  if (!g.ok) return g;
  const inst = g.c.institute;
  const technical = /engineering|technology|b\.?\s?tech|computer|electronics|electrical|mechanical|civil/i.test(`${a.department} ${a.title} ${inst?.type || ''}`);
  const elig = eligibilityText(a.designation || a.title, technical);
  const reservation = /unreserved|open/i.test(a.category) || !a.category
    ? 'Reservation for SC/ST/OBC (non-creamy layer)/EWS/persons with disabilities as per the norms of the Government of India / State Government applicable to the institution.'
    : `This post is reserved for the ${a.category} category. Reservation as per the norms of the Government of India / State Government applicable to the institution; the category certificate in the prescribed format must be produced.`;
  const r = await askTool<{ description?: string; responsibilities?: string[]; desirable?: string[]; screening?: string[]; selection?: string[] }>('ad_writer', {
    role: 'writer', maxTokens: 2000,
    tool: { name: 'write_ad', description: 'Return the advertisement text.', input_schema: { type: 'object', properties: {
      description: { type: 'string', description: '2 short paragraphs: the post and the department; who should apply. No eligibility rules (they are added separately).' },
      responsibilities: { ...sArr, description: '5-7 duties usual for this post in Indian higher education (teaching, OBE, research, mentoring, accreditation work)' },
      desirable: { ...sArr, description: 'Desirable (not mandatory) points drawn from the specialisations given' },
      screening: { ...sArr, description: '2 screening questions applicants answer' },
      selection: { ...sArr, description: 'Usual selection steps (scrutiny, shortlisting, seminar/demo lecture, interview by the selection committee)' },
    }, required: ['description', 'responsibilities', 'screening'] } },
    system: `You write clear, formal faculty recruitment advertisements for Indian colleges and universities. ${TRUTH} Use only the institution facts given; do not state facilities, rankings, salaries or numbers that are not given.`,
    messages: [{ role: 'user', content: `INSTITUTION: ${inst?.name || 'not given'}${inst ? `, ${inst.location.city}, ${inst.location.state}; type ${inst.type}; NAAC ${inst.accreditation?.naacGrade || 'not given'}` : ''}\nPOST: ${a.title || a.designation}\nDESIGNATION: ${a.designation}\nDEPARTMENT: ${a.department}\nNUMBER OF POSTS: ${a.positions || 'not given'}\nSPECIALISATIONS: ${a.specializations || 'not given'}\nOTHER NOTES FROM HR: ${a.extra || 'none'}` }],
  });
  if (!r.ok) { await refundRun(userId, 'ad_writer'); return r; }
  const d = r.data;
  const description = [str(d.description, 3000), '', 'Eligibility (as per UGC Regulations 2018' + (technical && postLevel({ designation: a.designation as Job['designation'], title: a.title }) === 'Assistant Professor' ? ' / AICTE Regulations 2019' : '') + '):', ...elig.lines.map(l => `• ${l}`),
    ...(strList(d.desirable, 6).length ? ['', 'Desirable:', ...strList(d.desirable, 6).map(l => `• ${l}`)] : []),
    '', 'Duties:', ...strList(d.responsibilities, 8).map(l => `• ${l}`),
    '', `Pay: ${a.payLevel || 'as per the 7th CPC pay matrix'} with allowances as admissible.`, '', `Reservation: ${reservation}`,
    ...(strList(d.selection, 6).length ? ['', 'Selection:', ...strList(d.selection, 6).map(l => `• ${l}`)] : []),
  ].join('\n');
  return { ok: true as const, description, minDegree: elig.minDegree, netMandatory: elig.net, minExperienceYears: elig.exp, minUgcCarePubs: elig.pubs, screening: strList(d.screening, 3, 300), note: 'Check every line before publishing: eligibility follows UGC Regulations 2018' + (technical ? ' and AICTE Regulations 2019' : '') + '; your university or state may add its own conditions.' };
}

// ------------------------------------------------------------------ 8. shortlisting assistant

async function ownJob(c: { me: { instituteId?: string; role: string } | null }, jobId: string) {
  return withDb(null, db => {
    const job = ((db[STORAGE_KEYS.JOBS] as Job[]) || []).find(j => j.id === jobId) || null;
    if (!job || (c.me?.role !== 'super_admin' && job.instituteId !== c.me?.instituteId)) return null;
    const apps = ((db[STORAGE_KEYS.APPLICATIONS] as Application[]) || []).filter(a => a.jobId === jobId);
    const profiles = (db[STORAGE_KEYS.CANDIDATE_PROFILES] as Record<string, CandidateProfile>) || {};
    return { job, apps: apps.map(a => ({ app: a, profile: profiles[a.candidateId] || null })) };
  });
}

/** Facts for the model without personal identifiers. */
function anonFacts(p: CandidateProfile): string {
  return [
    `Highest degree: ${p.highestDegree || 'not given'}`, p.phdStatus?.isCompleted ? `Ph.D. thesis: ${p.phdStatus.thesisTitle || 'title not given'}` : 'No Ph.D.',
    `Research interests: ${(p.researchInterests || []).join(', ') || 'not given'}`, `Skills: ${(p.skills || []).slice(0, 15).join(', ') || 'not given'}`,
    `Teaching/experience: ${(p.experience || []).slice(0, 6).map(e => `${e.designation} in ${e.department || 'department not given'}`).join('; ') || 'not given'}`,
    `Publications: ${(p.publications || []).slice(0, 8).map(x => x.title).join(' | ') || 'none listed'}`,
  ].join('\n');
}

export async function shortlist(userId: string, ip: string, jobId: string) {
  const g = await begin(userId, ip, 'shortlist');
  if (!g.ok) return g;
  const own = await ownJob(g.c, jobId);
  if (!own) { await refundRun(userId, 'shortlist'); return fail('Vacancy not found among your institute’s vacancies.', 404); }
  const active = own.apps.filter(x => x.app.status !== 'rejected');
  if (!active.length) { await refundRun(userId, 'shortlist'); return fail('No applications to rank yet.'); }
  const rows = active.slice(0, 80).map((x, i) => {
    const ref = `A${i + 1}`;
    if (!x.profile) return { ref, appId: x.app.id, name: x.app.candidateName, total: 0, table: '', eligible: null as boolean | null, lines: [] as { label: string; score: number; max: number }[], gaps: ['No profile on AcadeXMatch'], fit: 'unclear', note: '' };
    const fit = explainFit(x.profile, own.job);
    const { score } = shortlistFor(x.profile, own.job);
    return { ref, appId: x.app.id, name: x.app.candidateName, total: score.total, table: score.table, eligible: fit.eligible, lines: score.lines.map(l => ({ label: l.label, score: l.score, max: l.max })), gaps: fit.lines.filter(l => l.ok === false).map(l => l.text), fit: 'unclear', note: '', facts: anonFacts(x.profile) };
  });
  const r = await askTool<{ notes?: { ref?: string; fit?: string; note?: string }[] }>('shortlist', {
    role: 'writer', maxTokens: 3000,
    tool: { name: 'subject_fit', description: 'Subject fit of each applicant.', input_schema: { type: 'object', properties: { notes: { type: 'array', items: { type: 'object', properties: { ref: { type: 'string' }, fit: { type: 'string', enum: ['strong', 'partial', 'weak', 'unclear'] }, note: { type: 'string', description: 'One sentence on how the applicant’s subject, research and teaching match the post' } }, required: ['ref', 'fit', 'note'] } } }, required: ['notes'] } },
    system: `You help a selection committee in India judge only the SUBJECT FIT of applicants for a faculty post: how well each applicant's degree, research and teaching match the department and specialisations. Do not rank, do not judge personal characteristics, do not mention gender, caste, religion, age, region or institution prestige. ${TRUTH}`,
    messages: [{ role: 'user', content: `POST:\n${jobFacts(own.job)}\n\nAPPLICANTS:\n${rows.map(x => `[${x.ref}]\n${'facts' in x ? x.facts : 'No profile'}`).join('\n\n')}` }],
  });
  if (r.ok) for (const n of r.data.notes || []) { const row = rows.find(x => x.ref === n.ref); if (row) { row.fit = ['strong', 'partial', 'weak'].includes(String(n.fit)) ? String(n.fit) : 'unclear'; row.note = str(n.note, 400); } }
  const order = { true: 0, null: 1, false: 2 } as const;
  const ranked = rows.map(({ facts: _f, ...x }: typeof rows[number] & { facts?: string }) => x)
    .sort((a, b) => order[String(a.eligible) as 'true'] - order[String(b.eligible) as 'true'] || b.total - a.total);
  return { ok: true as const, job: { id: own.job.id, title: own.job.title }, ranked, aiNotes: r.ok, notice: 'Scores follow UGC Regulations 2018 (Table 3A for universities, 3B for colleges) from what applicants entered in their profiles; check documents before relying on them. The subject-fit note is AI-written from degrees, research and teaching only — names, gender, category, age and location are not sent to the AI. The selection committee decides.' };
}

// ------------------------------------------------------------------ 9. interview questions for one applicant

export async function interviewQuestions(userId: string, ip: string, appId: string) {
  const g = await begin(userId, ip, 'interview_questions');
  if (!g.ok) return g;
  const found = await withDb(null, db => {
    const app = ((db[STORAGE_KEYS.APPLICATIONS] as Application[]) || []).find(a => a.id === appId);
    if (!app) return null;
    const job = ((db[STORAGE_KEYS.JOBS] as Job[]) || []).find(j => j.id === app.jobId);
    if (!job || (g.c.me?.role !== 'super_admin' && job.instituteId !== g.c.me?.instituteId)) return null;
    return { app, job, profile: ((db[STORAGE_KEYS.CANDIDATE_PROFILES] as Record<string, CandidateProfile>) || {})[app.candidateId] || null };
  });
  if (!found) { await refundRun(userId, 'interview_questions'); return fail('Application not found.', 404); }
  const r = await askTool<{ questions?: { q?: string; area?: string; basis?: string; lookFor?: string }[] }>('interview_questions', {
    role: 'writer', maxTokens: 2500,
    tool: { name: 'questions', description: 'Interview questions for this applicant.', input_schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: { q: { type: 'string' }, area: { type: 'string', enum: ['Subject', 'Own research', 'Teaching', 'Institution and policy'] }, basis: { type: 'string', description: 'Which item of the profile or advertisement the question is based on' }, lookFor: { type: 'string', description: 'What a good answer contains' } }, required: ['q', 'area', 'basis', 'lookFor'] } } }, required: ['questions'] } },
    system: `You prepare a selection committee in India for a faculty interview. Write 10 specific questions: 4 on the subject of the post, 3 on the applicant's own research and publications (quote the paper or thesis title they are based on), 2 on teaching the courses they have taught, 1 on NEP 2020 / outcome-based education. Professional and fair; nothing personal. ${TRUTH}`,
    messages: [{ role: 'user', content: `POST:\n${jobFacts(found.job)}\n\nAPPLICANT:\n${found.profile ? anonFacts(found.profile) : `Current designation: ${found.app.currentDesignation}; highest degree: ${found.app.highestDegree}`}` }],
  });
  if (!r.ok) { await refundRun(userId, 'interview_questions'); return r; }
  return { ok: true as const, candidate: found.app.candidateName, questions: (r.data.questions || []).slice(0, 12).map(x => ({ q: str(x.q, 500), area: str(x.area, 40), basis: str(x.basis, 300), lookFor: str(x.lookFor, 500) })).filter(x => x.q) };
}

export type { Err };
