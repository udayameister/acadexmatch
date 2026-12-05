/* Home page feedback form: npx tsx tests/feedback.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-feedback-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS } = await import('../lib/storage');
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [{ id: 'cand1', role: 'candidate', name: 'Priya', email: 'Priya@Example.com', emailVerified: true, createdAt: '2026-11-01' }],
  }));
  const { submitFeedback, feedbackOverview, updateFeedback, feedbackCsv } = await import('../lib/server/feedback');

  assert(!(await submitFeedback({ area: 'overall' }, null)).ok, 'rating required');
  assert(!(await submitFeedback({ rating: 6 }, null)).ok, 'rating 1–5');
  assert(!(await submitFeedback({ rating: 4, area: 'nope' }, null)).ok, 'known topic');
  assert(!(await submitFeedback({ rating: 2, comment: '' }, null)).ok, 'low rating needs a comment');
  assert(!(await submitFeedback({ rating: 5, email: 'not-an-email' }, null)).ok, 'bad e-mail');

  const bot = await submitFeedback({ rating: 5, website: 'http://spam' }, null);
  assert(bot.ok, 'bots get a quiet ok');

  const a = await submitFeedback({ rating: 5, area: 'vacancies', recommend: 'yes', comment: 'Great list of vacancies', name: 'Ravi', email: 'ravi@example.com' }, null);
  const b = await submitFeedback({ rating: 2, area: 'ai', comment: 'AI resume did not load\u0007', recommend: 'no', name: 'Fake name' }, 'cand1');
  assert(a.ok && b.ok);

  let o = await feedbackOverview();
  assert.equal(o.total, 2, 'bot response not stored');
  assert.equal(o.unread, 2);
  assert.equal(o.avg, 3.5);
  assert.deepEqual(o.stars, [0, 1, 0, 0, 1]);
  assert.deepEqual(o.recommend, { yes: 1, maybe: 0, no: 1 });
  const mine = o.items.find(f => f.userId === 'cand1')!;
  assert.equal(mine.name, 'Priya', 'signed-in name used');
  assert.equal(mine.email, 'priya@example.com');
  assert.equal(mine.role, 'candidate');
  assert(!mine.comment.includes('\u0007'), 'control characters removed');
  assert.equal(o.items[0].id, mine.id, 'newest first');

  assert((await updateFeedback(mine.id, { status: 'done', adminNote: 'Fixed' })).ok);
  assert(!(await updateFeedback(mine.id, { status: 'weird' })).ok);
  assert(!(await updateFeedback('missing', { status: 'read' })).ok);
  o = await feedbackOverview();
  assert.equal(o.unread, 1);
  assert.equal(o.items.find(f => f.id === mine.id)!.adminNote, 'Fixed');
  const csv = feedbackCsv(o.items);
  assert(csv.split('\r\n').length === 3 && csv.includes('"AI matching and AI tools"'));
  console.log('feedback: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
