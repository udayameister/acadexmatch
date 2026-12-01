'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { adsAllowedOn, AD_CONSENT_KEY, type AdConsent, type AdsClientConfig } from '@/lib/adsense';

type AdsWindow = Window & { adsbygoogle?: unknown[] & { requestNonPersonalizedAds?: number; pauseAdRequests?: number } };

interface AdsCtx {
  cfg: AdsClientConfig;
  /** Ads may show on the current page. */
  allowed: boolean;
  consent: AdConsent | null;
  setConsent: (c: AdConsent) => void;
  prefsOpen: boolean;
  openPrefs: (open: boolean) => void;
}

const OFF: AdsClientConfig = { active: false, client: '', autoAds: false, slots: {}, pages: [] };
const Ctx = createContext<AdsCtx>({ cfg: OFF, allowed: false, consent: null, setConsent: () => undefined, prefsOpen: false, openPrefs: () => undefined });
export const useAds = () => useContext(Ctx);

const SCRIPT_ID = 'acx-adsense';

function readConsent(): AdConsent | null {
  try { const v = localStorage.getItem(AD_CONSENT_KEY); return v === 'personalised' || v === 'non_personalised' ? v : null; } catch { return null; }
}

/**
 * Loads the official AdSense script once, and only on approved public pages. Until the visitor allows
 * personalised ads, every request is marked non-personalised. If anything fails (ad blocker, network),
 * the page simply shows no ads.
 */
export default function AdsProvider({ cfg, children }: { cfg: AdsClientConfig; children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const allowed = adsAllowedOn(cfg, pathname);
  const [consent, setConsentState] = useState<AdConsent | null>(null);
  const [prefsOpen, openPrefs] = useState(false);
  const loaded = useRef(false);

  useEffect(() => { setConsentState(readConsent()); }, []);

  useEffect(() => {
    if (!cfg.active || typeof window === 'undefined') return;
    const w = window as AdsWindow;
    if (document.getElementById(SCRIPT_ID)) loaded.current = true;
    if (allowed && !loaded.current) {
      try {
        w.adsbygoogle = w.adsbygoogle || [];
        // No personalised ads before the visitor has said yes (official ad-personalisation setting).
        if (readConsent() !== 'personalised') w.adsbygoogle.requestNonPersonalizedAds = 1;
        const s = document.createElement('script');
        s.id = SCRIPT_ID;
        s.async = true;
        s.crossOrigin = 'anonymous';
        s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cfg.client)}`;
        s.onerror = () => { /* blocked or offline: the site works without ads */ };
        document.head.appendChild(s);
        loaded.current = true;
      } catch { /* never break the page for an ad */ }
    } else if (!allowed && loaded.current && cfg.autoAds) {
      // Auto ads could otherwise stay on a page where ads are not allowed (e.g. sign-in): load it fresh, without ads.
      window.location.reload();
    }
  }, [allowed, cfg]);

  const setConsent = useCallback((c: AdConsent) => {
    const before = readConsent() ?? consent;
    try { localStorage.setItem(AD_CONSENT_KEY, c); } catch { /* private window: the choice lasts for this page only */ }
    const changed = c !== before && (before !== null || c === 'personalised');
    setConsentState(c);
    openPrefs(false);
    // The choice applies to new ad requests: reload once if ads have already been requested on this page.
    if (changed && loaded.current) window.location.reload();
  }, [consent]);

  const value = useMemo(() => ({ cfg, allowed, consent, setConsent, prefsOpen, openPrefs }), [cfg, allowed, consent, setConsent, prefsOpen]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
