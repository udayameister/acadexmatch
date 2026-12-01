import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin, currentUserId } from '@/lib/server/auth';
import { healthChecks, serviceIssues, activeServices, currentFees, feeHistory, saveFees } from '@/lib/server/serviceCentre';
import { reapplyPayment, reconcilePayments, grantService, endAdminTest, razorpayConfigured, type GrantInput } from '@/lib/server/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Administrator: health of every paid service, problems to fix, active services, all fees and their history. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const [checks, issues, active, fees, history] = await Promise.all([healthChecks(), serviceIssues(), activeServices(), currentFees(), feeHistory()]);
  return NextResponse.json({ checks, issues, active, fees, history }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Actions: fees · fix (paymentId) · reconcile · grant · end (paymentId). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const adminId = (await currentUserId(req))!;
  const body = await req.json().catch(() => ({}));
  const done = (r: { ok: boolean }) => NextResponse.json(r, { status: r.ok ? 200 : 400 });
  switch (body.action) {
    case 'fees': return done(await saveFees(adminId, body.fees));
    case 'fix': return done(await reapplyPayment(String(body.paymentId || '')));
    case 'reconcile':
      if (!razorpayConfigured()) return done({ ok: false, error: 'Razorpay is not connected.' } as { ok: boolean });
      return done({ ok: true, ...(await reconcilePayments()) });
    case 'grant': {
      const g = (body.grant || {}) as Partial<GrantInput>;
      return done(await grantService(adminId, {
        product: g.product as GrantInput['product'], reason: String(g.reason || ''),
        email: g.email ? String(g.email) : undefined, jobId: g.jobId ? String(g.jobId) : undefined, eventId: g.eventId ? String(g.eventId) : undefined,
        instituteId: g.instituteId ? String(g.instituteId) : undefined, aiFeature: g.aiFeature ? String(g.aiFeature) : undefined,
        uses: g.uses == null || g.uses === ('' as unknown) ? undefined : Number(g.uses), days: g.days == null || g.days === ('' as unknown) ? undefined : Number(g.days), months: g.months == null || g.months === ('' as unknown) ? undefined : Number(g.months),
      }));
    }
    case 'end': return done(await endAdminTest(String(body.paymentId || '')));
    default: return done({ ok: false, error: 'Unknown action.' } as { ok: boolean });
  }
}
