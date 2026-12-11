/* Ambassador programme: applying, approval, referral counting, stars and automatic rewards. Run: npx tsx tests/ambassadors.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { STAR_THRESHOLDS, nextStar, starsFor, rewardsText, STAR_REWARDS } from '../lib/ambassadors';

assert.equal(starsFor(0), 0); assert.equal(starsFor(4), 0); assert.equal(starsFor(5), 1); assert.equal(starsFor(15), 2); assert.equal(starsFor(100), 5); assert.equal(starsFor(500), 5);
assert.deepEqual(nextStar(7), { star: 2, needed: 8, at: 15 });
assert.equal(nextStar(100), null);
assert.equal(rewardsText(STAR_REWARDS.candidate[1]), '3 × AI cover letter + 1 × AI mock interview');
assert.equal(rewardsText(STAR_REWARDS.institution[4]), '12 months of Institution Premium');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-amb-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS, DEFAULT_PLAN_SETTINGS } = await import('../lib/storage');
  const users: Record<string, unknown>[] = [
    { id: 'amb1', role: 'candidate', name: 'Dr. Priya Raman', email: 'priya@example.com', emailVerified: true, createdAt: '2026-11-01' },
    { id: 'amb2', role: 'institute_admin', name: 'HR Lead', email: 'hr@xyz.ac.in', emailVerified: true, instituteId: 'inst1', createdAt: '2026-11-01' },
    { id: 'unv', role: 'candidate', name: 'Not Verified', email: 'nv@example.com', emailVerified: false, createdAt: '2026-11-01' },
    { id: 'adm', role: 'super_admin', name: 'Admin', email: 'info@acadexmatch.com', emailVerified: true, createdAt: '2026-11-01' },
  ];
  for (let i = 0; i < 16; i++) users.push({ id: `u${i}`, role: 'candidate', name: `User ${i}`, email: `u${i}@example.com`, emailVerified: i !== 15, createdAt: '2026-12-01' });
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: users,
    [STORAGE_KEYS.INSTITUTES]: [{ id: 'inst1', name: 'XYZ University', aisheCode: 'U-1', verificationStatus: 'verified' }],
    [STORAGE_KEYS.PLAN_SETTINGS]: { ...DEFAULT_PLAN_SETTINGS, aiResumePriceInr: 299 },
    [STORAGE_KEYS.PAYMENTS]: [],
  }));
  const a = await import('../lib/server/ambassadors');
  const { withDb } = await import('../lib/server/db');

  // Applying
  assert(!(await a.applyAsAmbassador('unv', { designation: 'Asst Prof', affiliation: 'X' })).ok, 'e-mail must be verified');
  assert(!(await a.applyAsAmbassador('adm', { designation: 'Asst Prof', affiliation: 'X' })).ok, 'not administrators');
  assert(!(await a.applyAsAmbassador('amb1', { designation: '', affiliation: 'X' })).ok, 'designation needed');
  assert(!(await a.applyAsAmbassador('amb1', { designation: 'Asst Prof', affiliation: 'MITS', linkedin: 'javascript:alert(1)' })).ok, 'safe link only');
  const r1 = await a.applyAsAmbassador('amb1', { designation: 'Assistant Professor, CSE (AI & ML)', affiliation: 'MITS', city: 'Madanapalle', showOnSite: 'true' }, { bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), mimeType: 'image/jpeg' });
  assert(r1.ok);
  const amb = r1.ok ? r1.ambassador : null!;
  assert.match(amb.code, /^PRIYA[A-Z0-9]{4}$/);
  assert.equal(amb.status, 'pending');
  assert.equal((await a.publicAmbassadors()).length, 0, 'not shown before approval');

  // Referrals do not count before approval
  assert.equal(await a.recordReferral(amb.code, 'u0'), false);
  assert.equal(await a.recordClick(amb.code, 'v1'), null);
  await a.adminUpdateAmbassador(amb.id, { status: 'approved' });

  // Clicks: once per visitor per day; bad codes ignored
  await a.recordClick(amb.code.toLowerCase(), 'v1'); await a.recordClick(amb.code, 'v1'); await a.recordClick(amb.code, 'v2');
  assert.equal(await a.recordClick('NOPE', 'v3'), null);
  // Referrals: self-referral and repeats ignored; one referrer per account
  assert.equal(await a.recordReferral(amb.code, 'amb1'), false, 'self');
  for (let i = 0; i < 16; i++) assert.equal(await a.recordReferral(amb.code, `u${i}`), true);
  assert.equal(await a.recordReferral(amb.code, 'u0'), false, 'once');
  const r2 = await a.applyAsAmbassador('amb2', { designation: 'HR', affiliation: 'XYZ University', showOnSite: false });
  assert(r2.ok);
  const amb2 = r2.ok ? r2.ambassador : null!;
  await a.adminUpdateAmbassador(amb2.id, { status: 'approved' });
  assert.equal(await a.recordReferral(amb2.code, 'u1'), false, 'already referred by someone else');
  for (const id of ['amb1', 'unv', 'u15', 'adm', 'x1', 'x2', 'x3', 'x4']) await a.recordReferral(amb2.code, id);

  let mine = await a.myAmbassador('amb1');
  assert.deepEqual({ ...mine!.stats, next: undefined }, { clicks: 2, signups: 16, verified: 15, stars: 2, next: undefined });
  assert.equal(mine!.link, `https://www.acadexmatch.com/r/${amb.code}`);

  // Public list: approved and agreed only; no e-mails or internal fields
  const pub = await a.publicAmbassadors();
  assert.equal(pub.length, 1);
  assert.equal(pub[0].name, 'Dr. Priya Raman');
  assert.equal(pub[0].stars, 2); assert.equal(pub[0].referrals, 15);
  assert(pub[0].photoUrl?.startsWith(`/api/ambassadors/photo/${amb.id}`));
  assert(!JSON.stringify(pub).includes('priya@example.com') && !JSON.stringify(pub).includes('userId'));

  // Rewards: ★1 and ★2 for the candidate, once each
  const g1 = await a.processAmbassadorRewards();
  assert.equal(g1.granted, 2, JSON.stringify(g1));
  const g2 = await a.processAmbassadorRewards();
  assert.equal(g2.granted, 0, 'each star rewarded once');
  const pays = await withDb(null, db => (db[STORAGE_KEYS.PAYMENTS] as { userId: string; product: string; aiFeature?: string; amount: number; source: string; grantReason: string }[]));
  const mineP = pays.filter(p => p.userId === 'amb1');
  assert.equal(mineP.filter(p => p.product === 'ai_resume').length, 1, '★1: AI resume session');
  assert.equal(mineP.filter(p => p.aiFeature === 'cover_letter').length, 3, '★2: 3 cover letters');
  assert.equal(mineP.filter(p => p.aiFeature === 'mock_interview').length, 1, '★2: 1 mock interview');
  assert(mineP.every(p => p.amount === 0 && p.source === 'complimentary' && /^Ambassador reward: ★[12]/.test(p.grantReason)));
  mine = await a.myAmbassador('amb1');
  assert.deepEqual(mine!.rewards.map(r => [r.star, r.ok]).sort(), [[1, true], [2, true]]);

  // Paused: link stops counting; resumed: counts again
  await a.adminUpdateAmbassador(amb.id, { status: 'paused' });
  assert.equal(await a.recordClick(amb.code, 'v9'), null);
  assert.equal((await a.publicAmbassadors()).length, 0);
  await a.adminUpdateAmbassador(amb.id, { status: 'approved' });

  // Admin list has counts and e-mails; delete removes the record
  const adm = await a.adminAmbassadors();
  assert.equal(adm.length, 2);
  assert.equal(adm.find(x => x.id === amb2.id)!.stats.verified, 2, 'only existing, verified accounts count (amb1, adm), not unverified or missing ones');
  assert(await a.deleteAmbassador(amb2.id));
  assert.equal((await a.adminAmbassadors()).length, 1);
  assert(STAR_THRESHOLDS.length === 5);
  console.log('ambassadors: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
