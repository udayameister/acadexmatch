/* Semantic + hybrid matching (phase 1 of the open-model integration): npx tsx tests/ai-matching.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { startMockModelServer } from './helpers/mockModelServer';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-match-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  for (const k of ['AI_EMBEDDING_URL', 'AI_EMBEDDING_MODEL', 'AI_LLM_URL', 'AI_MODELS_ENABLED', 'AI_MODEL_SERVER_KEY']) delete process.env[k];
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS } = await import('../lib/storage');
  const T = await import('../lib/matchText');
  const H = await import('../lib/hybridMatch');
  const future = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const past = new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10);

  const job = (id: string, title: string, dept: string, tags: string[], q: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
    id, instituteId: 'inst1', instituteName: 'XYZ University', instituteType: 'State University', title, designation: 'Assistant Professor', department: dept, specializationTags: tags,
    location: { city: 'Chennai', state: 'Tamil Nadu' }, requiredQualifications: { minDegree: 'Ph.D. in relevant subject', netSletMandatory: false, minExperienceYears: null, minUgcCarePubs: null, specializationRequirements: [], ...q },
    status: 'published', applicationDeadline: future, description: `${title} in ${dept}: ${tags.join(', ')}`, postedAt: '2026-11-01', ...extra,
  });
  const exp = (years: number) => [{ id: 'e1', designation: 'Assistant Professor', instituteOrCompany: 'ABC College', department: 'CSE', startDate: `${2026 - years}-06`, endDate: 'Present', isCurrent: true, type: 'Teaching' }];
  const edu = [{ id: 'd1', degree: 'B.E.', field: 'Computer Science', institute: 'A', year: 2010, gradePercentage: '72' }, { id: 'd2', degree: 'M.E.', field: 'Computer Science and Engineering', institute: 'B', year: 2012, gradePercentage: '78' }];
  const cse = {
    id: 'pc', userId: 'cse', name: 'Dr. Priya Nair', email: 'priya@example.com', phone: '+91 98765 43210', location: { city: 'Chennai', state: 'TN' }, currentDesignation: 'Assistant Professor', currentInstitute: 'ABC',
    highestDegree: 'Ph.D.', netSletStatus: { isQualified: true, examType: 'UGC-NET (LS)', rollNumber: 'ROLL-SECRET-42' }, phdStatus: { isCompleted: true, thesisTitle: 'Graph neural networks for brain connectome analysis', isUgc2009_2016Compliant: true },
    education: edu, experience: exp(6), publications: [{ id: 'p1', title: 'Deep learning on graphs', journalOrConference: 'J', year: 2024, ugcCareListed: true, scopusIndexed: true, sciScieIndexed: false, authors: 'P', type: 'Journal' }],
    researchInterests: ['Deep learning', 'Graph neural networks', 'Machine learning'], skills: ['Python', 'Artificial intelligence'], scholarLinks: {}, apiScore: 0, profileCompleteness: 90, aiMatchingConsent: true,
  };
  const eng = { ...cse, id: 'pe', userId: 'eng', name: 'Dr. Ravi Kumar', email: 'ravi@example.com', phdStatus: { isCompleted: true, thesisTitle: 'Postcolonial Indian English fiction', isUgc2009_2016Compliant: true },
    education: [{ ...edu[0], field: 'English Literature', degree: 'B.A.' }, { ...edu[1], field: 'English Literature', degree: 'M.A.' }], researchInterests: ['Indian English literature', 'Postcolonial studies'], skills: ['Literary criticism'],
    publications: [{ ...cse.publications[0], title: 'Narratives of the Partition in Indian fiction' }] };
  const nophd = { ...cse, id: 'pn', userId: 'nophd', name: 'Arun', email: 'arun@example.com', phdStatus: { isCompleted: false, isUgc2009_2016Compliant: false }, netSletStatus: { isQualified: false } };
  const optout = { ...cse, id: 'po', userId: 'optout', name: 'Opt Out', email: 'o@example.com', aiMatchingConsent: false };

  // ---- Private details never go into the embedded text
  const txt = T.candidateText(cse as never);
  for (const secret of ['Priya', 'priya@example.com', '98765', 'ROLL-SECRET-42']) assert(!txt.includes(secret), `candidate text leaks ${secret}`);
  assert(txt.includes('Graph neural networks'));

  // ---- Compact vectors keep cosine accurate
  const a = Array.from({ length: 1024 }, (_, i) => Math.sin(i)), b = Array.from({ length: 1024 }, (_, i) => Math.sin(i) + Math.cos(i * 3) * 0.5);
  const exact = T.cosine(T.normalise(a), T.normalise(b)), packed = T.cosine(T.unpackVector(T.packVector(a)), T.unpackVector(T.packVector(b)));
  assert(Math.abs(exact - packed) < 0.01, `int8 packing error ${exact} vs ${packed}`);
  assert(T.packVector(a).length < 1500, 'about 1.4 KB per 1024-dimension vector');

  // ---- Hybrid engine
  const jCse = job('jcse', 'Assistant Professor', 'Computer Science and Engineering', ['Machine Learning', 'Deep Learning', 'Data Science']);
  const m1 = H.computeMatch(cse as never, jCse as never, { cosine: 0.8, keyword: 0.3 });
  assert.equal(m1.eligibility, 'meets'); assert(m1.score >= 75, `strong match scored ${m1.score}`); assert(m1.relevant);
  assert(m1.matchingResearch.some(r => /learning/i.test(r)), JSON.stringify(m1.matchingResearch));
  assert(m1.matchingQualifications.length > 0 && m1.semanticSource === 'model');
  const m2 = H.computeMatch(eng as never, jCse as never, { cosine: 0.32, keyword: 0 });
  assert.equal(m2.eligibility, 'possible', 'an unrelated subject is never “meets”');
  assert(m2.missing.some(x => /does not show this subject/.test(x))); assert(!m2.relevant); assert(m2.score < m1.score);
  const m3 = H.computeMatch(nophd as never, jCse as never, { cosine: 0.99, keyword: 1 });
  assert.equal(m3.eligibility, 'fails', 'no Ph.D. for a Ph.D. post fails');
  assert(m3.score <= 49, `failing candidate capped below 50, got ${m3.score}`);
  assert(m3.missing.some(x => /Ph\.D/.test(x)));
  assert(H.compareMatches(m1, m3) < 0);
  const m4 = H.computeMatch(cse as never, jCse as never, { cosine: null, keyword: 0.4 });
  assert.equal(m4.semanticSource, 'keyword');
  const heavy = H.computeMatch(cse as never, jCse as never, { cosine: 0.3, keyword: 0 }, { weights: { eligibility: 0, semantic: 100, research: 0, teaching: 0 }, semanticFloor: 0.3, semanticCeiling: 0.85 });
  assert.equal(heavy.score, 0, 'weights are applied');
  const expJob = job('jexp', 'Associate Professor', 'Computer Science', ['Machine Learning'], { minExperienceYears: 8 }, { designation: 'Associate Professor' });
  const m5 = H.computeMatch(cse as never, expJob as never, { cosine: 0.8, keyword: 0.3 });
  assert(m5.teaching[0].includes('8 asked for') && m5.parts.teaching < 100);
  assert(H.SCORE_NOTE.includes('not a probability'));

  // ---- Server: model server, sync, versioning, consent, search, ranking, authorisation
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [
      { id: 'admin1', role: 'super_admin', name: 'Admin', email: 'info@acadexmatch.com', emailVerified: true, createdAt: '2026-11-01' },
      ...['cse', 'eng', 'nophd', 'optout'].map(id => ({ id, role: 'candidate', name: id, email: `${id}@example.com`, emailVerified: true, createdAt: '2026-11-01' })),
      { id: 'hr1', role: 'institute_admin', name: 'HR', email: 'hr@xyz.ac.in', emailVerified: true, instituteId: 'inst1', createdAt: '2026-11-01' },
      { id: 'hr2', role: 'institute_admin', name: 'HR2', email: 'hr@other.ac.in', emailVerified: true, instituteId: 'inst2', createdAt: '2026-11-01' },
    ],
    [STORAGE_KEYS.CANDIDATE_PROFILES]: { cse, eng, nophd, optout },
    [STORAGE_KEYS.JOBS]: [
      jCse,
      job('jcse2', 'Assistant Professor', 'Artificial Intelligence and Data Science', ['Deep Learning', 'Graph Neural Networks', 'Computer Vision']),
      job('jeng', 'Assistant Professor', 'English', ['English Literature', 'Indian Writing in English', 'Postcolonial studies']),
      job('jold', 'Assistant Professor', 'Computer Science', ['Machine Learning'], {}, { applicationDeadline: past }),
      job('jclosed', 'Assistant Professor', 'Computer Science', ['Machine Learning'], {}, { status: 'closed' }),
    ],
    [STORAGE_KEYS.APPLICATIONS]: [
      { id: 'a1', jobId: 'jcse', candidateId: 'cse', candidateName: 'Priya', currentDesignation: 'AP', instituteId: 'inst1', stage: 'applied' },
      { id: 'a2', jobId: 'jcse', candidateId: 'eng', candidateName: 'Ravi', currentDesignation: 'AP', instituteId: 'inst1', stage: 'applied' },
      { id: 'a3', jobId: 'jcse', candidateId: 'optout', candidateName: 'Opt', currentDesignation: 'AP', instituteId: 'inst1', stage: 'applied' },
    ],
  }));
  const MS = await import('../lib/server/modelServer');
  const E = await import('../lib/server/embeddings');
  const M = await import('../lib/server/matching');
  const { withDb } = await import('../lib/server/db');

  // Not configured: everything still works with keyword similarity.
  const off = await E.syncEmbeddings();
  assert(!off.ok && /not configured/.test(off.error || ''));
  const kw = await M.searchJobs('machine learning assistant professor', null);
  assert(!kw.semantic && kw.results.length >= 1 && kw.results.every(r => /comput|data|intellig/i.test(`${r.job.department} ${r.job.title}`)), `keyword search must need the specific words: ${JSON.stringify(kw.results.map(r => r.job.department))}`);
  assert(!kw.results.some(r => /English/.test(r.job.department || '')), 'generic words alone do not match');
  assert.equal(H.queryCoverage('assistant professor', 'Assistant Professor in English'), 1, 'a query of only generic words still works');
  const recOff = await M.recommendationsFor('cse');
  assert.equal(recOff.semantic, false);
  assert.equal(recOff.results[0]?.job.id, 'jcse2', 'keyword fallback still recommends the right subject');
  assert(!recOff.results.some(r => r.job.id === 'jcse'), 'vacancies already applied to are left out');
  assert(!recOff.results.some(r => r.job.id === 'jold' || r.job.id === 'jclosed'), 'expired / closed vacancies never recommended');

  const srv = await startMockModelServer({ key: 'test-key-123' });
  process.env.AI_MODEL_SERVER_KEY = 'test-key-123';
  assert(!(await MS.saveModelSettings({ weights: { eligibility: 50, semantic: 35, research: 15, teaching: 10 } })).ok, 'weights must add up to 100');
  assert(!(await MS.saveModelSettings({ embedding: { protocol: 'ollama', url: 'ftp://x', model: 'bge-m3', dim: 1024 } })).ok);
  const saved = await MS.saveModelSettings({ enabled: true, embedding: { protocol: 'ollama', url: srv.url, model: 'bge-m3', dim: 1024 }, llm: { protocol: 'ollama', url: srv.url, model: 'qwen3:8b' } });
  assert(saved.ok);
  const test = await MS.testModelServer();
  assert(test.embedding.ok && test.llm.ok, JSON.stringify(test));
  assert(test.llm.detail.includes('OK') && !test.llm.detail.includes('think'), 'reasoning tags stripped');
  assert(srv.calls.every(c => c.auth === 'Bearer test-key-123'), 'access key sent');

  const s1 = await E.syncEmbeddings();
  assert(s1.ok, JSON.stringify(s1));
  assert.equal(s1.jobs.wanted, 3, 'only open, published vacancies'); assert.equal(s1.jobs.embedded, 3);
  assert.equal(s1.candidates.wanted, 3, 'the opted-out candidate is not embedded'); assert.equal(s1.candidates.embedded, 3);
  const s2 = await E.syncEmbeddings();
  assert.equal(s2.jobs.embedded + s2.candidates.embedded, 0, 'unchanged content is not re-embedded');

  // A changed vacancy is re-embedded; a withdrawn consent removes the vector.
  await withDb(null, (db, c) => {
    const jobs = (db[STORAGE_KEYS.JOBS] as { id: string; description: string }[]).map(j => j.id === 'jcse' ? { ...j, description: `${j.description}. Also computer vision.` } : j);
    c.set(STORAGE_KEYS.JOBS, jobs);
    const profiles = { ...(db[STORAGE_KEYS.CANDIDATE_PROFILES] as Record<string, Record<string, unknown>>) };
    profiles.nophd = { ...profiles.nophd, aiMatchingConsent: false };
    c.set(STORAGE_KEYS.CANDIDATE_PROFILES, profiles);
  }, { write: true });
  const s3 = await E.syncEmbeddings();
  assert.equal(s3.jobs.embedded, 1); assert.equal(s3.candidates.removed, 1);
  assert(!(await E.vectors('candidates')).has('nophd'), 'vector deleted when consent is withdrawn');

  // Semantic recommendations and search.
  const rec = await M.recommendationsFor('cse');
  assert(rec.semantic && rec.results[0].job.id === 'jcse2' && rec.results[0].match.semanticSource === 'model', JSON.stringify(rec.results.map(r => [r.job.id, r.match.score])));
  const recEng = await M.recommendationsFor('eng');
  assert.equal(recEng.results[0]?.job.id, 'jeng', 'English candidate gets the English post first');
  const search = await M.searchJobs('graph neural networks deep learning', null);
  assert(search.semantic && ['jcse', 'jcse2'].includes(search.results[0].job.id) && search.results[0].match === null, 'anonymous search: no personal match');
  assert(!search.results.some(r => r.job.id === 'jeng'), 'unrelated post not in results');
  const searchMe = await M.searchJobs('machine learning', 'cse');
  assert(searchMe.results[0].match && searchMe.results[0].match.jobId === searchMe.results[0].job.id);
  await assert.rejects(() => M.recommendationsFor('optout'), /switched off/);
  await assert.rejects(() => M.recommendationsFor('hr1'), /candidate accounts/);

  // Institution ranking: own vacancy only; opted-out applicant not scored; audit-logged.
  await assert.rejects(() => M.rankApplicants('hr2', 'jcse'), /own institution/);
  const rank = await M.rankApplicants('hr1', 'jcse');
  assert.equal(rank.count, 3);
  assert.equal(rank.rows[0].candidateId, 'cse', 'best-matching applicant first');
  const opt = rank.rows.find(r => r.candidateId === 'optout')!;
  assert(opt.match === null && /switched off/.test(opt.note));
  const logs = await withDb(null, db => (db[STORAGE_KEYS.AUDIT_LOGS] as { action: string }[]) || []);
  assert(logs.some(l => /Viewed AI match ranking/.test(l.action)), 'recruiter access is audit-logged');

  // Model change ⇒ everything re-embedded; a wrong dimension is reported, nothing stored.
  await MS.saveModelSettings({ embedding: { protocol: 'openai', url: srv.url, model: 'qwen3-embedding:0.6b', dim: 1024 } });
  const s4 = await E.syncEmbeddings();
  assert(s4.ok && s4.jobs.embedded === 3 && s4.candidates.embedded === 2, JSON.stringify(s4));
  assert(srv.calls.some(c => c.path === '/v1/embeddings'), 'OpenAI-compatible protocol used');
  await MS.saveModelSettings({ embedding: { protocol: 'ollama', url: srv.url, model: 'bge-m3', dim: 768 } });
  const s5 = await E.syncEmbeddings();
  assert(!s5.ok && /768 are configured/.test(s5.error || ''), JSON.stringify(s5));
  const cov = await E.coverage();
  assert.equal(cov.jobs.vectors, 0, 'vectors of another model/dimension are not used');

  await srv.close();
  console.log('ai-matching: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
