import { NextResponse } from 'next/server';
import { publicAmbassadors } from '@/lib/server/ambassadors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Approved ambassadors who agreed to be shown (home and About pages). */
export async function GET() {
  const list = await publicAmbassadors().catch(() => []);
  return NextResponse.json(list, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
