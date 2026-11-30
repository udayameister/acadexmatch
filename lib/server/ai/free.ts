/*
 * Free AI tools: the NET/SET and funding assistant (answers only from the checked hub and calendar data, with the
 * source of every fact), course-outcome writer, and NBA / NAAC write-up drafts from CO–PO results.
 */
import { begin, askTool, refundRun, fail, str, strList, TRUTH } from '../aiTools';
import { getToolsData } from '../toolsData';
import { callStatus, fmtDate, noticeWhen, todayIst } from '@/lib/toolsData';
import { coVerb, BLOOM } from '@/lib/blooms';

const sArr = { type: 'array', items: { type: 'string' } };

// ------------------------------------------------------------------ 10. NET / SET and funding assistant

export async function examAssistant(userId: string | null, ip: string, question: string, scope: 'exams' | 'funding' | 'both') {
  const q = str(question, 500);
  if (q.length < 4) return fail('Type your question.');
  const g = await begin(userId, ip, 'exam_assistant');
  if (!g.ok) return g;
  const d = await getToolsData();
  const today = todayIst();
  const facts: { id: string; text: string; url: string; label: string }[] = [];
  if (scope !== 'funding') {
    for (const e of d.exams) facts.push({ id: `E:${e.id}`, label: `${e.name} official site`, url: e.site, text: `${e.name} (${e.full}) by ${e.body}; ${e.scope}; ${e.frequency}; qualifies for ${e.qualifies}.${e.syllabus ? ` Syllabus: ${e.syllabus}` : ''}` });
    for (const n of d.notices) facts.push({ id: `N:${n.id}`, label: n.title, url: n.link, text: `${n.title} — ${n.kind}, ${fmtDate(n.date)}${n.endDate ? ` to ${fmtDate(n.endDate)}` : ''} (${noticeWhen(n, today)}). ${n.note} Checked ${fmtDate(n.checked)}.` });
  }
  if (scope !== 'exams') {
    for (const c of d.calls) facts.push({ id: `C:${c.id}`, label: `${c.funder}: ${c.title}`, url: c.link, text: `${c.funder}: ${c.title} (${c.kind}). Status: ${callStatus(c, today)}. ${c.rolling ? 'Open through the year.' : `Deadline ${fmtDate(c.deadline)}.`}${c.opens ? ` Opens ${fmtDate(c.opens)}.` : ''} Who can apply: ${c.who || 'see notice'}. ${c.amount ? `Support: ${c.amount}.` : ''} ${c.notes} Checked ${fmtDate(c.checked)}.` });
  }
  const r = await askTool<{ answer?: string; sources?: string[]; found?: boolean }>('exam_assistant', {
    role: 'chat', maxTokens: 700,
    tool: { name: 'answer', description: 'Answer from the facts.', input_schema: { type: 'object', properties: { answer: { type: 'string', description: '2-6 sentences, plain words' }, sources: { ...sArr, description: 'ids of the facts used, e.g. "N:ugc-net-dec26-exam"' }, found: { type: 'boolean', description: 'false when the facts do not answer the question' } }, required: ['answer', 'sources', 'found'] } },
    system: `You answer questions from Indian researchers and faculty aspirants about NET/SET exams and research funding, using ONLY the FACTS below (today is ${fmtDate(today)}). If the facts do not answer it, say so plainly in one or two sentences and suggest checking the official site — never use outside knowledge, never guess dates, eligibility or amounts. When eligibility depends on details the person has not given, list exactly what the facts say and what they should check. Mention the "checked" date for dates.\n\nFACTS:\n${facts.map(f => `[${f.id}] ${f.text}`).join('\n')}`,
    messages: [{ role: 'user', content: q }],
  });
  if (!r.ok) { await refundRun(userId, 'exam_assistant'); return r; }
  const ids = new Set(strList(r.data.sources, 8, 120));
  return { ok: true as const, answer: str(r.data.answer, 2000), found: r.data.found !== false, sources: facts.filter(f => ids.has(f.id)).map(f => ({ label: f.label, url: f.url })) };
}

// ------------------------------------------------------------------ 11. course outcome writer

export async function writeCos(userId: string | null, ip: string, raw: { course?: string; level?: string; units?: string; count?: number; targetLevels?: string }) {
  const course = str(raw.course, 160), units = str(raw.units, 6000);
  if (!course || units.length < 20) return fail('Enter the course name and its units or syllabus topics.');
  const count = Math.max(3, Math.min(8, Math.round(Number(raw.count) || 5)));
  const g = await begin(userId, ip, 'co_helper');
  if (!g.ok) return g;
  const r = await askTool<{ cos?: { statement?: string; level?: string; units?: string }[] }>('co_helper', {
    role: 'writer', maxTokens: 1500,
    tool: { name: 'course_outcomes', description: 'Return the course outcomes.', input_schema: { type: 'object', properties: { cos: { type: 'array', items: { type: 'object', properties: { statement: { type: 'string', description: 'Starts with one measurable action verb at the chosen Bloom level, e.g. "Apply …", "Analyse …"; one sentence; no "understand" or "know"' }, level: { type: 'string', enum: BLOOM.map(b => b.code) }, units: { type: 'string', description: 'Which units it covers' } }, required: ['statement', 'level', 'units'] } } }, required: ['cos'] } },
    system: `You write course outcomes (COs) for outcome-based education in Indian universities (NBA / NAAC). Each CO: one measurable action verb from the revised Bloom's taxonomy at the right level, the content, and if useful the condition; cover all units; rise from lower to higher levels; ${raw.level === 'PG' ? 'postgraduate depth (mostly L3–L6)' : 'undergraduate depth (L2–L5)'}. ${TRUTH}`,
    messages: [{ role: 'user', content: `COURSE: ${course}\nLEVEL: ${raw.level === 'PG' ? 'Postgraduate' : 'Undergraduate'}\nNUMBER OF COs: ${count}\n${raw.targetLevels ? `PREFERRED BLOOM LEVELS: ${str(raw.targetLevels, 100)}\n` : ''}UNITS / SYLLABUS:\n${units}` }],
  });
  if (!r.ok) { await refundRun(userId, 'co_helper'); return r; }
  const cos = (r.data.cos || []).slice(0, count).map((c, i) => {
    const statement = str(c.statement, 400);
    const t = coVerb(statement);
    const claimed = BLOOM.find(b => b.code === c.level)?.level ?? null;
    return { code: `CO${i + 1}`, statement, units: str(c.units, 120), level: claimed, verbLevel: t.level, verb: t.verb, mismatch: claimed != null && t.level != null && t.level !== claimed };
  }).filter(c => c.statement);
  return { ok: true as const, cos };
}

// ------------------------------------------------------------------ 12. NBA / NAAC drafts

export interface AccInput {
  institution?: string; programme?: string; course?: string; year?: string;
  method?: string; cos?: { co: string; statement?: string; final: number | null; target: number; met: boolean | null }[];
  pos?: { code: string; title?: string; value: number | null }[]; actions?: string; extra?: string;
}

export async function accreditationDraft(userId: string | null, ip: string, raw: AccInput) {
  const cos = (Array.isArray(raw.cos) ? raw.cos : []).slice(0, 12).map(c => ({ co: str(c.co, 10), statement: str(c.statement, 300), final: typeof c.final === 'number' ? Math.round(c.final * 100) / 100 : null, target: Number(c.target) || 0, met: c.met === true ? true : c.met === false ? false : null }));
  if (!cos.length) return fail('Calculate the CO attainment first.');
  const pos = (Array.isArray(raw.pos) ? raw.pos : []).slice(0, 20).map(p => ({ code: str(p.code, 10), title: str(p.title, 120), value: typeof p.value === 'number' ? Math.round(p.value * 100) / 100 : null })).filter(p => p.value != null);
  const g = await begin(userId, ip, 'accreditation');
  if (!g.ok) return g;
  const data = [
    `Institution: ${str(raw.institution, 160) || 'not given'}`, `Programme: ${str(raw.programme, 160) || 'not given'}`, `Course: ${str(raw.course, 200) || 'not given'}`, `Academic year: ${str(raw.year, 20) || 'not given'}`,
    `Method used: ${str(raw.method, 1500) || 'not given'}`,
    'CO attainment (0–3):', ...cos.map(c => `${c.co}${c.statement ? ` "${c.statement}"` : ''}: ${c.final ?? '—'} (target ${c.target}; ${c.met == null ? 'n/a' : c.met ? 'met' : 'not met'})`),
    'PO/PSO attainment from this course (0–3):', ...pos.map(p => `${p.code}${p.title ? ` ${p.title}` : ''}: ${p.value}`),
    `Actions taken or planned (from the faculty): ${str(raw.actions, 2000) || 'none given'}`, `Other notes: ${str(raw.extra, 1500) || 'none'}`,
  ].join('\n');
  const r = await askTool<{ nba?: { heading?: string; text?: string }[]; naac?: { heading?: string; text?: string }[]; gaps?: string[] }>('accreditation', {
    role: 'writer', maxTokens: 2500,
    tool: { name: 'drafts', description: 'Return draft paragraphs.', input_schema: { type: 'object', properties: {
      nba: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string', description: 'e.g. "Criterion 3.2 — Attainment of course outcomes"' }, text: { type: 'string' } }, required: ['heading', 'text'] } },
      naac: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string', description: 'e.g. "Metric 2.6.2 — Attainment of POs and COs"' }, text: { type: 'string' } }, required: ['heading', 'text'] } },
      gaps: { ...sArr, description: 'What the faculty must still add (evidence, actions for COs below target, survey data)' },
    }, required: ['nba', 'naac', 'gaps'] } },
    system: `You draft accreditation write-ups for Indian programmes: NBA SAR Criterion 3 (course outcomes, CO–PO mapping, attainment) and NAAC Self-Study Report Criterion 2.6 (2.6.1 POs/COs communicated; 2.6.2 attainment evaluated). Formal, concise, third person, past tense for what was done. Quote the numbers exactly as given. For COs below target, refer only to the actions the faculty listed; if none are given, add a gap asking for them. ${TRUTH}`,
    messages: [{ role: 'user', content: data }],
  });
  if (!r.ok) { await refundRun(userId, 'accreditation'); return r; }
  const sec = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 6).map((x: { heading?: unknown; text?: unknown }) => ({ heading: str(x.heading, 160), text: str(x.text, 4000) })).filter(x => x.text);
  return { ok: true as const, nba: sec(r.data.nba), naac: sec(r.data.naac), gaps: strList(r.data.gaps, 8, 300) };
}
