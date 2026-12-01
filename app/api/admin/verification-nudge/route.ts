import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin, currentUserId } from '@/lib/server/auth';
import { nudgeSummary, nudgeTargets, composeNudge, sendNudge, DEFAULT_NUDGE } from '@/lib/server/verificationNudge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Administrator: who has not got the verified tick yet, the default message, and past sends. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return NextResponse.json(await nudgeSummary(), { headers: { 'Cache-Control': 'no-store' } });
}

/** POST { action: 'preview', intro, userId? } → the personal message one candidate would get. POST { action: 'send', … } → sends. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  if (b.action === 'preview') {
    const targets = await nudgeTargets();
    const t = targets.find(x => x.userId === b.userId) || targets.find(x => x.status === (b.segment === 'all' ? x.status : b.segment)) || targets[0];
    if (!t) return NextResponse.json({ ok: false, error: 'There is nobody without the tick.' }, { status: 400 });
    return NextResponse.json({ ok: true, to: { name: t.name, email: t.email, status: t.status }, body: composeNudge(t, String(b.intro ?? DEFAULT_NUDGE.intro)).body });
  }
  if (b.action === 'send') {
    const r = await sendNudge((await currentUserId(req))!, { segment: b.segment, subject: b.subject, intro: b.intro, email: b.email !== false, expected: b.expected });
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  return NextResponse.json({ ok: false, error: 'Unknown action.' }, { status: 400 });
}
