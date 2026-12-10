/* ServiceSetu parser and import engine (against a local stand-in for ServiceSetu's job list).
 * The sample listings below are invented, in ServiceSetu's layout; no ServiceSetu text is stored here.
 * Run: npx tsx tests/servicesetu.ts */
import assert from 'assert';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { factRows, officialLinks, parseServiceSetuJob, type SsRawJob } from '../lib/servicesetu';

const TODAY = '2026-12-10';
const ARTICLE = 'This paragraph is the listing site’s own write-up and must never be copied.';
const table = (rows: [string, string][]) => `<table class="border-collapse"><tbody><tr><th><p>Particulars</p></th><th><p>Details</p></th></tr>${rows.map(([a, b]) => `<tr><td class="x"><p class="editor-paragraph">${a}</p></td><td><p class="editor-paragraph">${b}</p></td></tr>`).join('')}</tbody></table>`;
const job = (id: string, over: Partial<SsRawJob> & { featured?: boolean }, rows: [string, string][], links: string[]): SsRawJob & { featured?: boolean; user?: unknown; employerLogo?: string } => ({
  id, title: `Headline written by the listing site ${id}`, slug: `sample-${id}`,
  content: `<p class="editor-paragraph">${ARTICLE}</p><h2>At a glance</h2>${table(rows)}<p>${links.map(l => `<a href="${l}">link</a>`).join(' ')}</p>`,
  field: ['engineering_technology'], position: ['assistant_professor'], location: 'India', employer: 'Sample Institute', salary: 'As per university norms',
  applicationDeadline: null, applyNowLink: null, isArchived: false, approvalStatus: 'approved', createdAt: '2026-12-09T10:00:00.000Z',
  user: { name: 'Staff Person', email: 'staff.person@example.com' }, employerLogo: 'https://keub5kq2ng.ufs.sh/f/logo', ...over,
});

// ---- Parser
const A = job('a1', { employer: 'NIT Testpur', applicationDeadline: '2026-12-23T00:00:00.000Z', salary: '₹57,700 – ₹1,82,400', applyNowLink: 'https://nittestpur.ac.in/careers' }, [
  ['Organization', 'National Institute of Technology (NIT) Testpur'], ['Position', 'Assistant Professor (Grade-II)'], ['Department', 'Computer Science &amp; Engineering'],
  ['Job Location', 'Testpur, Odisha, India'], ['Advertisement No.', 'NITT/Rect/2026/07'], ['Advertisement Date', '1 December 2026'], ['Number of Vacancies', '6 posts'],
], ['https://nittestpur.ac.in/', 'https://nittestpur.ac.in/notices/advt-07.pdf', 'https://www.linkedin.com/company/1/', 'https://whatsapp.com/channel/x', 'https://www.servicesetu.org/about', 'mailto:recruit@nittestpur.ac.in']);
const pa = parseServiceSetuJob(A, { today: TODAY });
assert.equal(pa.isVacancy, true);
assert.equal(pa.job.instituteName, 'National Institute of Technology (NIT) Testpur');
assert.equal(pa.job.instituteShortName, 'NIT');
assert.equal(pa.job.title, 'Assistant Professor (Grade-II) – Computer Science & Engineering');
assert.equal(pa.job.department, 'Computer Science & Engineering');
assert.deepEqual(pa.job.location, { city: 'Testpur', state: 'Odisha' });
assert.equal(pa.job.advertisementNumber, 'NITT/Rect/2026/07');
assert.equal(pa.job.applicationDeadline, '2026-12-23');
assert.equal(pa.job.details?.notificationDate, '2026-12-01');
assert.equal(pa.job.details?.numberOfPosts, '6');
assert.equal(pa.job.details?.notificationLink, 'https://nittestpur.ac.in/notices/advt-07.pdf');
assert.equal(pa.job.details?.applicationLink, 'https://nittestpur.ac.in/careers');
assert.equal(pa.job.details?.officialWebsite, 'https://nittestpur.ac.in/');
assert.equal(pa.job.externalApplyUrl, 'https://nittestpur.ac.in/careers');
assert.equal(pa.job.payScale.cpcBand, '₹57,700 – ₹1,82,400');
assert.equal(pa.issues.length, 0, JSON.stringify(pa.issues));
// Nothing of ServiceSetu's own is kept: no article text, headline, images, staff details or ServiceSetu links.
const dump = JSON.stringify(pa.job);
for (const bad of [ARTICLE.slice(0, 30), 'Headline written', 'staff.person', 'Staff Person', 'ufs.sh', 'servicesetu', 'linkedin', 'whatsapp']) assert(!dump.includes(bad), `must not contain ${bad}`);

// Rolling advertisement, location only in the institution name, posts from the position codes.
const B = job('b1', { employer: 'IIM Sampleville', position: ['assistant_professor', 'associate_professor'], field: ['business_economics'] },
  [['Institution', 'Indian Institute of Management Sampleville'], ['Application deadline', 'Rolling advertisement: open until positions are filled']], ['https://iimsample.ac.in/careers']);
const pb = parseServiceSetuJob(B, { today: TODAY });
assert.equal(pb.job.title, 'Assistant Professor, Associate Professor – Management & Economics');
assert.equal(pb.job.applicationDeadline, null);
assert.match(pb.job.deadlineText || '', /Rolling/);
assert(pb.issues.some(i => /rolling/i.test(i)));
assert.equal(pb.job.details?.applicationLink, 'https://iimsample.ac.in/careers');

// Interview schedules are flagged; past deadlines are expired; no institution → not a vacancy.
const C = job('c1', { title: 'Sample IIIT Assistant Professor Recruitment – Interview Schedule', applicationDeadline: '2026-12-20T00:00:00.000Z' }, [['Interview Date', '20 December 2026']], ['https://iiitsample.ac.in/x.pdf']);
assert.equal(parseServiceSetuJob(C, { today: TODAY }).notice, true);
assert(parseServiceSetuJob(C, { today: TODAY }).issues.some(i => /interview schedule/i.test(i)));
assert.equal(parseServiceSetuJob(job('d1', { applicationDeadline: '2026-11-01T00:00:00.000Z' }, [], ['https://x.ac.in/']), { today: TODAY }).expired, true);
assert.equal(parseServiceSetuJob(job('e1', { employer: '' }, [], []), { today: TODAY }).isVacancy, false);
assert.equal(factRows('<table><tr><td>A</td><td>B</td><td>C</td></tr></table>').length, 0, 'only two-column rows');
assert.deepEqual(officialLinks('<a href="https://t.me/x">t</a><a href="https://servicesetu.org/a">s</a>'), []);
console.log('servicesetu parser: ok');

// ---- Engine against a stand-in server
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-ss-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), '{}');
  const recent = new Date(Date.now() - 86400_000).toISOString();
  const old = new Date(Date.now() - 20 * 86400_000).toISOString();
  const future = new Date(Date.now() + 15 * 86400_000).toISOString();
  const page1 = [
    { ...A, featured: true, createdAt: old, applicationDeadline: future },          // featured, older than the window → not read
    { ...A, id: 'n1', createdAt: recent, applicationDeadline: future },
    { ...B, id: 'n2', createdAt: recent },
    { ...A, id: 'n3', createdAt: recent, isArchived: true },
    { ...A, id: 'n4', createdAt: recent, applicationDeadline: '2026-01-01T00:00:00.000Z' },
  ];
  const page2 = [{ ...B, id: 'o1', createdAt: old }];
  let requests = 0, ua = '';
  const srv = http.createServer((req, res) => {
    requests++;
    ua = String(req.headers['user-agent'] || '');
    const u = new URL(req.url || '/', 'http://x');
    assert.equal(u.pathname, '/api/jobs');
    assert(u.searchParams.getAll('position').includes('assistant_professor'));
    const page = Number(u.searchParams.get('page'));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ status: 'success', data: { jobs: page === 1 ? page1 : page === 2 ? page2 : [], total: 6, page, totalPages: 3 } }));
  });
  await new Promise<void>(r => srv.listen(0, '127.0.0.1', () => r()));
  process.env.SERVICESETU_API_ORIGIN = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const e = await import('../lib/server/servicesetuEngine');

  let run = await e.runServiceSetu('manual');
  assert(!run.error, run.error);
  assert.equal(requests, 2, 'stops at the first page of old listings');
  assert.match(ua, /AcadeXMatchBot/);
  assert.equal(run.added, 2, JSON.stringify(run));
  assert.equal(run.skippedNotVacancy, 1, 'archived');
  assert.equal(run.skippedExpired, 1);
  let s = await e.getSsStore();
  assert.deepEqual(s.queue.map(q => q.ssId).sort(), ['n1', 'n2']);
  assert(s.queue.every(q => q.status === 'pending'));
  assert(!JSON.stringify(s).includes('staff.person'), 'staff e-mails never stored');

  // Second run: nothing new; the two waiting listings look like duplicates of each other? No: different institutions.
  run = await e.runServiceSetu('manual');
  assert.equal(run.added, 0);
  assert.equal(run.skippedSeen >= 2, true);
  const dups = await e.ssDuplicatesFor(await e.getSsStore());
  assert.equal(Object.keys(dups).length, 0);

  // Daily: runs once after the set time.
  await e.updateSsStore(x => { x.settings.dailyTime = '00:00'; x.settings.lastDailyRunDate = undefined; });
  const before = requests;
  await e.maybeRunServiceSetuDaily();
  await e.maybeRunServiceSetuDaily();
  assert.equal(requests - before, 2, 'once a day');
  s = await e.getSsStore();
  assert.equal(s.settings.lastDailyRunDate, e.todayIst());

  // Refusal is reported, not thrown.
  srv.close();
  process.env.SERVICESETU_API_ORIGIN = 'http://127.0.0.1:9';
  run = await e.runServiceSetu('manual');
  assert(run.error && /did not respond/.test(run.error), run.error);
  console.log('servicesetu engine: all checks passed');
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
