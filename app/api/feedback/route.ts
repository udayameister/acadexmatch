import { NextRequest, NextResponse } from 'next/server';
import { sameOrigin, currentUserId } from '@/lib/server/auth';
import { clientIp } from '@/lib/server/security';
import { overLimit } from '@/lib/server/rateWindow';
import { submitFeedback } from '@/lib/server/feedback';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Anyone: send feedback about the portal (home page form). Five per hour per address. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });
  if (overLimit(`feedback:${clientIp(req)}`, 5, 60 * 60 * 1000)) return NextResponse.json({ ok: false, error: 'Thank you — we have received several responses from you already. Please try again later.' }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const r = await submitFeedback(body || {}, await currentUserId(req));
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
