/* Admin service control centre: npx tsx tests/service-centre.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-svc-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS, DEFAULT_PLAN_SETTINGS } = await import('../lib/storage');
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const plus = (d: number) => { const x = new Date(); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({
    [STORAGE_KEYS.USERS]: [
      { id: 'admin1', role: 'super_admin', name: 'Admin', email: 'info@acadexmatch.com', emailVerified: true, createdAt: '2026-11-01' },
      { id: 'hr1', role: 'institute_admin', name: 'HR', email: 'hr@xyz.ac.in', emailVerified: true, instituteId: 'inst1', createdAt: '2026-11-01' },
      { id: 'cand1', role: 'candidate', name: 'Priya', email: 'priya@example.com', emailVerified: true, createdAt: '2026-11-01' },
    ],
    [STORAGE_KEYS.INSTITUTES]: [{ id: 'inst1', name: 'XYZ University', aisheCode: 'U-0001', verificationStatus: 'verified' }],
    [STORAGE_KEYS.JOBS]: [
      { id: 'job1', instituteId: 'inst1', instituteName: 'XYZ University', title: 'Assistant Professor CSE', status: 'published', postedAt: now },
      { id: 'job2', instituteId: 'inst1', instituteName: 'XYZ University', title: 'Professor ECE', status: 'published', postedAt: now },
    ],
    [STORAGE_KEYS.EVENTS]: [{ id: 'ev1', kind: 'fdp', title: 'FDP on GNNs', organizer: 'XYZ', createdBy: 'hr1', status: 'awaiting_payment', startDate: plus(10), endDate: plus(12) }],
    [STORAGE_KEYS.PAYMENTS]: [
      // Paid online, but the promotion never reached the vacancy (e.g. a crash between steps).
      { id: 'paid-broken', userId: 'hr1', userName: 'HR', userEmail: 'hr@xyz.ac.in', product: 'featured_listing', jobId: 'job2', jobTitle: 'Professor ECE', days: 30, amount: 1999, currency: 'INR', months: 0, status: 'paid', paidAt: now, activeUntil: plus(30), razorpayOrderId: 'order_x', createdAt: now, source: 'razorpay' },
      // Unfinished order from an hour ago.
      { id: 'stuck1', userId: 'hr1', userName: 'HR', userEmail: 'hr@xyz.ac.in', product: 'urgent_listing', jobId: 'job1', amount: 499, currency: 'INR', months: 0, status: 'created', razorpayOrderId: 'order_y', createdAt: new Date(Date.now() - 3600_000).toISOString(), source: 'razorpay' },
    ],
    [STORAGE_KEYS.PLAN_SETTINGS]: { ...DEFAULT_PLAN_SETTINGS, featuredPriceInr: 1999, featuredDays: 30, urgentPriceInr: 499, urgentDays: 14, institutionDurationMonths: 12, eventPriceInr: 500, conferencePriceInr: 1000 },
  }));
  const F = await import('../lib/serviceFees');
  const C = await import('../lib/server/serviceCentre');
  const P = await import('../lib/server/payments');
  const { withDb } = await import('../lib/server/db');
  type Pay = import('../types').Payment;
  const db = () => withDb(null, d => d) as Promise<Record<string, unknown>>;

  // ---- Fees model
  const fees = await C.currentFees();
  assert.equal(fees.featured.price, 1999);
  assert.equal(fees.events.event, 500);
  assert.equal(F.validateFees(fees), null, 'current fees are valid');
  assert(F.validateFees({ ...fees, featured: { price: 0, days: 30 } })?.includes('Featured'), 'price 0 rejected for a paid service');
  assert(F.validateFees({ ...fees, aiResume: { ...fees.aiResume, premiumPrice: fees.aiResume.price + 1 } }), 'premium price above full price rejected');
  const free = JSON.parse(JSON.stringify(fees)); free.aiTools.cover_letter.price = 0;
  assert.equal(F.validateFees(free), null, 'a candidate AI feature may be free');

  // ---- Save fees (non-admin refused; partial input keeps the rest; history + audit)
  assert(!(await C.saveFees('hr1', { featured: { price: 2499 } })).ok, 'only the admin changes fees');
  const bad = await C.saveFees('admin1', { events: { event: -5 } });
  assert(!bad.ok, 'invalid fee rejected');
  const sv = await C.saveFees('admin1', { featured: { price: 2499, days: 45 }, events: { event: 600 } });
  assert(sv.ok && sv.changes.length === 3, JSON.stringify(sv));
  const after = await C.currentFees();
  assert.equal(after.featured.price, 2499); assert.equal(after.featured.days, 45); assert.equal(after.events.event, 600);
  assert.equal(after.urgent.price, 499, 'untouched fee kept'); assert.equal(after.events.conference, 1000);
  const hist = await C.feeHistory();
  assert(hist.some(h => h.label === 'Featured vacancy price' && h.from === '₹1,999' && h.to === '₹2,499' && h.by === 'info@acadexmatch.com'));
  const same = await C.saveFees('admin1', { featured: { price: 2499 } });
  assert(same.ok && same.changes.length === 0, 'no-op save records nothing');

  // ---- Issues: the broken paid promotion and the unfinished order are found
  const issues = await C.serviceIssues();
  const broken = issues.find(i => i.paymentId === 'paid-broken');
  assert(broken && broken.fix === 'reapply' && broken.severity === 'error', JSON.stringify(issues));
  assert(issues.some(i => i.id === 'stuck-orders' && i.fix === 'reconcile'));

  // ---- Fix: restores the paid time exactly, and never adds it twice
  const fx = await P.reapplyPayment('paid-broken');
  assert(fx.ok && /restored/.test(fx.note || ''), JSON.stringify(fx));
  let d = await db();
  assert.equal((d[STORAGE_KEYS.JOBS] as { id: string; featuredUntil?: string }[]).find(j => j.id === 'job2')!.featuredUntil, plus(30));
  const again = await P.reapplyPayment('paid-broken');
  assert(again.ok && /Nothing to fix/.test(again.note || ''));
  d = await db();
  assert.equal((d[STORAGE_KEYS.JOBS] as { id: string; featuredUntil?: string }[]).find(j => j.id === 'job2')!.featuredUntil, plus(30), 'not extended twice');
  assert(!(await C.serviceIssues()).some(i => i.paymentId === 'paid-broken'), 'issue gone after the fix');

  // ---- Complimentary grants
  assert(!(await P.grantService('admin1', { product: 'featured_listing', jobId: 'job1', reason: '' })).ok, 'a reason is required');
  assert(!(await P.grantService('hr1', { product: 'featured_listing', jobId: 'job1', reason: 'goodwill' })).ok, 'only the admin grants');
  const g1 = await P.grantService('admin1', { product: 'featured_listing', jobId: 'job1', days: 7, reason: 'Checkout failed twice' });
  assert(g1.ok, JSON.stringify(g1));
  if (g1.ok) {
    const p = g1.payments[0];
    assert.equal(p.amount, 0); assert.equal(p.listPrice, 2499); assert.equal(p.source, 'complimentary'); assert.equal(p.userId, 'hr1', 'recorded for the institution admin');
    assert.equal(p.activeUntil, plus(7)); assert.equal(p.grantReason, 'Checkout failed twice');
  }
  const g2 = await P.grantService('admin1', { product: 'institution_premium', instituteId: 'inst1', months: 3, reason: 'Pilot partner' });
  assert(g2.ok && g2.payments[0].months === 3);
  d = await db();
  assert.equal((d[STORAGE_KEYS.INSTITUTES] as { subscription?: { status: string } }[])[0].subscription?.status, 'active');
  const g3 = await P.grantService('admin1', { product: 'event_listing', eventId: 'ev1', reason: 'Partner FDP' });
  assert(g3.ok);
  d = await db();
  const ev = (d[STORAGE_KEYS.EVENTS] as { paidAt?: string; status: string }[])[0];
  assert(ev.paidAt && ev.status === 'under_review', 'listing marked paid and sent for review');
  assert(!(await P.grantService('admin1', { product: 'event_listing', eventId: 'ev1', reason: 'again' })).ok, 'cannot pay a listing twice');
  const g4 = await P.grantService('admin1', { product: 'ai_addon', email: 'PRIYA@example.com', aiFeature: 'cover_letter', uses: 3, reason: 'Complaint #4' });
  assert(g4.ok && g4.payments.length === 3 && g4.payments.every(p => p.userId === 'cand1'));
  assert(!(await P.grantService('admin1', { product: 'ai_addon', email: 'hr@xyz.ac.in', aiFeature: 'cover_letter', reason: 'x y z' })).ok, 'AI uses only for candidates');
  assert(!(await P.grantService('admin1', { product: 'ai_addon', email: 'priya@example.com', aiFeature: 'cover_letter', uses: 50, reason: 'too many' })).ok, 'at most 20 uses');

  // The AI module counts the granted uses as paid credits…
  const AT = await import('../lib/server/aiTools');
  const st = await AT.status('cand1', 'cover_letter') as { credits: number };
  assert.equal(st.credits, 3, 'granted uses are ready to use');
  // Ending one granted use removes that credit.
  await P.endAdminTest(g4.ok ? g4.payments[0].id : '');
  assert.equal((await AT.status('cand1', 'cover_letter') as { credits: number }).credits, 2, 'an ended use is no longer counted');

  // ---- Active list and ending a complimentary service
  const active = await C.activeServices();
  const row = active.find(a => g1.ok && a.paymentId === g1.payments[0].id) || active.find(a => a.source === 'Complimentary' && /Featured/.test(a.label));
  assert(row && row.endable && row.reason === 'Checkout failed twice', JSON.stringify(active.slice(0, 3)));
  assert(active.some(a => a.paymentId === 'paid-broken' && !a.endable), 'paid services are not ended from here (refund instead)');
  const end = await P.endAdminTest(row!.paymentId);
  assert(end.ok);
  d = await db();
  assert(!(d[STORAGE_KEYS.JOBS] as { id: string; featuredUntil?: string | null }[]).find(j => j.id === 'job1')!.featuredUntil, 'promotion taken off');
  assert(!(await P.endAdminTest('paid-broken')).ok, 'a real payment cannot be ended without a refund');
  assert(!(await C.activeServices()).some(a => a.paymentId === row!.paymentId), 'ended service leaves the list');

  // ---- Health checks report missing Razorpay as a problem
  const checks = await C.healthChecks();
  assert.equal(checks.find(c => c.id === 'razorpay')!.state, 'error');

  // ---- Revenue stays clean: complimentary services charge nothing
  const pays = (d[STORAGE_KEYS.PAYMENTS] as Pay[]).filter(p => p.source === 'complimentary');
  assert(pays.length >= 6 && pays.every(p => p.amount === 0));
  console.log('service-centre: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
