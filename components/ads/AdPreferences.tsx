'use client';

import React from 'react';
import Link from 'next/link';
import { Megaphone, X } from 'lucide-react';
import { useAds } from './AdsProvider';

/** Footer link to review or change the ad choice (shown only while advertising is on). */
export function AdPreferencesLink({ className = '' }: { className?: string }) {
  const { cfg, openPrefs } = useAds();
  if (!cfg.active) return null;
  return <button type="button" onClick={() => openPrefs(true)} className={className}>Ad preferences</button>;
}

/**
 * Asks once, on pages that show ads, whether Google may personalise them. Until the visitor chooses
 * "Allow personalised ads", only non-personalised ads are requested. Visitors in the EEA, UK and Switzerland
 * also get Google's certified consent message (set up in AdSense → Privacy & messaging).
 */
export default function AdConsentBar() {
  const { cfg, allowed, consent, setConsent, prefsOpen, openPrefs } = useAds();
  if (!cfg.active || !(prefsOpen || (allowed && consent === null))) return null;
  return (
    <div role="dialog" aria-label="Ad preferences" className="fixed z-40 bottom-24 sm:bottom-3 left-3 right-3 sm:right-auto sm:max-w-md p-4 rounded-2xl bg-white border border-slate-200 shadow-lg text-sm text-slate-700 space-y-3">
      <div className="flex items-start gap-2">
        <Megaphone className="w-4 h-4 mt-0.5 text-gold-600 shrink-0" />
        <p className="flex-1">Our free articles carry Google ads. Google uses cookies to show and measure them. May Google <strong>personalise</strong> ads using your browsing? You can change this any time from “Ad preferences” at the bottom of the page. <Link href="/privacy#advertising" className="underline text-brand-800">Details</Link></p>
        {prefsOpen && consent !== null && <button type="button" aria-label="Close" onClick={() => openPrefs(false)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>}
      </div>
      <div className="flex flex-wrap gap-2 justify-end">
        <button type="button" onClick={() => setConsent('non_personalised')} className={`px-3 py-2 rounded-xl border text-sm font-semibold ${consent === 'non_personalised' ? 'border-brand-900 text-brand-900 bg-brand-50' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>Non-personalised only</button>
        <button type="button" onClick={() => setConsent('personalised')} className={`px-3 py-2 rounded-xl text-sm font-semibold ${consent === 'personalised' ? 'bg-brand-800 text-white' : 'bg-brand-900 hover:bg-brand-800 text-white'}`}>Allow personalised ads</button>
      </div>
    </div>
  );
}
