/* Launch offer: every premium service free for candidates, institutions and events: npx tsx tests/free-offer.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-freeoffer-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  // Razorpay not configured: free offers must work without it.
  delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS, DEFAULT_PLAN_SETTINGS, freeOfferFor, extrasFreeActive } = await import('../lib/storage');
  const now = new Date().toISOString();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const future = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const yearOn = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  const settings = { ...DEFAULT_PLAN_SETTINGS, featuredPriceInr: 1999, featuredDays: 30, urgentPriceInr: 499, urgentDays: 14, conferencePriceInr: 1000, eventPriceInr: 500 };
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [
      { id: 'hr1', role: 'institute_admin', name: 'HR', email: 'hr@xyz.ac.in', emailVerified: true, instituteId: 'inst1', createdAt: '2026-11-01' },
      { id: 'cand1', role: 'candidate', name: 'Priya', email: 'c@example.com', emailVerified: true, createdAt: '2026-11-01' },
    ],
    [STORAGE_KEYS.INSTITUTES]: [{ id: 'inst1', name: 'XYZ University', aisheCode: 'U-0001', verificationStatus: 'verified' }],
    [STORAGE_KEYS.JOBS]: [{ id: 'job1', instituteId: 'inst1', instituteName: 'XYZ University', title: 'Assistant Professor CSE', status: 'published', postedAt: now }],
    [STORAGE_KEYS.EVENTS]: [{ id: 'ev1', kind: 'conference', title: 'ICML India', createdBy: 'hr1', status: 'awaiting_payment', startDate: future, endDate: future }],
    [STORAGE_KEYS.PAYMENTS]: [],
    [STORAGE_KEYS.PLAN_SETTINGS]: settings,
  }));
  const { createOrder, endAdminTest } = await import('../lib/server/payments');
  const { withDb } = await import('../lib/server/db');
  const state = () => withDb(null, d => d) as Promise<Record<string, unknown>>;
  const setOffer = (until: string) => withDb(null, d => { d[STORAGE_KEYS.PLAN_SETTINGS] = { ...(d[STORAGE_KEYS.PLAN_SETTINGS] as object), extrasFreeUntil: until, eventsFreeUntil: until }; }, { write: true });

  // Offer off: paid as before (and without Razorpay, not possible).
  assert.equal(freeOfferFor('featured_listing', settings), false);
  const paid = await createOrder('hr1', 'featured_listing', { jobId: 'job1' });
  assert(!paid.ok && /not set up/.test(paid.error), 'no offer: payment still needed');

  // Offer on.
  await setOffer(yearOn);
  const f = await createOrder('hr1', 'featured_listing', { jobId: 'job1' });
  assert(f.ok && f.free, JSON.stringify(f));
  if (f.ok) {
    assert.equal(f.payment.amount, 0);
    assert.equal(f.payment.listPrice, 1999, 'real price kept for the record');
    assert.equal(f.payment.source, 'complimentary', 'never revenue');
    assert.equal(f.payment.grantReason, 'Free launch offer');
    assert(!f.payment.invoiceNumber, 'no invoice');
  }
  let db = await state();
  const job = (db[STORAGE_KEYS.JOBS] as { featuredUntil?: string }[])[0];
  assert(job.featuredUntil && job.featuredUntil > today, 'featured switched on');

  // A running promotion cannot be stacked for free.
  const again = await createOrder('hr1', 'featured_listing', { jobId: 'job1' });
  assert(!again.ok && /already featured/.test(again.error), JSON.stringify(again));

  // Urgent label also free.
  const u = await createOrder('hr1', 'urgent_listing', { jobId: 'job1' });
  assert(u.ok && u.free);

  // Someone else's vacancy: still refused.
  const other = await createOrder('cand1', 'featured_listing', { jobId: 'job1' });
  assert(!other.ok, 'only institution staff promote');

  // Event listing free (goes to review).
  const ev = await createOrder('hr1', 'conference_listing', { eventId: 'ev1' });
  assert(ev.ok && ev.free, JSON.stringify(ev));
  db = await state();
  const e1 = (db[STORAGE_KEYS.EVENTS] as { status: string; paidAt?: string }[])[0];
  assert.equal(e1.status, 'under_review', 'listing sent for review');

  // Donations are never "free".
  assert.equal(freeOfferFor('donation', { extrasFreeUntil: yearOn, eventsFreeUntil: yearOn }), false);

  // The administrator can end a free service like any complimentary one.
  if (f.ok) {
    const end = await endAdminTest(f.payment.id);
    assert(end.ok && end.payment?.testEnded);
    db = await state();
    assert(!(db[STORAGE_KEYS.JOBS] as { featuredUntil?: string | null }[])[0].featuredUntil, 'featured switched off');
  }

  // Offer ended: paid again.
  await setOffer('2026-01-01');
  assert.equal(extrasFreeActive({ extrasFreeUntil: '2026-01-01' }), false);
  const after = await createOrder('hr1', 'urgent_listing', { jobId: 'job1' });
  assert(!after.ok && /not set up/.test(after.error), 'offer ended: payment needed');

  console.log('free-offer: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
