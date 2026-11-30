/* AI resume builder end to end, with the Claude API mocked: npx tsx tests/ai-resume.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

type Call = { model: string; system: string; messages: { role: string; content: string }[]; tools?: { name: string }[] };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-airesume-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  delete process.env.AI_RESUME;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS } = await import('../lib/storage');
  const now = new Date();
  const paid = (id: string, extra: Record<string, unknown> = {}) => ({ id, userId: 'cand1', userName: 'Priya Raman', userEmail: 'priya@example.com', product: 'ai_resume', amount: 499, currency: 'INR', months: 0, status: 'paid', razorpayOrderId: `order_${id}`, createdAt: now.toISOString(), paidAt: now.toISOString(), ...extra });
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [
      { id: 'cand1', role: 'candidate', name: 'Priya Raman', email: 'priya@example.com', emailVerified: true, createdAt: '2026-11-01' },
      { id: 'cand2', role: 'candidate', name: 'No Pay', email: 'nopay@example.com', emailVerified: true, createdAt: '2026-11-01' },
      { id: 'inst1', role: 'institute_admin', name: 'HR', email: 'hr@example.com', emailVerified: true, createdAt: '2026-11-01' },
      { id: 'admin1', role: 'super_admin', name: 'Admin', email: 'info@acadexmatch.com', emailVerified: true, createdAt: '2026-11-01' },
    ],
    [STORAGE_KEYS.CANDIDATE_PROFILES]: { cand1: { userId: 'cand1', name: 'Priya Raman', email: 'priya@example.com', phone: '+91 98400 00000', currentDesignation: 'Assistant Professor', currentInstitute: 'ABC College of Engineering', highestDegree: 'Ph.D.', skills: ['Python', 'Machine Learning'], education: [], experience: [], publications: [] } },
    [STORAGE_KEYS.PAYMENTS]: [paid('pay1'), paid('pay2', { status: 'created', paidAt: undefined }), paid('pay3', { refundedAmount: 499 })],
  }));

  // ---- mock Anthropic
  const calls: Call[] = [];
  let improverScoreUp = true;
  const resume = (strong: boolean) => ({
    fullName: 'Priya Raman', headline: 'Assistant Professor, Computer Science and Engineering', email: 'priya@example.com', phone: '+91 98400 00000', location: 'Chennai, Tamil Nadu', links: ['https://orcid.org/0000-0002-1825-0097'],
    summary: strong ? 'Assistant Professor in Computer Science and Engineering with 6 years of teaching and research in machine learning. Taught data structures and machine learning to over 400 undergraduates. Published 5 papers in Scopus-indexed journals.' : 'Hard-working teacher.',
    experience: [{ title: 'Assistant Professor', organization: 'ABC College of Engineering', location: 'Chennai', start: 'Jun 2019', end: 'Present', bullets: strong ? ['Taught Data Structures and Machine Learning to 400+ B.E. students with a 92% pass rate', 'Published 5 papers in Scopus-indexed journals on graph neural networks', 'Coordinated the department NBA documentation for 2 cycles'] : ['Responsible for teaching'] }],
    education: [{ degree: 'Ph.D. Computer Science', institution: 'Anna University', year: '2023' }, { degree: 'M.E. Computer Science and Engineering', institution: 'Anna University', year: '2018', score: '8.6 CGPA' }],
    skills: ['Python', 'Machine Learning', 'Graph Neural Networks', 'PyTorch'], certifications: ['NPTEL Deep Learning (Elite)'],
    publications: strong ? ['P. Raman, "Graph neural networks for brain connectomes," IEEE Access, 2024, doi:10.1109/ACCESS.2024.1234567.'] : [],
    teaching: ['Data Structures', 'Machine Learning'], languages: ['English', 'Tamil'],
  });
  globalThis.fetch = (async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
    assert(String(url).endsWith('/v1/messages'), `only the Anthropic API is called (${url})`);
    assert.equal(init?.headers?.['x-api-key'], 'test-key');
    const body = JSON.parse(String(init?.body || '{}')) as Call;
    calls.push(body);
    const usage = { input_tokens: 100, output_tokens: 50 };
    const tool = body.tools?.[0]?.name;
    if (tool === 'write_resume') return new Response(JSON.stringify({ model: body.model, usage, content: [{ type: 'tool_use', name: tool, input: { template: 'academic', resume: resume(false) } }] }));
    if (tool === 'improve_resume') return new Response(JSON.stringify({ model: body.model, usage, content: [{ type: 'tool_use', name: tool, input: { resume: resume(improverScoreUp), changes: ['Rewrote the summary with real figures', 'Started bullets with action verbs'], questions: ['How many students did you guide in projects?'] } }] }));
    const turns = body.messages.filter(m => m.role === 'user').length;
    return new Response(JSON.stringify({ model: body.model, usage, content: [{ type: 'text', text: turns >= 3 ? 'Thank you, I have enough. Press "Build my resume". [READY]\n[TOPICS: role, experience, education, teaching, nonsense]' : 'Which subjects have you taught, and for how many years? [TOPICS: role]' }] }));
  }) as typeof fetch;

  const ai = await import('../lib/server/aiResume');

  // ---- overview and gates
  const o = await ai.overview('cand1');
  assert('credits' in o && o.credits === 1, 'only the paid, unrefunded payment is a credit');
  assert('available' in o && o.available);
  const o2 = await ai.overview('inst1');
  assert('available' in o2 && !o2.available, 'not for institution accounts');
  const none = await ai.startSession('cand2');
  assert(!none.ok && none.status === 402, 'must pay first');
  assert(!(await ai.startSession('inst1')).ok);

  // ---- 1. chat interview
  const st = await ai.startSession('cand1');
  assert(st.ok);
  const id = st.session.id;
  assert.match(st.session.messages[0].content, /Hello Priya Raman/);
  assert(!(await ai.startSession('cand1')).ok, 'one payment = one session');
  assert(!(await ai.chat('cand1', id, '   ')).ok, 'empty answer refused');
  assert(!(await ai.chat('cand1', id, 'x'.repeat(2001))).ok, 'long answer refused');
  let r = await ai.chat('cand1', id, 'Assistant Professor, CSE at a government college');
  assert(r.ok && r.session.messages.length === 3 && !r.session.ready);
  assert.equal(calls[0].model, 'claude-haiku-5-5');
  assert.match(calls[0].messages[0].content, /Current institution: ABC College of Engineering/, 'interviewer sees the profile');
  await ai.setJob('cand1', id, 'Assistant Professor in CSE. Ph.D. and NET required. Machine learning, Python, deep learning, graph neural networks, teaching experience of 2 years.');
  r = await ai.chat('cand1', id, 'Data structures and ML, 6 years');
  r = await ai.chat('cand1', id, 'That is all');
  assert(r.ok && r.session.ready, '[READY] marks the interview done');
  assert(!r.session.messages.some(m => /\[(READY|TOPICS)/.test(m.content)), 'tags removed from the visible reply');
  assert.deepEqual(r.session.topics, ['role', 'experience', 'education', 'teaching'], 'covered topics, unknown ones dropped');
  assert.deepEqual(ai.parseTopics('x [TOPICS: Skills; links]'), ['skills', 'links']);
  assert.equal(ai.stripTags('Done. [READY] [TOPICS: role]'), 'Done.');
  assert.match(calls.at(-1)!.system, /\[TOPICS:/);

  // ---- start from an uploaded CV
  const bad = await ai.setCv('cand1', id, { name: 'cv.txt', bytes: Buffer.from('too short') });
  assert(!bad.ok, 'empty CV refused');
  const cvText = 'PRIYA RAMAN\nAssistant Professor, ABC College of Engineering, Chennai (Jun 2019 – Present)\nTaught Data Structures to 400 students. Published 5 Scopus papers on graph neural networks.\nPh.D. Anna University 2023. M.E. CSE Anna University 2018, 8.6 CGPA.\nSkills: Python, PyTorch, Machine Learning.';
  const cv = await ai.setCv('cand1', id, { name: 'Priya CV.txt', bytes: Buffer.from(cvText) });
  assert(cv.ok, !cv.ok ? cv.error : '');
  assert.match(cv.session.messages.at(-1)!.content, /read your CV \(Priya CV.txt\)/);
  assert.equal(ai.publicSession(cv.session).cvName, 'Priya CV.txt');
  assert.match(calls.at(-1)!.messages[0].content, /Target job description:/);

  // ---- 2. writer
  const b = await ai.build('cand1', id);
  assert(b.ok, !b.ok ? b.error : '');
  assert.equal(calls.at(-1)!.model, 'claude-sonnet-5-5');
  assert.match(calls.at(-1)!.system, /Never invent/);
  assert.match(calls.at(-1)!.messages[0].content, /UPLOADED CV \(Priya CV.txt\)[\s\S]*400 students/, 'writer sees the CV');
  const { getDraft } = await import('../lib/server/resumes');
  const d1 = (await getDraft('cand1', b.draftId))!;
  assert.equal(d1.template, 'academic');
  assert.equal(d1.data.fullName, 'Priya Raman');

  // ---- 3. separate improver, kept only when the ATS score rises
  const i1 = await ai.improve('cand1', id);
  assert(i1.ok, !i1.ok ? i1.error : '');
  assert.equal(calls.at(-1)!.model, 'claude-opus-5-5', 'a different, stronger model improves');
  assert.match(calls.at(-1)!.messages[0].content, /ATS REPORT:\nOverall ATS score: \d+\/100/);
  assert(i1.run.after > i1.run.before!, `score rose (${i1.run.before} → ${i1.run.after})`);
  assert(i1.run.kept);
  assert.deepEqual(i1.run.questions, ['How many students did you guide in projects?']);
  const d2 = (await getDraft('cand1', b.draftId))!;
  assert.match(d2.data.summary, /400 undergraduates/, 'improved draft saved');
  await ai.chat('cand1', id, 'More details');
  assert.match(calls.at(-1)!.messages[0].content, /resume editor needs these facts[\s\S]*guide in projects/, 'interviewer asks the editor\'s questions');
  const tpl = await ai.setTemplate('cand1', id, 'ats-classic');
  assert(tpl.ok && tpl.score > 0);
  assert.equal((await getDraft('cand1', b.draftId))!.template, 'ats-classic');
  assert(!(await ai.setTemplate('cand1', id, 'fancy')).ok);
  improverScoreUp = false;
  const i2 = await ai.improve('cand1', id);
  assert(i2.ok && !i2.run.kept, 'a worse rewrite is not kept');
  assert.match((await getDraft('cand1', b.draftId))!.data.summary, /400 undergraduates/, 'better version stays');

  // ---- downloads
  const { resumePdf } = await import('../lib/server/resumePdf');
  const { builderDocx } = await import('../lib/server/docx');
  const pdf = await resumePdf(d2.data, d2.template, 'Priya Raman');
  assert.equal(Buffer.from(pdf.subarray(0, 5)).toString(), '%PDF-');
  const docx = builderDocx(d2.data, d2.template);
  assert.equal(docx.subarray(0, 2).toString(), 'PK');

  // ---- limits and refund
  await ai.improve('cand1', id);
  const i4 = await ai.improve('cand1', id);
  assert(!i4.ok && i4.status === 429, 'three improvements per session');
  const pub = ai.publicSession((await ai.getSession('cand1', id) as { session: import('../lib/server/aiResume').AiSession }).session);
  assert(!('tokens' in pub) && !('paymentId' in pub), 'token counts and payment id not sent to the browser');

  // ---- administrator test session (no payment), not usable by anyone else
  const ao = await ai.overview('admin1');
  assert('adminTest' in ao && ao.adminTest && ao.available);
  const t1 = await ai.startSession('admin1');
  assert(t1.ok && ai.publicSession(t1.session).test, 'admin starts a free test session');
  assert((await ai.chat('admin1', t1.session.id, 'Professor of Physics')).ok);
  assert(!(await ai.chat('cand1', t1.session.id, 'hi')).ok, 'another user cannot use it');
  await ai.startSession('admin1'); await ai.startSession('admin1');
  const t4 = await ai.startSession('admin1');
  assert(!t4.ok && t4.status === 429, 'three test sessions a day');
  const o3 = await ai.overview('cand1');
  assert('credits' in o3 && o3.credits === 0 && o3.sessions[0].active);

  console.log('ai-resume: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
