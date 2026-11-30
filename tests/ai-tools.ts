/* AI features (cover letter, mock interview, statements, ORCID summary, smart alerts, ad writer, shortlisting,
 * interview questions, exam assistant, CO writer, NBA/NAAC drafts) with Claude, ORCID and OpenAlex mocked:
 * npx tsx tests/ai-tools.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

type Body = { model: string; system: string; messages: { role: string; content: string }[]; tools?: { name: string; input_schema: { properties: Record<string, { enum?: string[] }> } }[] };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-aitools-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.ORCID_API_BASE = 'https://orcid.test/v3.0';
  process.env.OPENALEX_API_BASE = 'https://openalex.test';
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS, DEFAULT_PLAN_SETTINGS } = await import('../lib/storage');
  const now = new Date().toISOString();
  const profile = (id: string, extra: Record<string, unknown> = {}) => ({
    id: `p-${id}`, userId: id, name: id === 'cand1' ? 'Priya Raman' : 'Arun Kumar', email: `${id}@example.com`, phone: '+91 90000 00000', location: { city: 'Chennai', state: 'Tamil Nadu' },
    currentDesignation: 'Assistant Professor', currentInstitute: 'ABC College', highestDegree: 'Ph.D.',
    netSletStatus: { isQualified: true, examType: 'UGC-NET (LS)', qualifiedYear: 2016 }, phdStatus: { isCompleted: true, isUgc2009_2016Compliant: true, thesisTitle: 'Graph neural networks for brain connectomes' },
    education: [{ id: 'e1', degree: 'B.E.', field: 'CSE', institute: 'Anna University', year: 2012, gradePercentage: '78%' }, { id: 'e2', degree: 'M.E.', field: 'CSE', institute: 'Anna University', year: 2014, gradePercentage: '8.4 CGPA' }],
    experience: [{ id: 'x1', designation: 'Assistant Professor', instituteOrCompany: 'ABC College', department: 'CSE', startDate: '2018-06', endDate: 'Present', isCurrent: true, type: 'Teaching' }],
    publications: [1, 2, 3].map(n => ({ id: `pb${n}`, title: `GNN paper ${n}`, journalOrConference: 'IEEE Access', year: 2020 + n, ugcCareListed: true, scopusIndexed: true, sciScieIndexed: false, authors: 'P. Raman', type: 'Journal' })),
    researchInterests: ['Graph neural networks', 'Neuroimaging'], skills: ['Python'], scholarLinks: { orcid: '0000-0002-1825-0097' }, apiScore: 0, profileCompleteness: 90, awardLevel: 'none', ...extra,
  });
  const job = (id: string, extra: Record<string, unknown> = {}) => ({
    id, instituteId: 'inst1', instituteName: 'XYZ University', instituteShortName: 'XYZU', instituteLogo: '', instituteType: 'State Public University', title: 'Assistant Professor - Computer Science and Engineering',
    designation: 'Assistant Professor (Level 10 - 7th CPC)', department: 'Computer Science and Engineering', specializationTags: ['Machine Learning'], advertisementNumber: 'XYZ/FAC/2026/01', location: { city: 'Coimbatore', state: 'Tamil Nadu' },
    payScale: { cpcBand: 'Level 10', entryPay: '₹57,700', grossMonthlyEstimated: null, allowances: [] },
    requiredQualifications: { minDegree: 'Ph.D. in CSE', netSletMandatory: true, phdNorms: null, minExperienceYears: 10, minUgcCarePubs: 5, ugcRegulationsYear: 'UGC 2018 Regulations', specializationRequirements: [] },
    reservationCategory: 'Unreserved (UR / General)', applicationDeadline: '2026-12-31', status: 'published', isClaimedByInstitute: true, screeningQuestions: [], selectionProcess: [], description: 'Teach ML.', responsibilities: [], benefits: [], postedAt: now, applicantCount: 2, ...extra,
  });
  const pay = (id: string, f: string, extra: Record<string, unknown> = {}) => ({ id, userId: 'cand1', userName: 'Priya Raman', userEmail: 'cand1@example.com', product: 'ai_addon', aiFeature: f, amount: 49, currency: 'INR', months: 0, status: 'paid', razorpayOrderId: `o_${id}`, createdAt: now, paidAt: now, ...extra });
  const app = (id: string, cid: string, name: string) => ({ id, jobId: 'job1', candidateId: cid, jobTitle: 'AP CSE', department: 'CSE', instituteId: 'inst1', instituteName: 'XYZ University', candidateName: name, candidateEmail: `${cid}@example.com`, candidatePhone: '', candidateLocation: 'Chennai', currentDesignation: 'AP', highestDegree: 'Ph.D.', matchScore: 0, matchBreakdown: {}, status: 'applied', stageHistory: [], reviewerScores: [], appliedDate: now });
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [
      { id: 'cand1', role: 'candidate', name: 'Priya Raman', email: 'cand1@example.com', emailVerified: true, createdAt: '2026-11-01' },
      { id: 'cand2', role: 'candidate', name: 'Arun Kumar', email: 'cand2@example.com', emailVerified: true, createdAt: '2026-11-01' },
      { id: 'hr1', role: 'institute_admin', name: 'HR', email: 'hr@xyz.ac.in', emailVerified: true, instituteId: 'inst1', createdAt: '2026-11-01' },
      { id: 'hr2', role: 'institute_admin', name: 'Other HR', email: 'hr@other.ac.in', emailVerified: true, instituteId: 'inst2', createdAt: '2026-11-01' },
      { id: 'admin1', role: 'super_admin', name: 'Admin', email: 'info@acadexmatch.com', emailVerified: true, createdAt: '2026-11-01' },
    ],
    [STORAGE_KEYS.INSTITUTES]: [
      { id: 'inst1', name: 'XYZ University', shortName: 'XYZU', type: 'State Public University', location: { city: 'Coimbatore', state: 'Tamil Nadu', pincode: '', campusType: 'Urban' }, accreditation: { naacGrade: 'A' }, verificationStatus: 'verified' },
      { id: 'inst2', name: 'Other College', shortName: 'OC', type: 'Autonomous Engineering College', location: { city: 'X', state: 'Y', pincode: '', campusType: 'Urban' }, accreditation: { naacGrade: 'A' }, verificationStatus: 'pending' },
    ],
    [STORAGE_KEYS.CANDIDATE_PROFILES]: { cand1: profile('cand1'), cand2: profile('cand2', { phdStatus: { isCompleted: false, isUgc2009_2016Compliant: false }, netSletStatus: { isQualified: false }, publications: [] }) },
    [STORAGE_KEYS.JOBS]: [job('job1')],
    [STORAGE_KEYS.APPLICATIONS]: [app('a1', 'cand1', 'Priya Raman'), app('a2', 'cand2', 'Arun Kumar')],
    [STORAGE_KEYS.PAYMENTS]: [pay('p1', 'cover_letter'), pay('p2', 'mock_interview'), pay('p3', 'statements'), pay('p4', 'cover_letter', { refundedAmount: 49 })],
    [STORAGE_KEYS.PLAN_SETTINGS]: { ...DEFAULT_PLAN_SETTINGS },
  }));

  // ---- mocks
  const calls: Body[] = [];
  let failNext = false, noCredit = false;
  const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    const u = String(url);
    if (u.startsWith('https://orcid.test')) {
      const w = (pc: number, t: string, doi: string, venue: string) => ({ 'put-code': pc, title: { title: { value: t } }, 'journal-title': { value: venue }, 'publication-date': { year: { value: '2024' } }, type: 'journal-article', 'external-ids': { 'external-id': [{ 'external-id-type': 'doi', 'external-id-value': doi }] } });
      const W = [w(1, 'GNN for brains', '10.1000/a', 'IEEE Access'), w(2, 'Predatory work', '10.1000/b', 'Intl Journal of Everything')];
      if (u.endsWith('/works')) return ok({ group: W.map(x => ({ 'work-summary': [x] })) });
      if (u.includes('/works/')) return ok({ bulk: W.map(x => ({ work: x })) });
      if (u.endsWith('/person')) return ok({ name: { 'given-names': { value: 'Priya' }, 'family-name': { value: 'Raman' } } });
      return ok({});
    }
    if (u.startsWith('https://openalex.test')) return ok({ results: [{ doi: 'https://doi.org/10.1000/a', cited_by_count: 5, counts_by_year: [] }] });
    assert(u.endsWith('/v1/messages'), u);
    const b = JSON.parse(String(init?.body)) as Body;
    calls.push(b);
    if (failNext) { failNext = false; return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 529 }); }
    if (noCredit) return new Response(JSON.stringify({ error: { message: 'Your credit balance is too low to access the Anthropic API.' } }), { status: 400 });
    const t = b.tools?.[0]?.name;
    const tool = (input: unknown) => ok({ model: b.model, usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'tool_use', name: t, input }] });
    const text = (s: string) => ok({ model: b.model, usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: s }] });
    switch (t) {
      case 'write_letter': return tool({ recipient: ['To', 'The Registrar', 'XYZ University', 'Coimbatore'], subject: 'Application for the post of Assistant Professor', reference: 'Advt. No. XYZ/FAC/2026/01', salutation: 'Respected Sir/Madam,', paragraphs: ['I wish to apply.', 'I hold a Ph.D.', 'I have taught for 8 years.'], closing: 'Yours faithfully,', signature: ['Priya Raman', 'cand1@example.com'], enclosures: ['Curriculum vitae'] });
      case 'ask_questions': return tool({ questions: Array.from({ length: 8 }, (_, i) => ({ q: `Question ${i + 1}?`, area: 'Teaching', lookFor: 'Clarity' })) });
      case 'score_answers': return tool({ answers: [{ index: 0, score: 8, feedback: 'Good', better: 'Add an example' }, { index: 1, score: 14, feedback: 'x' }, { index: 2, score: 5, feedback: 'ok' }], overall: 'Solid.', strengths: ['Clear'], improve: ['Depth'] });
      case 'review_lecture': return tool({ scores: [{ criterion: 'Clarity of objectives', score: 7, comment: 'Clear' }], overall: 'Good plan', fixes: ['Add a summary'], timing: 'Fits' });
      case 'write_statements': return tool({ research: { title: 'Research Statement', sections: [{ heading: 'Past work', paragraphs: ['I study GNNs.'] }] }, teaching: { title: 'Teaching Philosophy', sections: [{ heading: 'Beliefs', paragraphs: ['Students learn by doing.'] }] } });
      case 'summarise': return tool({ threeLines: 'One. Two. Three.', profile: 'Priya Raman works on GNNs.', linkedin: 'I work on GNNs.', keywords: ['GNN'] });
      case 'make_alerts': return tool({ alerts: [{ name: 'CSE – TN', keywords: ['CSE', 'Computer Science'], state: 'Tamil Nadu', frequency: 'weekly' }, { name: 'CSE – Kerala', keywords: ['CSE'], state: 'Kerala', designation: 'Not a real designation', frequency: 'hourly' }, { name: 'empty', keywords: [] }], notSupported: ['no bond'] });
      case 'write_ad': return tool({ description: 'XYZ University invites applications.', responsibilities: ['Teach', 'Research'], desirable: ['ML'], screening: ['Q1?', 'Q2?'], selection: ['Interview'] });
      case 'subject_fit': return tool({ notes: [{ ref: 'A1', fit: 'strong', note: 'ML research matches.' }, { ref: 'A2', fit: 'weak', note: 'Little ML.' }] });
      case 'questions': return tool({ questions: [{ q: 'Explain message passing in your thesis.', area: 'Own research', basis: 'Thesis title', lookFor: 'Aggregation' }] });
      case 'answer': return tool({ answer: 'CSIR NET Life Sciences is on 19 December 2026 (checked 27 Nov 2026).', sources: ['N:csir-net-dec26-ls', 'N:made-up'], found: true });
      case 'course_outcomes': return tool({ cos: [{ statement: 'Apply stack operations to evaluate expressions', level: 'L3', units: 'Unit II' }, { statement: 'Define linked lists', level: 'L4', units: 'Unit I' }] });
      case 'drafts': return tool({ nba: [{ heading: 'Criterion 3.2', text: 'CO1 attained 2.34.' }], naac: [{ heading: 'Metric 2.6.2', text: 'Attainment evaluated.' }], gaps: ['Add survey evidence'] });
      default: {
        const user = b.messages.filter(m => m.role === 'user').length;
        return text(user >= 3 ? 'Thank you, I have enough. [READY]' : 'What is your main research problem?');
      }
    }
  }) as typeof fetch;

  const T = await import('../lib/server/aiTools');
  const C = await import('../lib/server/ai/candidate');
  const I = await import('../lib/server/ai/institution');
  const F = await import('../lib/server/ai/free');
  const ip = '10.0.0.1';

  // ---- access
  const anon = await T.begin(null, ip, 'cover_letter');
  assert(!anon.ok && anon.status === 401, 'paid features need an account');
  const notCand = await T.begin('hr1', ip, 'cover_letter');
  assert(!notCand.ok && notCand.status === 403);
  const unverifiedInst = await T.begin('hr2', ip, 'ad_writer');
  assert(!unverifiedInst.ok && /verified/.test(unverifiedInst.error), 'institution features need a verified institution');
  const st0 = await T.status('cand1', 'cover_letter');
  assert.equal(st0.price, 49); assert.equal(st0.credits, 1, 'refunded payment is not a credit');

  // ---- 1. cover letter: one paid use for a vacancy, up to 3 rewrites, PDF and Word
  const l1 = await C.writeCoverLetter('cand1', ip, 'job1', 'Mention NBA work');
  assert(l1.ok, !l1.ok ? l1.error : '');
  assert.equal(calls.at(-1)!.model, 'claude-sonnet-5-5');
  assert.match(calls.at(-1)!.messages[0].content, /Current institution: ABC College[\s\S]*Advertisement number: XYZ\/FAC\/2026\/01[\s\S]*Mention NBA work/);
  assert.match(calls.at(-1)!.system, /Never invent/);
  assert.equal((await T.status('cand1', 'cover_letter')).credits, 0, 'the payment is used');
  const l2 = await C.writeCoverLetter('cand1', ip, 'job1', '');
  assert(l2.ok && l2.unit.id === l1.unit.id && l2.unit.runs === 2, 'rewrite reuses the same use');
  failNext = true;
  const l3 = await C.writeCoverLetter('cand1', ip, 'job1', '');
  assert(!l3.ok && l3.status === 429, 'AI busy (not a 5xx, which the hosting gateway would replace)');
  assert.equal((await T.getUnit('cand1', l1.unit.id, 'cover_letter'))!.runs, 2, 'a failed run is given back');
  const noPay = await C.writeCoverLetter('cand1', ip, 'job-none', '');
  assert(!noPay.ok && noPay.status === 404);
  const saved = await C.saveLetter('cand1', l1.unit.id, { paragraphs: ['Edited by hand.'], recipient: ['To', '', 'The Principal'] });
  assert(saved.ok && (saved.unit.data.letter as { paragraphs: string[]; recipient: string[] }).paragraphs[0] === 'Edited by hand.');
  assert.deepEqual((saved.unit.data.letter as { recipient: string[] }).recipient, ['To', 'The Principal'], 'blank lines dropped');
  const { blocksPdf, blocksDocx } = await import('../lib/server/textDoc');
  const pdf = await blocksPdf([{ k: 'right', t: 'Date: 30 November 2026' }, { k: 'p', t: 'To\nThe Registrar' }, { k: 'p', t: 'Sub: Application ₹57,700', bold: true }, { k: 'bullet', t: 'CV' }], { title: 'Cover letter', author: 'Priya' });
  assert.equal(Buffer.from(pdf.subarray(0, 5)).toString(), '%PDF-');
  assert.equal(blocksDocx([{ k: 'title', t: 'Research Statement' }, { k: 'p', t: 'x & <y>' }], { title: 'R', author: 'P' }).subarray(0, 2).toString(), 'PK');
  // A second vacancy needs a new payment.
  const other = await T.begin('cand1', ip, 'cover_letter', { key: 'job:job2' });
  assert(!other.ok && other.status === 402, 'a new vacancy needs another use');

  // ---- 2. mock interview
  const m = await C.startMock('cand1', ip, { jobId: 'job1', subject: '' });
  assert(m.ok, !m.ok ? m.error : '');
  assert.equal((m.unit.data.setup as { subject: string }).subject, 'Computer Science and Engineering', 'subject taken from the vacancy');
  assert.equal((m.unit.data.questions as unknown[]).length, 8);
  assert(!(await C.finishMock('cand1', m.unit.id)).ok, 'needs three answers');
  for (const i of [0, 1, 2]) assert((await C.answerMock('cand1', m.unit.id, i, `Answer ${i}`)).ok);
  const fin = await C.finishMock('cand1', m.unit.id);
  assert(fin.ok);
  const qs = fin.unit.data.questions as { score?: number }[];
  assert.deepEqual(qs.slice(0, 3).map(q => q.score), [8, 10, 5], 'scores clamped to 0–10');
  assert.equal(fin.unit.data.total, Math.round(23 / 80 * 100));
  assert.equal(calls.at(-1)!.model, 'claude-opus-5-5', 'scoring uses the stronger model');
  assert(!(await C.answerMock('cand1', m.unit.id, 3, 'late')).ok, 'no answers after scoring');
  assert(!(await C.reviewLecture('cand1', m.unit.id, 'Trees', 'short')).ok, 'plan too short');
  const lec = await C.reviewLecture('cand1', m.unit.id, 'Binary trees', 'x'.repeat(200));
  assert(lec.ok && (lec.unit.data.lecture as { fixes: string[] }).fixes[0] === 'Add a summary');
  assert(!(await C.reviewLecture('cand1', m.unit.id, 'Again', 'x'.repeat(200))).ok, 'one lecture review per session');
  assert(!(await C.startMock('cand1', ip, { subject: 'Physics' })).ok, 'second interview needs another payment');

  // ---- 4. statements
  const s = await C.startStatements('cand1', ip);
  assert(s.ok && s.unit.runs === 0);
  assert(!(await C.writeStatements('cand1', s.unit.id)).ok, 'needs answers first');
  await C.chatStatements('cand1', s.unit.id, 'Assistant Professor in CSE; GNNs for brain networks');
  const c2 = await C.chatStatements('cand1', s.unit.id, 'I teach data structures with live coding');
  assert(c2.ok && c2.unit.data.ready === true && !/\[READY\]/.test(JSON.stringify(c2.unit.data.messages)));
  const w = await C.writeStatements('cand1', s.unit.id);
  assert(w.ok && (w.unit.data.research as { sections: unknown[] }).sections.length === 1);
  await C.saveStatements('cand1', s.unit.id, { title: 'Research Statement', sections: [{ heading: 'Edited', paragraphs: ['Mine.'] }] }, null);
  assert.equal(((await T.getUnit('cand1', s.unit.id, 'statements'))!.data.research as { sections: { heading: string }[] }).sections[0].heading, 'Edited');

  // ---- 5. research summary with the official journal list
  const { saveJournalList } = await import('../lib/server/journalLists');
  const rows = [['Sl', 'Journal Title', 'ISSN'], ...Array.from({ length: 12 }, (_, i) => [i, i === 0 ? 'IEEE Access' : `Journal ${i}`, '2169-3536'])];
  assert((await saveJournalList('ugc', rows, { source: 'test', fileName: 'ugc.csv' })).ok);
  const pp = await C.paperProfile('cand1', ip, 'https://orcid.org/0000-0002-1825-0097');
  assert(pp.ok, !pp.ok ? pp.error : '');
  if (pp.ok) {
    assert.equal(pp.summary.threeLines, 'One. Two. Three.');
    const byVenue = Object.fromEntries(pp.journals.map(j => [j.venue, j]));
    assert.equal(byVenue['IEEE Access'].ugc, true);
    assert.equal(byVenue['Intl Journal of Everything'].ugc, false, 'not on the uploaded list');
    assert.equal(byVenue['IEEE Access'].scopus, null, 'Scopus list not uploaded → not checked');
  }

  // ---- 6. smart alerts: only allowed values, one per state, empty ones dropped
  const opts = { states: ['Tamil Nadu', 'Kerala'], designations: ['Assistant Professor (Level 10 - 7th CPC)'], instituteTypes: ['State Public University'], categories: ['Unreserved (UR / General)'] };
  const sa = await C.parseAlertText('cand1', ip, 'CSE posts in Tamil Nadu or Kerala, no bond, weekly', opts);
  assert(sa.ok);
  if (sa.ok) {
    assert.equal(sa.alerts.length, 2);
    assert.equal(sa.alerts[1].designation, '', 'invented designation dropped');
    assert.equal(sa.alerts[1].frequency, 'daily', 'unknown frequency → daily');
    assert.deepEqual(sa.notSupported, ['no bond']);
  }
  assert.deepEqual(calls.at(-1)!.tools![0].input_schema.properties.alerts ? true : false, true);

  // ---- 7. ad writer: eligibility from the rules, not the model
  const ad = await I.writeAd('hr1', ip, { title: 'Assistant Professor', department: 'English', designation: 'Assistant Professor (Level 10 - 7th CPC)', category: 'Scheduled Caste (SC)', payLevel: 'Level 10 (Entry Pay ₹57,700 - ₹1,82,400)' });
  assert(ad.ok);
  if (ad.ok) {
    assert.match(ad.description, /55% marks[\s\S]*NET[\s\S]*2009 or 2016/);
    assert.match(ad.description, /reserved for the Scheduled Caste \(SC\) category/);
    assert.equal(ad.netMandatory, true);
  }
  const tech = I.eligibilityText('Assistant Professor (Level 10 - 7th CPC)', true);
  assert.match(tech.lines[0], /AICTE Regulations 2019/);
  const assoc = I.eligibilityText('Associate Professor (Level 13A - 7th CPC)', false);
  assert.equal(assoc.exp, 8); assert.equal(assoc.pubs, 7);

  // ---- 8. shortlisting: UGC score ranking, no personal identifiers sent to the AI
  const sl = await I.shortlist('hr1', ip, 'job1');
  assert(sl.ok);
  if (sl.ok) {
    assert.equal(sl.ranked[0].name, 'Priya Raman', 'higher score first');
    assert(sl.ranked[0].total > sl.ranked[1].total);
    assert.equal(sl.ranked[0].fit, 'strong');
    assert(sl.ranked[1].gaps.some(g => /NET\/SET/.test(g)));
  }
  const prompt = calls.at(-1)!.messages[0].content;
  assert(!/Priya|Arun|Raman|Kumar|cand1@|Chennai/.test(prompt), 'names, emails and location are not sent');
  assert(!(await I.shortlist('hr2', ip, 'job1')).ok, 'other institutions cannot rank');
  const iq = await I.interviewQuestions('hr1', ip, 'a1');
  assert(iq.ok && iq.questions.length === 1);
  assert(!/Priya/.test(calls.at(-1)!.messages[0].content));

  // ---- 10. exam assistant: only known sources are shown; daily limit for visitors
  const ea = await F.examAssistant(null, '10.9.9.9', 'When is CSIR NET Life Sciences?', 'exams');
  assert(ea.ok);
  if (ea.ok) { assert.equal(ea.sources.length, 1, 'made-up source id dropped'); assert.equal(ea.sources[0].url, 'https://csirnet.nta.nic.in'); }
  assert.match(calls.at(-1)!.system, /ONLY the FACTS/);
  assert.match(calls.at(-1)!.system, /\[N:csir-net-dec26-ls\]/);
  for (let k = 0; k < 15; k++) await F.examAssistant(null, '10.8.8.8', 'question?', 'both');
  const lim = await F.examAssistant(null, '10.8.8.8', 'question?', 'both');
  assert(!lim.ok && lim.status === 429, 'daily limit for visitors');

  // ---- 11. CO writer: verb level re-checked
  const co = await F.writeCos(null, '10.7.7.7', { course: 'Data Structures', units: 'Unit I: lists. Unit II: stacks and queues.', count: 5 });
  assert(co.ok);
  if (co.ok) { assert.equal(co.cos[0].mismatch, false); assert.equal(co.cos[1].mismatch, true, '"Define" is L1, not L4'); assert.equal(co.cos[1].code, 'CO2'); }

  // ---- 12. NBA / NAAC drafts
  assert(!(await F.accreditationDraft(null, ip, { cos: [] })).ok);
  const acc = await F.accreditationDraft(null, ip, { course: 'CS301', cos: [{ co: 'CO1', final: 2.344, target: 2, met: true }], pos: [{ code: 'PO1', value: 2.17 }] });
  assert(acc.ok && acc.nba.length === 1 && acc.gaps.length === 1);
  assert.match(calls.at(-1)!.messages[0].content, /CO1: 2.34 \(target 2; met\)/);

  // ---- 3. "Why don't I qualify?" (no AI)
  const { explainFit, profileNumbers } = await import('../lib/profileScore');
  const p1 = profile('cand1') as never, p2 = profile('cand2', { phdStatus: { isCompleted: false, isUgc2009_2016Compliant: false }, netSletStatus: { isQualified: false }, publications: [] }) as never;
  const n1 = profileNumbers(p1);
  assert.equal(n1.ugPercent, 78); assert.equal(n1.pgPercent, 79.8, '8.4 CGPA × 9.5'); assert.equal(n1.net, 'net'); assert.equal(n1.papers, 3);
  const f1 = explainFit(p1, job('job1') as never);
  assert(f1.lines.some(l => l.ok === false && /short of .* years/.test(l.text)), 'experience gap explained');
  assert(f1.lines.some(l => l.ok === false && /2 more UGC-CARE/.test(l.text)), 'publication gap explained');
  assert.equal(f1.eligible, false);
  assert.equal(f1.score.table, 'Table 3A — Universities');
  const f2 = explainFit(p2, job('job1') as never);
  assert(f2.todo.some(t => /NET or your State SET/.test(t.text)));
  const { fitReason } = await import('../lib/jobFilter');
  assert.equal(fitReason(job('job1') as never, { search: 'Computer Science, Physics', state: 'Tamil Nadu', designation: 'All Designations', instituteType: 'All Institution Types', reservationCategory: 'All Reservation Categories', netSletOnly: true, phdOnly: false }), 'matches “Computer Science” · in Tamil Nadu · NET/SET required, as you asked');

  // ---- account out of credit: clear message, use given back, admin alerted
  noCredit = true;
  const before = (await T.status('cand2', 'paper_profile')).usedToday;
  const nc = await C.paperProfile('cand2', ip, '0000-0002-1825-0097');
  assert(!nc.ok && nc.status === 424 && /temporarily unavailable/.test(nc.error), 'no 5xx, clear message');
  assert.equal((await T.status('cand2', 'paper_profile')).usedToday, before, 'free use given back');
  const { lastAiProblem } = await import('../lib/server/ai');
  assert.match(lastAiProblem()!.message, /run out of credit/);
  noCredit = false;
  await F.writeCos(null, '10.5.5.5', { course: 'X', units: 'Unit I: something long enough here' });
  assert.equal(lastAiProblem(), null, 'cleared after a successful call');

  // ---- admin switches
  const { withDb } = await import('../lib/server/db');
  await withDb(null, d => { (d[STORAGE_KEYS.PLAN_SETTINGS] as Record<string, unknown>).aiTools = { co_helper: { enabled: false }, paper_profile: { priceInr: 25 } }; }, { write: true });
  assert(!(await F.writeCos(null, '10.6.6.6', { course: 'X', units: 'Unit I: something long enough' })).ok, 'switched off');
  assert.equal((await T.status('cand1', 'paper_profile')).price, 25, 'admin price applies');
  const adm = await T.begin('admin1', ip, 'mock_interview', { key: 'x', newUnit: true });
  assert(adm.ok && adm.unit?.source === 'admin', 'admin tests free');
  const stats = await T.aiToolStats();
  assert(stats.cover_letter.runs >= 2 && stats.cover_letter.failures >= 1);

  console.log('ai-tools: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
