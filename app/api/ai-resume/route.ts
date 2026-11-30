import { NextRequest, NextResponse } from 'next/server';
import { badOrigin, currentUserId, sameOrigin } from '@/lib/server/auth';
import { allow } from '@/lib/server/security';
import { overview, startSession, getSession, setJob, chat, build, improve, publicSession, setCv, setTemplate } from '@/lib/server/aiResume';
import { getDraft } from '@/lib/server/resumes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const noStore = { 'Cache-Control': 'no-store' };

/** GET: price, credits and sessions; ?id= one session (chat, runs). */
export async function GET(req: NextRequest) {
  const userId = await currentUserId(req);
  if (!userId) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  const id = req.nextUrl.searchParams.get('id');
  if (id) {
    const r = await getSession(userId, id);
    if (!('session' in r)) return NextResponse.json({ error: r.error }, { status: r.status });
    const draft = r.session.draftId ? await getDraft(userId, r.session.draftId) : null;
    return NextResponse.json({ session: publicSession(r.session), draft }, { headers: noStore });
  }
  const o = await overview(userId);
  return 'error' in o ? NextResponse.json({ error: o.error }, { status: o.status }) : NextResponse.json(o, { headers: noStore });
}

/** POST actions: start | job | message | build | improve | template; multipart upload = the candidate's CV. */
export async function POST(req: NextRequest) {
  const multipart = (req.headers.get('content-type') || '').includes('multipart/form-data');
  // JSON actions must be JSON (blocks cross-site form posts); the CV upload is multipart, so it only needs the same origin.
  if (multipart ? !sameOrigin(req) : badOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const userId = await currentUserId(req);
  if (!userId) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (!allow(`ai-resume:${userId}`, 30, 60_000)) return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  if (multipart) {
    // Upload of the candidate's existing CV.
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!form || !(file instanceof File)) return NextResponse.json({ error: 'Choose a PDF or Word file.' }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'The CV must be 5 MB or smaller.' }, { status: 400 });
    const r = await setCv(userId, String(form.get('id') || ''), { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ ok: true, session: publicSession(r.session) });
  }
  const raw = await req.text();
  if (raw.length > 30_000) return NextResponse.json({ error: 'That is too long.' }, { status: 400 });
  const b = (() => { try { return JSON.parse(raw); } catch { return {}; } })() as { action?: string; id?: string; text?: string; template?: string };
  const id = String(b.id || '');
  const r =
    b.action === 'start' ? await startSession(userId)
      : b.action === 'job' ? await setJob(userId, id, String(b.text || ''))
        : b.action === 'message' ? await chat(userId, id, String(b.text || ''))
          : b.action === 'build' ? await build(userId, id)
            : b.action === 'improve' ? await improve(userId, id)
              : b.action === 'template' ? await setTemplate(userId, id, String(b.template || ''))
              : { ok: false as const, error: 'Unknown action', status: 400 };
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const { session, ...rest } = r;
  const fresh = await getSession(userId, session.id);
  const s2 = 'session' in fresh ? fresh.session : session;
  const draft = s2.draftId ? await getDraft(userId, s2.draftId) : null;
  return NextResponse.json({ ...rest, ok: true, session: publicSession(s2), draft });
}
