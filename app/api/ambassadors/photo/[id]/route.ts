import { NextRequest, NextResponse } from 'next/server';
import { listAmbassadors, photoBlobId } from '@/lib/server/ambassadors';
import { getBlob } from '@/lib/server/persist';
import { currentUserId, requireAdmin } from '@/lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Photos of ambassadors shown on the site are public; others only for the ambassador and the administrator. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = (await listAmbassadors()).find(x => x.id === id);
  if (!a?.photoFile || !a.mimeType) return new NextResponse('Not found', { status: 404 });
  const isPublic = a.status === 'approved' && a.showOnSite;
  if (!isPublic && (await currentUserId(req)) !== a.userId && (await requireAdmin(req))) return new NextResponse('Not found', { status: 404 });
  const bytes = await getBlob(photoBlobId(a.photoFile)).catch(() => null);
  if (!bytes) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': a.mimeType, 'Cache-Control': isPublic ? 'public, max-age=86400' : 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
