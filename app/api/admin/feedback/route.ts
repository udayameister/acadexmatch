import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin } from '@/lib/server/auth';
import { feedbackOverview, updateFeedback, feedbackCsv } from '@/lib/server/feedback';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Administrator: all feedback with summary figures; ?format=csv downloads it. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const o = await feedbackOverview();
  if (req.nextUrl.searchParams.get('format') === 'csv') {
    return new NextResponse('﻿' + feedbackCsv(o.items), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="acadexmatch-feedback-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(o, { headers: { 'Cache-Control': 'no-store' } });
}

/** POST { id, status?, adminNote? } */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  const r = await updateFeedback(String(b.id || ''), { status: b.status, adminNote: b.adminNote });
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
