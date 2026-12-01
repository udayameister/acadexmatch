/* Administrator tests every paid service free of charge: npx tsx tests/admin-test-payments.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-admintest-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  // Razorpay deliberately not configured: administrator tests must still work, users must not.
  delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS, DEFAULT_PLAN_SETTINGS } = await import('../lib/storage');
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [
      { id: 'admin1', role: 'super_admin', name: 'Admin', email: 'info@acadexmatch.com', emailVerified: true, createdAt: '2026-11-01' },
      { id: 'hr1', role: 'institute_admin', name: 'HR', email: 'hr@xyz.ac.in', emailVerified: true, instituteId: 'inst1', createdAt: '2026-11-01' },
      { id: 'cand1', role: 'candidate', name: 'Priya', email: 'c@example.com', emailVerified: true, createdAt: '2026-11-01' },
    ],
    [STORAGE_KEYS.INSTITUTES]: [{ id: 'inst1', name: 'XYZ University', aisheCode: 'U-0001', verificationStatus: 'verified' }],
    [STORAGE_KEYS.JOBS]: [{ id: 'job1', instituteId: 'inst1', instituteName: 'XYZ University', title: 'Assistant Professor CSE', status: 'published', postedAt: now }],
    [STORAGE_KEYS.EVENTS]: [{ id: 'ev1', kind: 'conference', title: 'ICML India', createdBy: 'admin1', status: 'awaiting_payment', startDate: future, endDate: future }],
    [STORAGE_KEYS.PAYMENTS]: [],
    [STORAGE_KEYS.PLAN_SETTINGS]: { ...DEFAULT_PLAN_SETTINGS, featuredPriceInr: 999, featuredDays: 30, urgentPriceInr: 499, urgentDays: 15, institutionPriceInr: 25000, conferencePriceInr: 1000 },
  }));
  const { createOrder, endAdminTest } = await import('../lib/server/payments');
  const { withDb } = await import('../lib/server/db');
  type P = import('../types').Payment;
  const state = () => withDb(null, d => d) as Promise<Record<string, unknown>>;

  // Users still need Razorpay.
  const u = await createOrder('hr1', 'featured_listing', { jobId: 'job1' });
  assert(!u.ok && /not set up/.test(u.error), 'a user cannot pay without Razorpay');

  // Featured vacancy: admin may promote any published vacancy, free.
  const f = await createOrder('admin1', 'featured_listing', { jobId: 'job1' });
  assert(f.ok && f.free, JSON.stringify(f));
  if (f.ok) {
    assert.equal(f.payment.amount, 0);
    assert.equal(f.payment.listPrice, 999);
    assert.equal(f.payment.source, 'admin_test');
    assert.equal(f.payment.status, 'paid');
    assert(!f.payment.invoiceNumber, 'no invoice for a test');
  }
  let db = await state();
  const job = (db[STORAGE_KEYS.JOBS] as { featuredUntil?: string }[])[0];
  assert(job.featuredUntil && job.featuredUntil > now.slice(0, 10), 'featured switched on');

  // End the test: promotion taken off.
  const e = await endAdminTest(f.ok ? f.payment.id : '');
  assert(e.ok && e.payment?.testEnded);
  db = await state();
  assert(!(db[STORAGE_KEYS.JOBS] as { featuredUntil?: string | null }[])[0].featuredUntil, 'featured switched off');

  // Conference listing.
  const c = await createOrder('admin1', 'conference_listing', { eventId: 'ev1' });
  assert(c.ok && c.free && c.payment.listPrice === 1000);
  db = await state();
  const ev = (db[STORAGE_KEYS.EVENTS] as { paidAt?: string; status: string }[])[0];
  assert(ev.paidAt && ev.status === 'under_review');

  // Institution plan needs a chosen institute.
  const i0 = await createOrder('admin1', 'institution_premium', {});
  assert(!i0.ok && /Choose the institution/.test(i0.error));
  const i1 = await createOrder('admin1', 'institution_premium', { instituteId: 'inst1' });
  assert(i1.ok && i1.free && i1.payment.instituteId === 'inst1');
  db = await state();
  assert.equal((db[STORAGE_KEYS.INSTITUTES] as { subscription?: { status: string } }[])[0].subscription?.status, 'active');

  // Donations are never "free tests".
  const d = await createOrder('admin1', 'donation', { amount: 500 });
  assert(!d.ok, 'a donation is not an admin test');

  // Ending a real payment is refused.
  await withDb(null, (x, ctx) => ctx.set(STORAGE_KEYS.PAYMENTS, [{ id: 'real1', userId: 'hr1', product: 'featured_listing', amount: 999, status: 'paid', source: 'razorpay' }, ...((x[STORAGE_KEYS.PAYMENTS] as P[]) || [])]), { write: true });
  assert(!(await endAdminTest('real1')).ok);

  db = await state();
  const tests = (db[STORAGE_KEYS.PAYMENTS] as P[]).filter(p => p.source === 'admin_test');
  assert.equal(tests.length, 3);
  assert.equal(tests.reduce((a, p) => a + p.amount, 0), 0, 'tests add nothing to revenue');
  console.log('admin-test-payments: all passed');
})().catch(e => { console.error(e); process.exit(1); });
