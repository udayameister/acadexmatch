/* Admin → Users: ask unverified candidates to get the tick. npx tsx tests/verification-nudge.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-nudge-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  process.env.MAIL_TRANSPORT = 'log';
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS } = await import('../lib/storage');
  const { DOCUMENTS_KEY } = await import('../lib/server/db');
  const full = { name: 'Ready Rao', phone: '+919999999999', location: { city: 'Chennai' }, highestDegree: 'M.Tech', bio: 'Teacher', education: [{ degree: 'M.Tech' }], researchInterests: ['AI'], skills: [], phdStatus: { isCompleted: false }, netSletStatus: { isQualified: false }, experience: [], profileCompleteness: 90 };
  const user = (id: string, name: string, extra: object = {}) => ({ id, role: 'candidate', name, email: `${id}@example.com`, emailVerified: true, createdAt: '2026-11-01', ...extra });
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [
      { id: 'admin1', role: 'super_admin', name: 'Admin', email: 'info@acadexmatch.com', emailVerified: true, createdAt: '2026-11-01' },
      user('inc', 'Dr. Priya Nair'),
      user('rdy', 'Ready Rao'),
      user('pen', 'Pending Pal'),
      user('ver', 'Verified Varma'),
      user('rej', 'Rejected Roy'),
      user('optout', 'No Mail Menon', { notificationPrefs: { announcements: false } }),
      user('unconf', 'Unconfirmed Usha', { emailVerified: false }),
      { id: 'hr1', role: 'institute_admin', name: 'HR', email: 'hr@x.ac.in', emailVerified: true, createdAt: '2026-11-01' },
    ],
    [STORAGE_KEYS.CANDIDATE_PROFILES]: {
      inc: { name: 'Dr. Priya Nair', phdStatus: { isCompleted: false }, netSletStatus: { isQualified: false } },
      rdy: full,
      pen: { ...full, name: 'Pending Pal', verificationRequest: { status: 'pending', requestedAt: '2026-11-30' } },
      ver: { ...full, name: 'Verified Varma', documentsVerified: { at: '2026-11-20', by: 'Admin' } },
      rej: { ...full, name: 'Rejected Roy', verificationRequest: { status: 'rejected', requestedAt: '2026-11-25', reviewedAt: '2026-11-26', note: 'Degree certificate unreadable' } },
    },
    [DOCUMENTS_KEY]: [
      { id: 'd1', userId: 'rdy', category: 'photo' }, { id: 'd2', userId: 'rdy', category: 'qualification' },
      { id: 'd3', userId: 'rej', category: 'photo' }, { id: 'd4', userId: 'rej', category: 'qualification' },
    ],
  }));
  const N = await import('../lib/server/verificationNudge');
  const M = await import('../lib/server/messages');
  const { withDb } = await import('../lib/server/db');

  // Audience: candidates only; verified and pending left out.
  const t = await N.nudgeTargets();
  const ids = t.map(x => x.userId).sort();
  assert.deepEqual(ids, ['inc', 'optout', 'rdy', 'rej', 'unconf']);
  assert.equal(t.find(x => x.userId === 'rdy')!.status, 'ready');
  assert.equal(t.find(x => x.userId === 'inc')!.status, 'incomplete');
  assert.equal(t.find(x => x.userId === 'rej')!.status, 'rejected');
  const s = await N.nudgeSummary();
  assert.equal(s.segments.all.total, 5); assert.equal(s.segments.ready.total, 1); assert.equal(s.segments.rejected.total, 1);

  // Personal message
  const inc = N.composeNudge(t.find(x => x.userId === 'inc')!, N.DEFAULT_NUDGE.intro);
  assert(inc.body.startsWith('Dear Priya,'), 'first name without the title');
  assert(/Still to do on your profile:\n• /.test(inc.body) && inc.body.includes('Profile photo'), inc.body);
  assert(inc.body.includes('/candidate/profile#verification'));
  const rdy = N.composeNudge(t.find(x => x.userId === 'rdy')!, N.DEFAULT_NUDGE.intro);
  assert(rdy.body.includes('Your checklist is complete') && !rdy.body.includes('Still to do'));
  const rej = N.composeNudge(t.find(x => x.userId === 'rej')!, N.DEFAULT_NUDGE.intro);
  assert(rej.body.includes('Degree certificate unreadable'));

  // Only the admin can send; empty text refused
  assert(!(await N.sendNudge('hr1', {})).ok);
  assert(!(await N.sendNudge('admin1', { subject: 'x' })).ok);

  // Send to everyone without the tick
  const r = await N.sendNudge('admin1', { segment: 'all', expected: 5, wait: true });
  assert(r.ok && r.messaged === 5, JSON.stringify(r));
  if (r.ok) assert.equal(r.emailed, 3, 'opted-out and unconfirmed addresses get no e-mail');
  const threads = await M.allThreads();
  assert.equal(threads.length, 5);
  assert(threads.every(th => th.startedBy === 'admin' && th.unreadUser === 1 && th.subject === N.DEFAULT_NUDGE.subject));
  assert(threads.find(th => th.userId === 'inc')!.messages[0].body.includes('Still to do'));
  const queue = await withDb(null, db => (db['_notify_queue'] as { key: string; to: string; status: string; kind: string }[]) || []);
  const mails = queue.filter(q => q.kind === 'verification_nudge');
  assert.equal(mails.filter(q => q.status !== 'skipped').length, 3, JSON.stringify(mails.map(m => [m.to, m.status])));
  assert(!mails.some(q => q.to === 'pen@example.com' || q.to === 'ver@example.com'));

  // Nobody twice within 7 days
  const again = await N.sendNudge('admin1', { segment: 'all', wait: true });
  assert(!again.ok && /last 7 days/.test(again.error));
  assert.equal((await N.nudgeSummary()).segments.all.sendable, 0);
  assert.equal((await M.allThreads()).length, 5);
  // Stale page guard
  const log = (await N.nudgeSummary()).log;
  assert.equal(log.length, 1); assert.equal(log[0].messaged, 5); assert.equal(log[0].by, 'info@acadexmatch.com');
  console.log('verification-nudge: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
