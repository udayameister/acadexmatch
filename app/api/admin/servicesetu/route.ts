import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin } from '@/lib/server/auth';
import { getSsStore, nowIst, runServiceSetu, ssDuplicatesFor, ssRunning, todayIst, updateSsStore, type SsStore } from '@/lib/server/servicesetuEngine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** ServiceSetu import, for the platform administrator only (checked on every request). */
async function denied(req: NextRequest): Promise<NextResponse | null> {
  if (req.method !== 'GET' && !sameOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  return requireAdmin(req);
}

async function view(s: SsStore) {
  const { seen, ...rest } = s;
  const duplicates = await ssDuplicatesFor(s).catch(() => ({}));
  return NextResponse.json({ ...rest, duplicates, seenCount: seen.length, running: ssRunning(), today: todayIst() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest) {
  const no = await denied(req);
  if (no) return no;
  return view(await getSsStore());
}

type Body =
  | { action: 'run' }
  | { action: 'decide'; ids: string[]; status: 'approved' | 'rejected'; reason?: string }
  | { action: 'reopen'; ids: string[] }
  | { action: 'edit'; id: string; title?: string; applicationDeadline?: string | null }
  | { action: 'clearDecided' }
  | { action: 'settings'; dailyEnabled?: boolean; dailyTime?: string; lookbackDays?: number; maxJobs?: number };

export async function POST(req: NextRequest) {
  const no = await denied(req);
  if (no) return no;
  const body = await req.json().catch(() => null) as Body | null;
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const ids = (x: unknown) => new Set(Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string').slice(0, 500) : []);

  switch (body.action) {
    case 'run':
      if (ssRunning()) return NextResponse.json({ error: 'ServiceSetu is already being read.' }, { status: 409 });
      runServiceSetu('manual').catch(err => console.error('[AcadeXMatch] ServiceSetu run failed', err));
      break;
    case 'decide': {
      const set = ids(body.ids);
      if (body.status !== 'approved' && body.status !== 'rejected') return NextResponse.json({ error: 'Invalid decision' }, { status: 400 });
      const reason = typeof body.reason === 'string' ? body.reason.slice(0, 40) : undefined;
      await updateSsStore(s => { for (const q of s.queue) if (set.has(q.id)) { q.status = body.status; q.decidedAt = nowIst(); q.reason = body.status === 'rejected' ? reason : undefined; } });
      break;
    }
    case 'reopen': {
      const set = ids(body.ids);
      await updateSsStore(s => { for (const q of s.queue) if (set.has(q.id)) { q.status = 'pending'; q.decidedAt = undefined; q.reason = undefined; } });
      break;
    }
    case 'edit': {
      const title = typeof body.title === 'string' ? body.title.replace(/\s+/g, ' ').trim().slice(0, 200) : undefined;
      const date = body.applicationDeadline;
      if (date !== undefined && date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'Enter the last date as a date.' }, { status: 400 });
      if (title !== undefined && title.length < 3) return NextResponse.json({ error: 'Enter a post name.' }, { status: 400 });
      await updateSsStore(s => {
        const q = s.queue.find(x => x.id === body.id && x.status === 'pending');
        if (!q) return;
        if (title !== undefined) q.job.title = title;
        if (date !== undefined) { q.job.applicationDeadline = date; q.job.deadlineText = null; q.issues = q.issues.filter(i => !/^Last date not found|^No fixed last date/.test(i)); }
      });
      break;
    }
    case 'clearDecided':
      await updateSsStore(s => { s.queue = s.queue.filter(q => q.status === 'pending'); });
      break;
    case 'settings':
      await updateSsStore(s => {
        if (typeof body.dailyEnabled === 'boolean') s.settings.dailyEnabled = body.dailyEnabled;
        if (typeof body.dailyTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.dailyTime)) {
          if (body.dailyTime !== s.settings.dailyTime) s.settings.lastDailyRunDate = undefined;
          s.settings.dailyTime = body.dailyTime;
        }
        if (Number.isFinite(body.lookbackDays)) s.settings.lookbackDays = Math.min(30, Math.max(1, Math.round(body.lookbackDays!)));
        if (Number.isFinite(body.maxJobs)) s.settings.maxJobs = Math.min(500, Math.max(10, Math.round(body.maxJobs!)));
      });
      break;
    default:
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }
  return view(await getSsStore());
}
