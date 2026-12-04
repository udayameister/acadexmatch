import { NextRequest, NextResponse } from 'next/server';
import { currentUserId, sameOrigin } from '@/lib/server/auth';
import { withDb, accountOf } from '@/lib/server/db';
import { createOrder, razorpayPublic } from '@/lib/server/payments';
import { CANDIDATE_PREMIUM_FREE, STORAGE_KEYS, DEFAULT_PLAN_SETTINGS, freeOfferFor } from '@/lib/storage';
import type { PlanSettings } from '@/types';

const OFFER_PRODUCTS = ['featured_listing', 'urgent_listing', 'event_listing', 'conference_listing', 'ai_resume', 'ai_addon'];

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function isSuperAdmin(req: NextRequest): Promise<boolean> {
  const id = await currentUserId(req).catch(() => null);
  return !!id && (await withDb(id, db => accountOf(db, id)?.role === 'super_admin'));
}

/** Whether online payment is available (public: key id only, never the secret). */
export async function GET(req: NextRequest) {
  // The platform administrator can test every paid service free of charge, even before Razorpay is connected.
  const adminFree = await isSuperAdmin(req);
  const pub = razorpayPublic();
  const s = await withDb(null, db => ({ ...DEFAULT_PLAN_SETTINGS, ...((db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>) || {}) }));
  const freeOffers = OFFER_PRODUCTS.filter(p => freeOfferFor(p, s));
  return NextResponse.json({ ...pub, configured: pub.configured || adminFree || freeOffers.length > 0, adminFree, freeOffers }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Creates a Razorpay order for { product, plan?, jobId? }. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const userId = await currentUserId(req);
  if (!userId) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const PRODUCTS = ['candidate_premium', 'institution_premium', 'featured_listing', 'urgent_listing', 'event_listing', 'conference_listing', 'donation', 'ai_resume', 'ai_addon'] as const;
  const product = PRODUCTS.includes(body.product) ? (body.product as (typeof PRODUCTS)[number]) : 'candidate_premium';
  if (product === 'candidate_premium' && CANDIDATE_PREMIUM_FREE) return NextResponse.json({ error: 'Premium is free for every candidate. Nothing to pay.' }, { status: 400 });
  const plan = ['monthly', 'yearly', 'scholar'].includes(body.plan) ? body.plan : undefined;
  const r = await createOrder(userId, product, { plan, jobId: typeof body.jobId === 'string' ? body.jobId : undefined, eventId: typeof body.eventId === 'string' ? body.eventId : undefined, amount: product === 'donation' ? Number(body.amount) : undefined, aiFeature: typeof body.aiFeature === 'string' ? body.aiFeature : undefined, instituteId: typeof body.instituteId === 'string' ? body.instituteId : undefined });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status === 502 ? 424 : r.status });
  if (r.free) return NextResponse.json({ free: true, paymentId: r.payment.id, activeUntil: r.payment.activeUntil, listPrice: r.payment.listPrice });
  return NextResponse.json({ keyId: r.keyId, orderId: r.order.id, amount: r.order.amount, currency: r.order.currency, paymentId: r.payment.id, name: r.payment.userName, email: r.payment.userEmail });
}
