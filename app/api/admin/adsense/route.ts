import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin } from '@/lib/server/auth';
import { adsSettings, saveAdsSettings } from '@/lib/server/adsense';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Administrator: Google AdSense settings (publisher ID, on/off, Auto ads, ad units, page groups). */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return NextResponse.json(await adsSettings(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const r = await saveAdsSettings(body && typeof body === 'object' ? body : {});
  return NextResponse.json(r, { status: r.ok ? 200 : 400 });
}
