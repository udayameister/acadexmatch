import { NextRequest, NextResponse } from 'next/server';
import { badOrigin, currentUserId } from '@/lib/server/auth';
import { allow, clientIp } from '@/lib/server/security';
import { isAiFeature } from '@/lib/aiTools';
import { status, publicUnit, getUnit, type Unit } from '@/lib/server/aiTools';
import * as C from '@/lib/server/ai/candidate';
import * as I from '@/lib/server/ai/institution';
import * as F from '@/lib/server/ai/free';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const noStore = { 'Cache-Control': 'no-store' };

/** GET ?feature=… : price, free uses left, paid uses and the person's saved work; &unit=… one saved item. */
export async function GET(req: NextRequest) {
  const f = req.nextUrl.searchParams.get('feature');
  if (!isAiFeature(f)) return NextResponse.json({ error: 'Unknown feature.' }, { status: 400 });
  const userId = await currentUserId(req);
  const unitId = req.nextUrl.searchParams.get('unit');
  if (unitId) {
    if (!userId) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
    const u = await getUnit(userId, unitId, f);
    return u ? NextResponse.json({ unit: publicUnit(u) }, { headers: noStore }) : NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }
  return NextResponse.json(await status(userId, f), { headers: noStore });
}

type R = { ok: false; error: string; status: number } | ({ ok: true; unit?: Unit } & Record<string, unknown>);

/** POST { feature, action, … } — see lib/server/ai/*. */
export async function POST(req: NextRequest) {
  if (badOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const userId = await currentUserId(req);
  const ip = clientIp(req);
  if (!allow(`ai:${userId || ip}`, 20, 60_000)) return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  const raw = await req.text();
  if (raw.length > 40_000) return NextResponse.json({ error: 'That is too long.' }, { status: 400 });
  const b = (() => { try { return JSON.parse(raw); } catch { return {}; } })() as Record<string, unknown>;
  const f = b.feature, a = String(b.action || ''), s = (k: string) => String(b[k] ?? '');
  if (!isAiFeature(f)) return NextResponse.json({ error: 'Unknown feature.' }, { status: 400 });
  const needUser = () => ({ ok: false as const, error: 'Please sign in.', status: 401 });
  const u = userId || '';
  const r: R =
    f === 'exam_assistant' ? await F.examAssistant(userId, ip, s('question'), (['exams', 'funding'].includes(s('scope')) ? s('scope') : 'both') as 'exams')
      : f === 'co_helper' ? await F.writeCos(userId, ip, b as Parameters<typeof F.writeCos>[2])
        : f === 'accreditation' ? await F.accreditationDraft(userId, ip, b as F.AccInput)
          : !userId ? needUser()
            : f === 'cover_letter' ? (a === 'save' ? await C.saveLetter(u, s('unit'), b.letter) : await C.writeCoverLetter(u, ip, s('jobId'), s('note')))
              : f === 'mock_interview' ? (a === 'answer' ? await C.answerMock(u, s('unit'), Number(b.index), s('answer')) : a === 'finish' ? await C.finishMock(u, s('unit')) : a === 'lecture' ? await C.reviewLecture(u, s('unit'), s('topic'), s('plan')) : await C.startMock(u, ip, b as Partial<C.MockSetup>))
                : f === 'statements' ? (a === 'message' ? await C.chatStatements(u, s('unit'), s('text')) : a === 'write' ? await C.writeStatements(u, s('unit')) : a === 'save' ? await C.saveStatements(u, s('unit'), b.research, b.teaching) : await C.startStatements(u, ip))
                  : f === 'paper_profile' ? await C.paperProfile(u, ip, s('orcid'))
                    : f === 'smart_alert' ? await C.parseAlertText(u, ip, s('text'), b.options as Parameters<typeof C.parseAlertText>[3])
                      : f === 'ad_writer' ? await I.writeAd(u, ip, b as Partial<I.AdInput>)
                        : f === 'shortlist' ? await I.shortlist(u, ip, s('jobId'))
                          : await I.interviewQuestions(u, ip, s('appId'));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const { unit, ...rest } = r;
  return NextResponse.json({ ...rest, ...(unit ? { unit: publicUnit(unit) } : {}) }, { headers: noStore });
}
