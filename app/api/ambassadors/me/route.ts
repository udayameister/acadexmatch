import { NextRequest, NextResponse } from 'next/server';
import { currentUserId, sameOrigin } from '@/lib/server/auth';
import { overLimit } from '@/lib/server/rateWindow';
import { applyAsAmbassador, MAX_PHOTO_BYTES, myAmbassador, sniffImage } from '@/lib/server/ambassadors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The signed-in user's ambassador record (null if they have not applied). */
export async function GET(req: NextRequest) {
  const uid = await currentUserId(req);
  if (!uid) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  return NextResponse.json({ ambassador: await myAmbassador(uid) }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Apply, or update your details (multipart: name, designation, affiliation, city, bio, linkedin, showOnSite, photo, removePhoto). */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const uid = await currentUserId(req);
  if (!uid) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (overLimit(`amb-apply:${uid}`, 10, 60 * 60 * 1000)) return NextResponse.json({ error: 'Too many changes. Please try again later.' }, { status: 429 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  let photo: { bytes: Buffer; mimeType: string } | null = null;
  const file = form.get('photo');
  if (file && typeof file !== 'string' && file.size > 0) {
    if (file.size > MAX_PHOTO_BYTES) return NextResponse.json({ error: 'The photo must be 2 MB or smaller.' }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = sniffImage(bytes);
    if (!mimeType) return NextResponse.json({ error: 'The photo must be a JPG, PNG or WebP image.' }, { status: 400 });
    photo = { bytes, mimeType };
  }
  const r = await applyAsAmbassador(uid, {
    name: form.get('name'), designation: form.get('designation'), affiliation: form.get('affiliation'), city: form.get('city'),
    bio: form.get('bio'), linkedin: form.get('linkedin'), showOnSite: form.get('showOnSite'),
  }, photo, form.get('removePhoto') === '1');
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ambassador: await myAmbassador(uid) });
}
