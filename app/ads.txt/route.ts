import { adsSettings } from '@/lib/server/adsense';
import { adsTxtLine } from '@/lib/adsense';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * https://www.acadexmatch.com/ads.txt — authorises Google to sell ads on this site. Published as soon as a real
 * publisher ID is saved (AdSense checks it during review, before ads are switched on). No ID → 404, never a guess.
 */
export async function GET() {
  const s = await adsSettings().catch(() => null);
  if (!s?.publisherId) return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  return new Response(`${adsTxtLine(s.publisherId)}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
