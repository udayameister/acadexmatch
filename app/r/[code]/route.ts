import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { clientIp } from '@/lib/server/security';
import { recordClick, REF_COOKIE } from '@/lib/server/ambassadors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** An ambassador's referral link: counts the visit, remembers the code for 30 days and opens sign-up. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // The visitor is identified only by a one-way hash of address + browser, for the once-a-day click count.
  const visitor = createHash('sha256').update(`${clientIp(req)}|${req.headers.get('user-agent') || ''}`).digest('hex').slice(0, 24);
  const bot = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slackbot|linkedinbot|telegrambot|twitterbot/i.test(req.headers.get('user-agent') || '');
  const a = bot ? null : await recordClick(code, visitor).catch(() => null);
  const res = NextResponse.redirect(new URL(a ? `/register?ref=${a.code}` : '/', req.nextUrl.origin), 302);
  if (a) res.cookies.set(REF_COOKIE, a.code, { path: '/', maxAge: 30 * 86400, httpOnly: true, sameSite: 'lax', secure: req.nextUrl.protocol === 'https:' });
  return res;
}
