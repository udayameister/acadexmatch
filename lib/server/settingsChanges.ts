/*
 * One-time changes to the stored plan settings, applied at start-up. Each runs once (its id is recorded in
 * settings.appliedChanges), so anything the administrator changes afterwards in the admin console stays.
 */
import { withDb } from './db';
import { STORAGE_KEYS } from '@/lib/storage';
import type { PlanSettings } from '@/types';

const CHANGES: { id: string; apply: (s: Partial<PlanSettings>) => Partial<PlanSettings> }[] = [
  // 30 Nov 2026, requested by the owner: event listings become paid — FDP / workshop / seminar ₹500, conference ₹1,000.
  { id: 'event-prices-500-1000-2026-11-30', apply: s => ({ ...s, eventPriceInr: 500, conferencePriceInr: 1000, eventsFreeUntil: '' }) },
];

export async function applySettingsChanges(): Promise<string[]> {
  return withDb(null, db => {
    const cur = (db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>) || {};
    const done = new Set(cur.appliedChanges || []);
    let next = cur;
    const applied: string[] = [];
    for (const c of CHANGES) {
      if (done.has(c.id)) continue;
      next = { ...c.apply(next), appliedChanges: [...(next.appliedChanges || []), c.id] };
      applied.push(c.id);
    }
    if (applied.length) db[STORAGE_KEYS.PLAN_SETTINGS] = next;
    return applied;
  }, { write: true });
}
