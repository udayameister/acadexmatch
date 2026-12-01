/*
 * Google AdSense: shared rules for the browser, the server and the admin console.
 *
 * Ads are OFF until a real publisher ID is supplied (environment variable or admin console) and the
 * administrator switches advertising on. Ads only ever load on approved public content pages; private,
 * sign-in, payment, editing and interactive tool pages are always excluded, whatever the settings say.
 * See docs/ADSENSE.md.
 */

/** Groups of public pages where ads may be shown (each switched on or off by the administrator). */
export type AdPageGroup = 'blog' | 'jobs' | 'events';

export const AD_PAGE_GROUPS: Record<AdPageGroup, { label: string; help: string; defaultOn: boolean }> = {
  blog: { label: 'Blog and guides', help: '/blog and every article — original career, research and publishing guides', defaultOn: true },
  jobs: { label: 'Job listings', help: '/jobs and vacancy pages (one unit below the content, never beside Apply)', defaultOn: false },
  events: { label: 'FDPs, workshops and conferences', help: '/events, event pages and /conferences (never on Post an event)', defaultOn: false },
};
export const AD_PAGE_GROUP_KEYS = Object.keys(AD_PAGE_GROUPS) as AdPageGroup[];

/** Manual ad unit slots created in the AdSense dashboard (Ads → By ad unit). Empty = not created. */
export type AdSlotKey = 'inArticle' | 'display';
export const AD_SLOTS: Record<AdSlotKey, { label: string; help: string }> = {
  inArticle: { label: 'In-article unit', help: 'Shown at the end of a blog article. Create an "In-article ad" in AdSense.' },
  display: { label: 'Display unit', help: 'Shown below lists (blog, jobs, events). Create a responsive "Display ad" in AdSense.' },
};

export interface AdsSettings {
  /** Master switch (the administrator). */
  enabled: boolean;
  /** Publisher ID, e.g. ca-pub-1234567890123456. The environment variable wins when set. */
  publisherId: string;
  /** Auto ads are switched on in the AdSense dashboard; this only tells the site to expect them. */
  autoAds: boolean;
  slots: Partial<Record<AdSlotKey, string>>;
  pages: Partial<Record<AdPageGroup, boolean>>;
}

/** What the browser needs (no secrets: the publisher ID is public by design). */
export interface AdsClientConfig {
  active: boolean;
  client: string;
  autoAds: boolean;
  slots: Partial<Record<AdSlotKey, string>>;
  pages: AdPageGroup[];
}

export const DEFAULT_ADS_SETTINGS: AdsSettings = { enabled: false, publisherId: '', autoAds: false, slots: {}, pages: {} };

/** Google publisher IDs are "ca-pub-" followed by 16 digits. */
export const isPublisherId = (v: unknown): v is string => typeof v === 'string' && /^ca-pub-\d{16}$/.test(v);
/** Ad unit (slot) IDs are numeric, usually 10 digits. */
export const isSlotId = (v: unknown): v is string => typeof v === 'string' && /^\d{8,12}$/.test(v);

/** Normalises "pub-…" or "ca-pub-…" input; returns '' when it is not a valid ID. */
export function cleanPublisherId(v: unknown): string {
  const s = String(v ?? '').trim().replace(/^pub-/, 'ca-pub-');
  return isPublisherId(s) ? s : '';
}

/** ads.txt record for Google (the publisher ID without "ca-"). f08c47fec0942fa0 is Google's certification authority ID. */
export function adsTxtLine(publisherId: string): string {
  return `google.com, ${publisherId.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0`;
}

export function pageGroupOn(s: Pick<AdsSettings, 'pages'>, g: AdPageGroup): boolean {
  const v = s.pages?.[g];
  return typeof v === 'boolean' ? v : AD_PAGE_GROUPS[g].defaultOn;
}

export function clientConfig(s: AdsSettings): AdsClientConfig {
  const active = s.enabled && isPublisherId(s.publisherId);
  return {
    active,
    client: active ? s.publisherId : '',
    autoAds: active && s.autoAds,
    slots: active ? Object.fromEntries(Object.entries(s.slots || {}).filter(([, v]) => isSlotId(v))) : {},
    pages: active ? AD_PAGE_GROUP_KEYS.filter(g => pageGroupOn(s, g)) : [],
  };
}

/** Never ads here: sign-in, accounts, dashboards, payments, editors, interactive tools, admin. */
const BLOCKED = [
  '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/unsubscribe', '/account', '/messages',
  '/candidate', '/institute', '/admin', '/scraper', '/premium', '/invoice', '/offer', '/claim', '/tools', '/salary-calculator',
  '/events/post', '/api',
];

/** Which page group a path belongs to, or null when ads are never allowed there. */
export function pageGroupOf(pathname: string): AdPageGroup | null {
  const p = (pathname || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (BLOCKED.some(b => p === b || p.startsWith(`${b}/`))) return null;
  if (p === '/blog' || /^\/blog\/[^/]+$/.test(p)) return 'blog';
  if (p === '/jobs' || /^\/jobs\/[^/]+$/.test(p)) return 'jobs';
  if (p === '/events' || p === '/conferences' || /^\/events\/[^/]+$/.test(p)) return 'events';
  return null;
}

/** May ads load on this path with this configuration? */
export function adsAllowedOn(cfg: AdsClientConfig | null | undefined, pathname: string): boolean {
  if (!cfg?.active) return false;
  const g = pageGroupOf(pathname);
  return !!g && cfg.pages.includes(g);
}

/** The visitor's choice about personalised ads (kept in their own browser). */
export type AdConsent = 'personalised' | 'non_personalised';
export const AD_CONSENT_KEY = 'acx-ad-consent';
