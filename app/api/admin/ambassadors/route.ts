import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin } from '@/lib/server/auth';
import { adminAmbassadors, adminUpdateAmbassador, deleteAmbassador, processAmbassadorRewards } from '@/lib/server/ambassadors';
import { STAR_REWARDS, STAR_THRESHOLDS } from '@/lib/ambassadors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return NextResponse.json({ ambassadors: await adminAmbassadors(), thresholds: STAR_THRESHOLDS, rewards: STAR_REWARDS }, { headers: { 'Cache-Control': 'no-store' } });
}

/** POST { action: 'update', id, status?, showOnSite?, adminNote? } | { action: 'delete', id } | { action: 'rewards' } */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  if (b.action === 'update') {
    const r = await adminUpdateAmbassador(String(b.id || ''), { status: b.status, showOnSite: b.showOnSite, adminNote: b.adminNote });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    if (b.status === 'approved') await processAmbassadorRewards().catch(() => undefined);
  } else if (b.action === 'delete') {
    if (!(await deleteAmbassador(String(b.id || '')))) return NextResponse.json({ error: 'Ambassador not found.' }, { status: 404 });
  } else if (b.action === 'rewards') {
    const r = await processAmbassadorRewards();
    return NextResponse.json({ ...r, ambassadors: await adminAmbassadors() });
  } else return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  return NextResponse.json({ ambassadors: await adminAmbassadors() });
}
