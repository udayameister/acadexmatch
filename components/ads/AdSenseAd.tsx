'use client';

import React, { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useAds } from './AdsProvider';
import { isPublisherId, isSlotId, type AdSlotKey } from '@/lib/adsense';

export interface AdSenseAdProps {
  /** Ad unit ID from AdSense (data-ad-slot), or the name of a unit saved in the admin console. */
  slot?: string;
  slotKey?: AdSlotKey;
  /** Publisher ID; defaults to the site's configured ID. */
  client?: string;
  /** data-ad-format: 'auto' (responsive display) or 'fluid' (in-article / in-feed). */
  format?: 'auto' | 'fluid' | 'rectangle' | 'horizontal' | 'vertical';
  /** data-ad-layout, e.g. 'in-article'. */
  layout?: string;
  fullWidthResponsive?: boolean;
  /** Space reserved before the ad arrives, to avoid the page jumping (px). */
  minHeight?: number;
  enabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * One AdSense ad unit. Renders nothing unless advertising is on, this page is approved for ads, and a real
 * publisher ID and ad unit ID are configured. Never clicks, refreshes or counts anything itself.
 */
export default function AdSenseAd({ slot, slotKey, client, format = 'auto', layout, fullWidthResponsive = true, minHeight = 250, enabled = true, className = '', style }: AdSenseAdProps) {
  const { cfg, allowed } = useAds();
  const pathname = usePathname();
  const ref = useRef<HTMLModElement>(null);
  const pub = client || cfg.client;
  const unit = slot || (slotKey ? cfg.slots[slotKey] : undefined);
  const show = enabled && allowed && isPublisherId(pub) && isSlotId(unit);

  useEffect(() => {
    const el = ref.current;
    if (!show || !el || el.getAttribute('data-adsbygoogle-status')) return; // pushed once per unit
    try { ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle = (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle || []).push({}); } catch { /* blocked: no ad */ }
  }, [show, pathname]);

  if (!show) return null;
  return (
    <aside className={`acx-ad my-8 ${className}`} aria-label="Advertisement" style={{ minHeight: minHeight + 18 }}>
      <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-1 text-center">Advertisement</p>
      <ins
        key={`${pathname}-${unit}`}
        ref={ref}
        className="adsbygoogle"
        style={{ display: 'block', minHeight, ...(layout === 'in-article' ? { textAlign: 'center' } : {}), ...style }}
        data-ad-client={pub}
        data-ad-slot={unit}
        data-ad-format={format}
        {...(layout ? { 'data-ad-layout': layout } : {})}
        {...(fullWidthResponsive && format === 'auto' ? { 'data-full-width-responsive': 'true' } : {})}
      />
    </aside>
  );
}
