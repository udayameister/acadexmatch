/*
 * Candidate AI features: cover letter, mock interview (with demo-lecture review), research statement and teaching
 * philosophy, research summary from ORCID (with the journal-list check), and job alerts written in plain words.
 */
import { withDb } from '../db';
import { STORAGE_KEYS } from '@/lib/storage';
import { detailsSearchText } from '@/lib/jobDetailsText';
import { profileFacts } from '../aiResume';
import { begin, getUnit, saveUnit, refundRun, askTool, ask, fail, str, strList, TRUTH, type Err, type Unit } from '../aiTools';
import { researchProfile } from '../researchProfile';
import { checkJournal, journalListsInfo } from '../journalLists';
import { parseOrcid } from '@/lib/orcid';
import { AiError } from '../ai';
import type { Job } from '@/types';

type Ok<T> = { ok: true } & T;

export async function jobById(id: string): Promise<Job | null> {
  return withDb(null, db => ((db[STORAGE_KEYS.JOBS] as Job[]) || []).find(j => j.id === id && j.status !== 'draft') || null);
}

/** What the advertisement says (only fields that are present). */
export function jobFacts(j: Job): string {
  const q = j.requiredQualifications;
  const L = [
    `Post: ${j.title}`, j.designation && `Designation: ${j.designation}`, j.department && `Department: ${j.department}`,
    `Institution: ${j.instituteName}${j.location.city || j.location.state ? `, ${[j.location.city, j.location.state].filter(Boolean).join(', ')}` : ''}`,
    j.instituteType && `Institution type: ${j.instituteType}`, j.advertisementNumber && `Advertisement number: ${j.advertisementNumber}`,
    j.specializationTags.length && `Specialisations: ${j.specializationTags.join(', ')}`,
    q.minDegree && `Minimum qualification: ${q.minDegree}`, q.netSletMandatory != null && `NET/SET required: ${q.netSletMandatory ? 'yes' : 'no'}`,
    q.minExperienceYears != null && `Minimum experience: ${q.minExperienceYears} years`, q.experienceText && `Experience: ${q.experienceText}`,
    q.minUgcCarePubs != null && `Minimum publications: ${q.minUgcCarePubs}`, j.payScale.cpcBand && `Pay: ${j.payScale.cpcBand}`,
    j.applicationDeadline && `Last date: ${j.applicationDeadline}`, j.description && `Description: ${j.description}`,
    j.responsibilities.length && `Responsibilities: ${j.responsibilities.join('; ')}`, detailsSearchText(j.details) && `Advertisement text: ${detailsSearchText(j.details)}`,
  ].filter(Boolean) as string[];
  return L.join('\n').slice(0, 8000);
}

const sArr = { type: 'array', items: { type: 'string' } };

// ------------------------------------------------------------------ 1. cover letter

export interface Letter { date: string; recipient: string[]; subject: string; reference: string; salutation: string; paragraphs: string[]; closing: string; signature: string[]; enclosures: string[] }
const LETTER_TOOL = {
  name: 'write_letter', description: 'Return the cover letter.',
  input_schema: { type: 'object', properties: {
    recipient: { ...sArr, description: 'Address lines: "To", the designation of the recipient (e.g. "The Registrar" or "The Principal"), the institution, the city. Use only what the advertisement gives.' },
    subject: { type: 'string', description: 'e.g. "Application for the post of Assistant Professor in Computer Science and Engineering"' },
    reference: { type: 'string', description: 'e.g. "Advertisement No. 12/2026 dated …", or empty if not given' },
    salutation: { type: 'string', description: '"Respected Sir/Madam," unless a name is given' },
    paragraphs: { ...sArr, description: '3-5 paragraphs: interest in the post; qualifications (degrees, NET/SET, Ph.D.); teaching and research experience with real numbers; how they meet the advertisement; closing request for consideration' },
    closing: { type: 'string', description: 'e.g. "Yours faithfully,"' },
    signature: { ...sArr, description: 'Name, then phone and email if given' },
    enclosures: { ...sArr, description: 'Only documents the candidate mentioned or that the advertisement asks for, e.g. "Curriculum vitae"' },
  }, required: ['recipient', 'subject', 'salutation', 'paragraphs', 'closing', 'signature'] },
};

export async function writeCoverLetter(userId: string, ip: string, jobId: string, note: string): Promise<Ok<{ unit: Unit }> | Err> {
  const job = await jobById(jobId);
  if (!job) return fail('Vacancy not found.', 404);
  const g = await begin(userId, ip, 'cover_letter', { key: `job:${jobId}`, maxRuns: 4 });
  if (!g.ok) return g;
  const created = g.unit!.runs === 1;
  const r = await askTool<Partial<Letter>>('cover_letter', {
    role: 'writer', maxTokens: 2500, tool: LETTER_TOOL,
    system: `You write formal job-application cover letters for faculty posts in Indian colleges and universities, in the style selection committees expect (addressed "To, The Registrar / The Principal…", a "Sub:" line, "Respected Sir/Madam,", "Yours faithfully,"). Keep it to one page (about 300-380 words). ${TRUTH} Match the candidate's real qualifications to the advertisement; never claim a qualification, publication or year of experience that is not in the profile.`,
    messages: [{ role: 'user', content: `CANDIDATE PROFILE:\n${profileFacts(g.c.profile, g.c.me!)}\n\nADVERTISEMENT:\n${jobFacts(job)}${note ? `\n\nCANDIDATE'S NOTE (wishes for this letter, may contain extra true facts):\n${str(note, 1500)}` : ''}\n\nWrite the cover letter now.` }],
  });
  if (!r.ok) { await refundRun(userId, 'cover_letter', g.unit!.id, created); return r; }
  const d = r.data;
  const letter: Letter = {
    date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    recipient: strList(d.recipient, 8, 200), subject: str(d.subject, 300), reference: str(d.reference, 300), salutation: str(d.salutation, 80) || 'Respected Sir/Madam,',
    paragraphs: strList(d.paragraphs, 8, 2000), closing: str(d.closing, 60) || 'Yours faithfully,', signature: strList(d.signature, 5, 200), enclosures: strList(d.enclosures, 8, 200),
  };
  const unit = await saveUnit(userId, g.unit!.id, u => { u.data = { ...u.data, jobId, jobTitle: job.title, institute: job.instituteName, letter, note: str(note, 1500) }; });
  return { ok: true, unit: unit! };
}

export async function saveLetter(userId: string, unitId: string, raw: unknown): Promise<Ok<{ unit: Unit }> | Err> {
  const u = await getUnit(userId, unitId, 'cover_letter');
  if (!u?.data.letter) return fail('Letter not found.', 404);
  const d = (raw || {}) as Partial<Letter>;
  const old = u.data.letter as Letter;
  const letter: Letter = { ...old, recipient: strList(d.recipient ?? old.recipient, 8, 200), subject: str(d.subject ?? old.subject, 300), reference: str(d.reference ?? old.reference, 300), salutation: str(d.salutation ?? old.salutation, 80), paragraphs: strList(d.paragraphs ?? old.paragraphs, 10, 3000), closing: str(d.closing ?? old.closing, 60), signature: strList(d.signature ?? old.signature, 5, 200), enclosures: strList(d.enclosures ?? old.enclosures, 8, 200) };
  const unit = await saveUnit(userId, unitId, x => { x.data = { ...x.data, letter }; });
  return { ok: true, unit: unit! };
}

// ------------------------------------------------------------------ 2. mock interview

export interface MockQ { q: string; area: string; lookFor: string; answer: string; score?: number; feedback?: string; better?: string }
export interface MockSetup { post: string; subject: string; institution: string; jobId: string; level: string }
const Q_TOOL = {
  name: 'ask_questions', description: 'Return the interview questions.',
  input_schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: {
    q: { type: 'string' }, area: { type: 'string', enum: ['Subject knowledge', 'Teaching', 'Research', 'Institution and policy', 'Administration and outreach', 'Personal'] },
    lookFor: { type: 'string', description: 'What a strong answer covers (for the feedback later)' },
  }, required: ['q', 'area', 'lookFor'] } } }, required: ['questions'] },
};
const EVAL_TOOL = {
  name: 'score_answers', description: 'Score each answer and give feedback.',
  input_schema: { type: 'object', properties: {
    answers: { type: 'array', items: { type: 'object', properties: { index: { type: 'number' }, score: { type: 'number', description: '0-10' }, feedback: { type: 'string', description: '2-3 sentences: what was good and what was missing' }, better: { type: 'string', description: 'Key points a stronger answer would include (do not invent facts about the candidate)' } }, required: ['index', 'score', 'feedback'] } },
    overall: { type: 'string', description: '3-4 sentence summary' }, strengths: sArr, improve: sArr,
  }, required: ['answers', 'overall', 'strengths', 'improve'] },
};
const LECTURE_TOOL = {
  name: 'review_lecture', description: 'Review a 10-minute demo lecture plan.',
  input_schema: { type: 'object', properties: {
    scores: { type: 'array', items: { type: 'object', properties: { criterion: { type: 'string', enum: ['Clarity of objectives', 'Structure and timing', 'Subject accuracy', 'Student engagement', 'Use of examples and board/slides', 'Assessment and summary'] }, score: { type: 'number', description: '0-10' }, comment: { type: 'string' } }, required: ['criterion', 'score', 'comment'] } },
    overall: { type: 'string' }, fixes: { ...sArr, description: 'Concrete changes, most important first' }, timing: { type: 'string', description: 'Whether it fits 10 minutes, and how to adjust' },
  }, required: ['scores', 'overall', 'fixes', 'timing'] },
};

export async function startMock(userId: string, ip: string, raw: Partial<MockSetup>): Promise<Ok<{ unit: Unit }> | Err> {
  const job = raw.jobId ? await jobById(str(raw.jobId, 80)) : null;
  const setup: MockSetup = { post: str(raw.post, 120) || job?.designation || job?.title || 'Assistant Professor', subject: str(raw.subject, 160) || job?.department || '', institution: str(raw.institution, 160) || job?.instituteType || '', jobId: job?.id || '', level: str(raw.level, 40) || 'Assistant Professor' };
  if (!setup.subject) return fail('Enter your subject or department.');
  const g = await begin(userId, ip, 'mock_interview', { key: `mock:${Date.now()}`, newUnit: true, days: 7 });
  if (!g.ok) return g;
  const r = await askTool<{ questions?: { q?: string; area?: string; lookFor?: string }[] }>('mock_interview', {
    role: 'writer', maxTokens: 2500, tool: Q_TOOL,
    system: `You are a selection committee (Vice-Chancellor's nominee, Head of Department, two subject experts) interviewing for a faculty post in India. Ask 8 questions a real committee would ask for this subject and post: about 3 on subject knowledge at the right depth, 2 on teaching (pedagogy, outcome-based education, handling a class), 1-2 on research and publications (based on the candidate's real profile where given), 1 on the institution, NEP 2020, accreditation or administration, and 1 personal. Questions must be specific, not generic. ${TRUTH}`,
    messages: [{ role: 'user', content: `POST: ${setup.post}\nSUBJECT: ${setup.subject}\nINSTITUTION TYPE: ${setup.institution || 'not given'}\n${job ? `ADVERTISEMENT:\n${jobFacts(job)}\n` : ''}\nCANDIDATE PROFILE:\n${profileFacts(g.c.profile, g.c.me!)}\n\nAsk the questions now.` }],
  });
  if (!r.ok) { await refundRun(userId, 'mock_interview', g.unit!.id, true); return r; }
  const questions: MockQ[] = (r.data.questions || []).slice(0, 10).map(x => ({ q: str(x.q, 600), area: str(x.area, 60), lookFor: str(x.lookFor, 600), answer: '' })).filter(x => x.q);
  if (!questions.length) { await refundRun(userId, 'mock_interview', g.unit!.id, true); return fail('The AI could not prepare questions. Please try again.', 502); }
  const unit = await saveUnit(userId, g.unit!.id, u => { u.data = { setup, questions, finished: false }; });
  return { ok: true, unit: unit! };
}

export async function answerMock(userId: string, unitId: string, index: number, answer: string): Promise<Ok<{ unit: Unit }> | Err> {
  const u = await getUnit(userId, unitId, 'mock_interview');
  if (!u) return fail('Interview not found.', 404);
  if (u.expiresAt < new Date().toISOString()) return fail('This interview has ended.', 403);
  if (u.data.finished) return fail('This interview is already scored.');
  const qs = u.data.questions as MockQ[];
  if (!qs[index]) return fail('Question not found.');
  const unit = await saveUnit(userId, unitId, x => { (x.data.questions as MockQ[])[index].answer = str(answer, 4000); });
  return { ok: true, unit: unit! };
}

export async function finishMock(userId: string, unitId: string): Promise<Ok<{ unit: Unit }> | Err> {
  const u = await getUnit(userId, unitId, 'mock_interview');
  if (!u) return fail('Interview not found.', 404);
  if (u.data.finished) return { ok: true, unit: u };
  const qs = u.data.questions as MockQ[];
  if (qs.filter(q => q.answer.trim()).length < 3) return fail('Answer at least three questions before scoring.');
  const setup = u.data.setup as MockSetup;
  const r = await askTool<{ answers?: { index?: number; score?: number; feedback?: string; better?: string }[]; overall?: string; strengths?: string[]; improve?: string[] }>('mock_interview', {
    role: 'improver', maxTokens: 4000, tool: EVAL_TOOL,
    system: `You are an experienced selection-committee member for faculty posts in India. Score each answer from 0 to 10 for accuracy, depth, structure and relevance for a ${setup.post} in ${setup.subject}. Unanswered questions score 0 with a short note. Be fair, specific and encouraging; point out factual errors plainly. ${TRUTH}`,
    messages: [{ role: 'user', content: qs.map((q, i) => `Q${i} (${q.area}): ${q.q}\nWhat a strong answer covers: ${q.lookFor}\nCANDIDATE'S ANSWER: ${q.answer || '(not answered)'}`).join('\n\n') }],
  });
  if (!r.ok) return r;
  const unit = await saveUnit(userId, unitId, x => {
    const list = x.data.questions as MockQ[];
    for (const a of r.data.answers || []) {
      const i = Number(a.index);
      if (!list[i]) continue;
      list[i].score = Math.max(0, Math.min(10, Math.round(Number(a.score) || 0)));
      list[i].feedback = str(a.feedback, 1200); list[i].better = str(a.better, 1500);
    }
    const scored = list.map(q => q.score ?? 0);
    x.data.total = Math.round((scored.reduce((s, n) => s + n, 0) / (list.length * 10)) * 100);
    const ans = list.filter(q => q.answer.trim());
    x.data.answered = ans.length;
    x.data.answeredPct = ans.length ? Math.round((ans.reduce((s, q) => s + (q.score ?? 0), 0) / (ans.length * 10)) * 100) : 0;
    x.data.overall = str(r.data.overall, 1500); x.data.strengths = strList(r.data.strengths, 6); x.data.improve = strList(r.data.improve, 6);
    x.data.finished = true; x.runs++;
  });
  return { ok: true, unit: unit! };
}

export async function reviewLecture(userId: string, unitId: string, topic: string, plan: string): Promise<Ok<{ unit: Unit }> | Err> {
  const u = await getUnit(userId, unitId, 'mock_interview');
  if (!u) return fail('Interview not found.', 404);
  if (u.expiresAt < new Date().toISOString()) return fail('This interview has ended.', 403);
  if (u.data.lecture) return fail('This session’s demo-lecture review is already used.');
  const t = str(topic, 200), p = str(plan, 8000);
  if (!t || p.length < 150) return fail('Give the topic and your lesson plan or script (at least a few lines).');
  const setup = u.data.setup as MockSetup;
  const r = await askTool<{ scores?: { criterion?: string; score?: number; comment?: string }[]; overall?: string; fixes?: string[]; timing?: string }>('mock_interview', {
    role: 'improver', maxTokens: 2500, tool: LECTURE_TOOL,
    system: `You review 10-minute demo lectures given by candidates for faculty posts in Indian colleges and universities (${setup.subject}). Judge the plan as an expert committee would, criterion by criterion, and say exactly what to change. Point out subject errors. ${TRUTH}`,
    messages: [{ role: 'user', content: `TOPIC: ${t}\nPOST: ${setup.post}\nLESSON PLAN OR SCRIPT:\n${p}` }],
  });
  if (!r.ok) return r;
  const lecture = { topic: t, plan: p, scores: (r.data.scores || []).map(s => ({ criterion: str(s.criterion, 80), score: Math.max(0, Math.min(10, Math.round(Number(s.score) || 0))), comment: str(s.comment, 800) })).slice(0, 8), overall: str(r.data.overall, 1500), fixes: strList(r.data.fixes, 8), timing: str(r.data.timing, 600) };
  const unit = await saveUnit(userId, unitId, x => { x.data.lecture = lecture; x.runs++; });
  return { ok: true, unit: unit! };
}

// ------------------------------------------------------------------ 4. research statement and teaching philosophy

const ST_INTERVIEW = `You interview a faculty candidate in India to write two one-page documents: a RESEARCH STATEMENT (past work and results, current focus, 3-5 year plan, funding and collaboration, how it fits the department) and a TEACHING PHILOSOPHY (beliefs about learning, methods used, outcome-based education, examples from their classes, inclusion, assessment, growth).
Ask at most two short questions per message, in simple English, no markdown. Use the profile; ask only for what is missing: research problems and findings, methods, future plans, funding/collaborations, courses taught, a classroom example, how they assess and improve. Never suggest facts. When you have enough (or they want to finish), say so in one sentence, tell them to press "Write my statements", and end with the tag [READY].`;
const ST_TOOL = {
  name: 'write_statements', description: 'Return both statements.',
  input_schema: { type: 'object', properties: {
    research: { type: 'object', properties: { title: { type: 'string' }, sections: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, paragraphs: sArr }, required: ['heading', 'paragraphs'] } } }, required: ['sections'] },
    teaching: { type: 'object', properties: { title: { type: 'string' }, sections: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, paragraphs: sArr }, required: ['heading', 'paragraphs'] } } }, required: ['sections'] },
  }, required: ['research', 'teaching'] },
};
export interface StDoc { title: string; sections: { heading: string; paragraphs: string[] }[] }

export async function startStatements(userId: string, ip: string): Promise<Ok<{ unit: Unit }> | Err> {
  const g = await begin(userId, ip, 'statements', { key: `st:${Date.now()}`, newUnit: true, days: 7 });
  if (!g.ok) return g;
  const name = g.c.profile?.name || g.c.me!.name;
  const unit = await saveUnit(userId, g.unit!.id, u => { u.runs = 0; u.data = { messages: [{ role: 'assistant', content: `Hello ${name}! I will ask a few questions and then write your research statement and teaching philosophy, one page each, from your own facts. I already have your AcadeXMatch profile.\n\nFirst: which post and subject are these for, and what is the main research problem you work on?` }], ready: false }; });
  return { ok: true, unit: unit! };
}

export async function chatStatements(userId: string, unitId: string, text: string): Promise<Ok<{ unit: Unit }> | Err> {
  const u = await getUnit(userId, unitId, 'statements');
  if (!u) return fail('Session not found.', 404);
  if (u.expiresAt < new Date().toISOString()) return fail('This session has ended.', 403);
  const msg = str(text, 2000);
  if (!msg) return fail('Type your answer first.');
  const msgs = u.data.messages as { role: 'user' | 'assistant'; content: string }[];
  if (msgs.filter(m => m.role === 'user').length >= 30) return fail('This session has reached its message limit. Press "Write my statements".', 429);
  const { context } = await import('../aiTools');
  const c = await context(userId);
  let reply;
  try {
    reply = await ask('statements', { role: 'chat', maxTokens: 500, system: ST_INTERVIEW, messages: [{ role: 'user', content: `Candidate profile:\n${profileFacts(c.profile, c.me!)}\n\nStart.` }, ...msgs.slice(-30), { role: 'user', content: msg }] });
  } catch (e) { return fail((e as Error).message, (e as AiError).status || 502); }
  const ready = /\[READY\]/i.test(reply.text);
  const answer = reply.text.replace(/\s*\[READY\]\s*/gi, ' ').trim() || 'Thank you. Anything else?';
  const unit = await saveUnit(userId, unitId, x => { (x.data.messages as unknown[]).push({ role: 'user', content: msg }, { role: 'assistant', content: answer }); x.data.ready = !!x.data.ready || ready; });
  return { ok: true, unit: unit! };
}

const cleanDoc = (d: unknown, fallback: string): StDoc => {
  const x = (d || {}) as { title?: unknown; sections?: { heading?: unknown; paragraphs?: unknown }[] };
  return { title: str(x.title, 160) || fallback, sections: (Array.isArray(x.sections) ? x.sections : []).slice(0, 8).map(s => ({ heading: str(s.heading, 120), paragraphs: strList(s.paragraphs, 6, 2500) })).filter(s => s.paragraphs.length) };
};

export async function writeStatements(userId: string, unitId: string): Promise<Ok<{ unit: Unit }> | Err> {
  const u = await getUnit(userId, unitId, 'statements');
  if (!u) return fail('Session not found.', 404);
  if (u.expiresAt < new Date().toISOString()) return fail('This session has ended.', 403);
  if (u.runs >= 3) return fail('This session has used its 3 drafts. Edit the text below.', 429);
  const msgs = u.data.messages as { role: string; content: string }[];
  if (msgs.filter(m => m.role === 'user').length < 2) return fail('Answer a few questions first.');
  const { context } = await import('../aiTools');
  const c = await context(userId);
  const r = await askTool<{ research?: unknown; teaching?: unknown }>('statements', {
    role: 'writer', maxTokens: 5000, tool: ST_TOOL, timeoutMs: 120_000,
    system: `You write one-page academic documents for faculty applications in India: a research statement and a teaching philosophy statement, each about 450-600 words in 3-5 headed sections, first person, confident but modest, concrete examples from the candidate's own answers. ${TRUTH}`,
    messages: [{ role: 'user', content: `PROFILE:\n${profileFacts(c.profile, c.me!)}\n\nINTERVIEW:\n${msgs.map(m => `${m.role === 'user' ? 'CANDIDATE' : 'INTERVIEWER'}: ${m.content}`).join('\n\n')}\n\nWrite both statements now.` }],
  });
  if (!r.ok) return r;
  const unit = await saveUnit(userId, unitId, x => { x.runs++; x.data.research = cleanDoc(r.data.research, 'Research Statement'); x.data.teaching = cleanDoc(r.data.teaching, 'Teaching Philosophy'); });
  return { ok: true, unit: unit! };
}

export async function saveStatements(userId: string, unitId: string, research: unknown, teaching: unknown): Promise<Ok<{ unit: Unit }> | Err> {
  const u = await getUnit(userId, unitId, 'statements');
  if (!u) return fail('Session not found.', 404);
  const unit = await saveUnit(userId, unitId, x => { if (research) x.data.research = cleanDoc(research, 'Research Statement'); if (teaching) x.data.teaching = cleanDoc(teaching, 'Teaching Philosophy'); });
  return { ok: true, unit: unit! };
}

// ------------------------------------------------------------------ 5. research summary from ORCID

const SUMMARY_TOOL = {
  name: 'summarise', description: 'Return the research summary and short profiles.',
  input_schema: { type: 'object', properties: {
    threeLines: { type: 'string', description: 'Exactly three sentences on the research areas, methods and main contributions' },
    profile: { type: 'string', description: '80-120 word third-person profile for applications and conference bios' },
    linkedin: { type: 'string', description: '120-180 word first-person LinkedIn "About" text' },
    keywords: { ...sArr, description: '5-10 research keywords' },
  }, required: ['threeLines', 'profile', 'linkedin', 'keywords'] },
};

export async function paperProfile(userId: string, ip: string, orcidRaw: string) {
  const orcid = parseOrcid(orcidRaw);
  if (!orcid) return fail('Enter a valid ORCID iD, e.g. 0000-0002-1825-0097.');
  let p;
  try { p = await researchProfile(orcid); } catch { return fail('ORCID could not be reached just now. Please try again.', 502); }
  if (!p || !p.works.length) return fail('This ORCID record has no public works yet.', 404);
  const g = await begin(userId, ip, 'paper_profile');
  if (!g.ok) return g;
  const works = p.works.slice(0, 60).map(w => `- ${w.title}${w.venue ? ` — ${w.venue}` : ''}${w.year ? ` (${w.year})` : ''}${w.citations != null ? `, ${w.citations} citations` : ''}`).join('\n');
  const r = await askTool<{ threeLines?: string; profile?: string; linkedin?: string; keywords?: string[] }>('paper_profile', {
    role: 'writer', maxTokens: 1500, tool: SUMMARY_TOOL,
    system: `You summarise a researcher's work from their publication list for Indian academic applications. ${TRUTH} Base the summary only on the titles, venues and details given; do not claim results that the titles do not show.`,
    messages: [{ role: 'user', content: `NAME: ${p.name || 'not given'}\nAFFILIATION: ${p.affiliations[0] ? `${p.affiliations[0].role} ${p.affiliations[0].org}` : 'not given'}\nBIOGRAPHY ON ORCID: ${p.biography || 'none'}\nKEYWORDS ON ORCID: ${p.keywords.join(', ') || 'none'}\nMETRICS: ${p.metrics.works} works, ${p.metrics.citations} citations (OpenAlex), h-index ${p.metrics.hIndex}\nWORKS:\n${works}` }],
  });
  if (!r.ok) { await refundRun(userId, 'paper_profile'); return r; }
  const journals = new Map<string, { venue: string; count: number }>();
  for (const w of p.works) if (w.venue && /journal|article/i.test(w.type || 'journal')) { const k = w.venue.toLowerCase(); journals.set(k, { venue: w.venue, count: (journals.get(k)?.count || 0) + 1 }); }
  const lists = await journalListsInfo();
  const check = await Promise.all([...journals.values()].sort((a, b) => b.count - a.count).slice(0, 60).map(async j => ({ ...j, ...(await checkJournal(j.venue)) })));
  return { ok: true as const, orcid, name: p.name, metrics: p.metrics, summary: { threeLines: str(r.data.threeLines, 1200), profile: str(r.data.profile, 1500), linkedin: str(r.data.linkedin, 2000), keywords: strList(r.data.keywords, 10, 60) }, journals: check, lists };
}

// ------------------------------------------------------------------ 6. job alerts in plain words

export async function parseAlertText(userId: string, ip: string, text: string, options: { states: string[]; designations: string[]; instituteTypes: string[]; categories: string[] }) {
  const t = str(text, 600);
  if (t.length < 5) return fail('Describe the posts you want, e.g. “Assistant Professor CSE posts in Tamil Nadu or Kerala”.');
  const g = await begin(userId, ip, 'smart_alert');
  if (!g.ok) return g;
  const tool = {
    name: 'make_alerts', description: 'Turn the request into job alerts.',
    input_schema: { type: 'object', properties: {
      alerts: { type: 'array', items: { type: 'object', properties: {
        name: { type: 'string', description: 'Short name, e.g. "CSE Assistant Professor – Kerala"' },
        keywords: { ...sArr, description: 'Subjects or departments to match, with common variants (e.g. "Computer Science", "CSE", "Computer Science and Engineering")' },
        state: { type: 'string', enum: ['', ...options.states], description: 'One state per alert; make one alert per state requested' },
        designation: { type: 'string', enum: ['', ...options.designations] },
        instituteType: { type: 'string', enum: ['', ...options.instituteTypes] },
        reservationCategory: { type: 'string', enum: ['', ...options.categories] },
        netSletOnly: { type: 'boolean' }, phdOnly: { type: 'boolean' },
        frequency: { type: 'string', enum: ['instant', 'daily', 'weekly'] },
      }, required: ['name', 'keywords', 'frequency'] } },
      notSupported: { ...sArr, description: 'Parts of the request that cannot be filtered (e.g. "no bond", "government-aided" when no matching type exists), in the user\'s words' },
    }, required: ['alerts', 'notSupported'] },
  };
  const r = await askTool<{ alerts?: Record<string, unknown>[]; notSupported?: string[] }>('smart_alert', {
    role: 'chat', maxTokens: 1500, tool,
    system: 'You turn a faculty job seeker\'s plain request into job-alert filters for an Indian academic job site. Use only the allowed values; leave a field empty when the request does not say it. One alert per state. Default frequency "daily" unless they ask otherwise. List anything that the filters cannot express in notSupported rather than guessing.',
    messages: [{ role: 'user', content: t }],
  });
  if (!r.ok) { await refundRun(userId, 'smart_alert'); return r; }
  const pick = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : '');
  const alerts = (r.data.alerts || []).slice(0, 5).map(a => ({
    name: str(a.name, 80) || 'My job alert', keywords: strList(a.keywords, 10, 60),
    state: pick(a.state, options.states), designation: pick(a.designation, options.designations), instituteType: pick(a.instituteType, options.instituteTypes), reservationCategory: pick(a.reservationCategory, options.categories),
    netSletOnly: a.netSletOnly === true, phdOnly: a.phdOnly === true, frequency: (['instant', 'daily', 'weekly'] as const).find(f => f === a.frequency) || 'daily',
  })).filter(a => a.keywords.length);
  if (!alerts.length) return fail('Please name at least one subject or department, e.g. “Physics” or “Computer Science”.');
  return { ok: true as const, alerts, notSupported: strList(r.data.notSupported, 8, 120) };
}
