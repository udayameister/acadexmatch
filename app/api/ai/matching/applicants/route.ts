import { NextRequest, NextResponse } from 'next/server';
import { currentUserId } from '@/lib/server/auth';
import { rankApplicants, MatchError } from '@/lib/server/matching';
import { overLimit } from '@/lib/server/rateWindow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET ?jobId= — institution staff: applicants for their own vacancy, ranked with evidence (assistance only). */
export async function GET(req: NextRequest) {
  const uid = await currentUserId(req);
  if (!uid) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (overLimit(`rank:${uid}`, 60, 10 * 60_000)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  try { return NextResponse.json(await rankApplicants(uid, String(req.nextUrl.searchParams.get('jobId') || '')), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) {
    if (e instanceof MatchError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('[AcadeXMatch] Applicant ranking failed', e);
    return NextResponse.json({ error: 'Could not rank the applicants.' }, { status: 424 });
  }
}
