import { NextRequest, NextResponse } from 'next/server';
import { currentUserId } from '@/lib/server/auth';
import { matchForJob, MatchError } from '@/lib/server/matching';
import { overLimit } from '@/lib/server/rateWindow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET — the signed-in candidate's match for one vacancy, with the evidence behind it. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const uid = await currentUserId(req);
  if (!uid) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (overLimit(`matchjob:${uid}`, 120, 10 * 60_000)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const { id } = await params;
  try { return NextResponse.json(await matchForJob(uid, id), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) {
    if (e instanceof MatchError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('[AcadeXMatch] Match failed', e);
    return NextResponse.json({ error: 'Could not work out the match.' }, { status: 424 });
  }
}
