import { NextRequest, NextResponse } from 'next/server';
import { currentUserId } from '@/lib/server/auth';
import { recommendationsFor, MatchError } from '@/lib/server/matching';
import { overLimit } from '@/lib/server/rateWindow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET ?limit=&page=&all=1 — recommended open vacancies for the signed-in candidate, with match evidence. */
export async function GET(req: NextRequest) {
  const uid = await currentUserId(req);
  if (!uid) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (overLimit(`rec:${uid}`, 60, 10 * 60_000)) return NextResponse.json({ error: 'Too many requests. Try again in a few minutes.' }, { status: 429 });
  const sp = req.nextUrl.searchParams;
  try {
    return NextResponse.json(await recommendationsFor(uid, { limit: Number(sp.get('limit')) || 20, page: Number(sp.get('page')) || 1, includeIneligible: sp.get('all') === '1' }), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof MatchError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('[AcadeXMatch] Recommendations failed', e);
    return NextResponse.json({ error: 'Could not prepare recommendations. Please try again.' }, { status: 424 });
  }
}
