'use client';

import React, { useEffect, useState } from 'react';
import { ExternalLink, Megaphone, Save } from 'lucide-react';
import { AD_PAGE_GROUPS, AD_PAGE_GROUP_KEYS, AD_SLOTS, adsTxtLine, cleanPublisherId, isSlotId, pageGroupOn, type AdPageGroup, type AdSlotKey, type AdsSettings } from '@/lib/adsense';

type Saved = AdsSettings & { publisherFromEnv: boolean };
const field = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-100';

/** Administrator: Google AdSense — publisher ID, ad units, which public pages may show ads, on/off. */
export default function AdSenseAdminCard() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [form, setForm] = useState<{ publisherId: string; slots: Partial<Record<AdSlotKey, string>>; pages: Partial<Record<AdPageGroup, boolean>>; autoAds: boolean } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const r = await fetch('/api/admin/adsense', { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return;
    const d: Saved = await r.json();
    setSaved(d);
    setForm({ publisherId: d.publisherFromEnv ? '' : d.publisherId, slots: { ...d.slots }, pages: Object.fromEntries(AD_PAGE_GROUP_KEYS.map(g => [g, pageGroupOn(d, g)])), autoAds: d.autoAds });
  };
  useEffect(() => { load(); }, []);

  const post = async (body: Record<string, unknown>, done: string) => {
    setBusy(true); setMsg(null);
    const r = await fetch('/api/admin/adsense', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok && d.ok) { setMsg({ ok: true, text: done }); await load(); } else setMsg({ ok: false, text: d.error || 'Could not save.' });
  };

  if (!saved || !form) return <div className="p-5 rounded-2xl bg-white border border-slate-200 text-sm text-slate-500">Loading advertising settings…</div>;
  const pub = saved.publisherId;
  const pubInput = form.publisherId.trim();
  const pubOk = !pubInput || !!cleanPublisherId(pubInput);
  const slotsOk = Object.values(form.slots).every(v => !v || isSlotId(v.trim()));
  const live = saved.enabled && !!pub;

  return (
    <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Megaphone className="w-4 h-4 text-gold-600" /> Advertising (Google AdSense)</h3>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${live ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>{live ? 'Ads on' : pub ? 'Ready — ads off' : 'Off — no publisher ID'}</span>
      </div>
      <p className="text-xs text-slate-500">Ads appear only on the public pages you tick below — never on sign-in, dashboards, payments, the resume builder, AI tools, free tools or the admin console. Visitors are shown non-personalised ads until they allow personalised ones. Setup steps are in docs/ADSENSE.md.</p>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-700">Publisher ID
            {saved.publisherFromEnv
              ? <p className="mt-1 text-sm text-slate-800"><code>{pub}</code> <span className="text-xs text-slate-500">(from the NEXT_PUBLIC_GOOGLE_ADSENSE_ID environment variable)</span></p>
              : <input value={form.publisherId} onChange={e => setForm({ ...form, publisherId: e.target.value })} placeholder="ca-pub-0000000000000000" className={`${field} mt-1 font-mono ${pubOk ? '' : 'border-crimson-300'}`} />}
          </label>
          <p className="text-[11px] text-slate-500">AdSense → Account → Settings → Account information → Publisher ID.</p>
          {(Object.keys(AD_SLOTS) as AdSlotKey[]).map(k => (
            <label key={k} className="block text-xs font-semibold text-slate-700">{AD_SLOTS[k].label} ID (data-ad-slot)
              <input value={form.slots[k] || ''} onChange={e => setForm({ ...form, slots: { ...form.slots, [k]: e.target.value } })} inputMode="numeric" placeholder="e.g. the 10-digit number from AdSense" className={`${field} mt-1 font-mono ${!form.slots[k] || isSlotId(form.slots[k]!.trim()) ? '' : 'border-crimson-300'}`} />
              <span className="block font-normal text-[11px] text-slate-500 mt-0.5">{AD_SLOTS[k].help} Empty = no unit there.</span>
            </label>
          ))}
        </div>
        <div className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700 mb-1">Pages that may show ads</legend>
            {AD_PAGE_GROUP_KEYS.map(g => (
              <label key={g} className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={!!form.pages[g]} onChange={e => setForm({ ...form, pages: { ...form.pages, [g]: e.target.checked } })} />
                <span><span className="font-semibold text-slate-800">{AD_PAGE_GROUPS[g].label}</span><span className="block text-[11px] text-slate-500">{AD_PAGE_GROUPS[g].help}</span></span>
              </label>
            ))}
          </fieldset>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={form.autoAds} onChange={e => setForm({ ...form, autoAds: e.target.checked })} />
            <span><span className="font-semibold text-slate-800">Auto ads are on in my AdSense account</span><span className="block text-[11px] text-slate-500">Tick only if you switched on Auto ads for acadexmatch.com in AdSense. Google then chooses placements, but only on the pages ticked above.</span></span>
          </label>
          <div className="text-xs p-3 rounded-xl bg-ivory border border-slate-200 space-y-1">
            <p className="font-semibold text-slate-800">ads.txt</p>
            {pub ? <><code className="block break-all">{adsTxtLine(pub)}</code><a href="/ads.txt" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-800 underline">Open /ads.txt <ExternalLink className="w-3 h-3" /></a></> : <p className="text-slate-500">Published automatically once a publisher ID is saved.</p>}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !pubOk || !slotsOk} onClick={() => post({ ...(saved.publisherFromEnv ? {} : { publisherId: pubInput }), slots: Object.fromEntries(Object.entries(form.slots).map(([k, v]) => [k, (v || '').trim()])), pages: form.pages, autoAds: form.autoAds }, 'Advertising settings saved.')} className="px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"><Save className="w-4 h-4" /> Save</button>
        <button type="button" disabled={busy || (!saved.enabled && !pub)} onClick={() => post({ enabled: !saved.enabled }, saved.enabled ? 'Ads switched off.' : 'Ads switched on for the ticked pages.')} className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{saved.enabled ? 'Switch ads off' : 'Switch ads on'}</button>
        {msg && <span className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`} role="status">{msg.text}</span>}
      </div>
    </div>
  );
}
