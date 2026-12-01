import { readJson, writeJson } from './persist';
import { DEFAULT_ADS_SETTINGS, AD_PAGE_GROUP_KEYS, AD_SLOTS, cleanPublisherId, isSlotId, clientConfig, type AdsSettings, type AdsClientConfig, type AdSlotKey } from '@/lib/adsense';

const STORE = 'adsense-settings';

/**
 * Publisher ID from the environment, read at run time (bracket access so Next.js does not inline it at build
 * time): NEXT_PUBLIC_GOOGLE_ADSENSE_ID, or GOOGLE_ADSENSE_ID.
 */
export function envPublisherId(): string {
  const env = process.env as Record<string, string | undefined>;
  return cleanPublisherId(env['NEXT_PUBLIC_GOOGLE_' + 'ADSENSE_ID'] || env['GOOGLE_ADSENSE_ID'] || '');
}

/** Saved settings with the environment's publisher ID applied (the environment wins). */
export async function adsSettings(): Promise<AdsSettings & { publisherFromEnv: boolean }> {
  let saved: Partial<AdsSettings> | null = null;
  try { saved = await readJson<Partial<AdsSettings>>(STORE); } catch { saved = null; }
  const s: AdsSettings = { ...DEFAULT_ADS_SETTINGS, ...(saved || {}), slots: { ...(saved?.slots || {}) }, pages: { ...(saved?.pages || {}) } };
  const env = envPublisherId();
  return { ...s, publisherId: env || cleanPublisherId(s.publisherId), publisherFromEnv: !!env };
}

/** For the root layout: never throws; ads stay off when anything is wrong. */
export async function adsClientConfig(): Promise<AdsClientConfig> {
  try { return clientConfig(await adsSettings()); } catch { return clientConfig(DEFAULT_ADS_SETTINGS); }
}

/** Admin: validates and saves. Returns an error for anything that is not a real-looking ID. */
export async function saveAdsSettings(input: Record<string, unknown>): Promise<{ ok: true; settings: AdsSettings & { publisherFromEnv: boolean } } | { ok: false; error: string }> {
  const cur = await adsSettings();
  const next: AdsSettings = { enabled: cur.enabled, publisherId: cur.publisherFromEnv ? '' : cur.publisherId, autoAds: cur.autoAds, slots: { ...cur.slots }, pages: { ...cur.pages } };
  if ('publisherId' in input && !cur.publisherFromEnv) {
    const raw = String(input.publisherId ?? '').trim();
    const id = cleanPublisherId(raw);
    if (raw && !id) return { ok: false, error: 'The publisher ID looks like ca-pub- followed by 16 digits (AdSense → Account → Settings → Account information).' };
    next.publisherId = id;
  }
  if ('slots' in input && input.slots && typeof input.slots === 'object') {
    for (const k of Object.keys(AD_SLOTS) as AdSlotKey[]) {
      const v = String((input.slots as Record<string, unknown>)[k] ?? '').trim();
      if (v && !isSlotId(v)) return { ok: false, error: `${AD_SLOTS[k].label}: an ad unit ID is the number shown as data-ad-slot in the AdSense code.` };
      next.slots[k] = v;
    }
  }
  if ('pages' in input && input.pages && typeof input.pages === 'object') {
    for (const g of AD_PAGE_GROUP_KEYS) { const v = (input.pages as Record<string, unknown>)[g]; if (typeof v === 'boolean') next.pages[g] = v; }
  }
  if (typeof input.autoAds === 'boolean') next.autoAds = input.autoAds;
  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  if (next.enabled && !(cur.publisherFromEnv || next.publisherId)) return { ok: false, error: 'Add your publisher ID before switching advertising on.' };
  await writeJson(STORE, next);
  return { ok: true, settings: await adsSettings() };
}
