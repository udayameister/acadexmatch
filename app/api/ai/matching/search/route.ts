import { NextRequest, NextResponse } from 'next/server';
import { currentUserId, sameOrigin } from '@/lib/server/auth';
import { clientIp } from '@/lib/server/security';
import { searchJobs, MatchError } from '@/lib/server/matching';
import { overLimit } from '@/lib/server/rateWindow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST { q, page?, limit? } — semantic search over open vacancies (signed-in candidates also get their match). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const uid = await currentUserId(req).catch(() => null);
  if (overLimit(`search:${uid || clientIp(req)}`, uid ? 60 : 20, 10 * 60_000)) return NextResponse.json({ error: 'Too many searches. Try again in a few minutes.' }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await searchJobs(String(b.q || ''), uid, { page: Number(b.page) || 1, limit: Number(b.limit) || 20 }), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof MatchError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('[AcadeXMatch] Semantic search failed', e);
    return NextResponse.json({ error: 'Search failed. Please try again.' }, { status: 424 });
  }
}
