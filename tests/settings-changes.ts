/* One-time settings changes: npx tsx tests/settings-changes.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-settings-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const { STORAGE_KEYS, DEFAULT_PLAN_SETTINGS, eventsFreeActive, extrasFreeActive } = await import('../lib/storage');
  const { eventPrices } = await import('../lib/events');
  fs.writeFileSync(path.join(dir, 'data', 'db.json'), JSON.stringify({ [STORAGE_KEYS.PLAN_SETTINGS]: { ...DEFAULT_PLAN_SETTINGS, eventPriceInr: 1000, conferencePriceInr: 2000, eventsFreeUntil: '2027-05-03', institutionFreeUntil: '2027-11-03', gstPercent: 18 } }));
  const { applySettingsChanges } = await import('../lib/server/settingsChanges');
  const { withDb } = await import('../lib/server/db');
  const read = () => withDb(null, d => d[STORAGE_KEYS.PLAN_SETTINGS] as Record<string, unknown>);
  assert.deepEqual(await applySettingsChanges(), ['event-prices-500-1000-2026-11-30', 'all-premium-free-2026-12-04']);
  let s = await read();
  assert.deepEqual(eventPrices(s), { eventPriceInr: 500, conferencePriceInr: 1000 }, 'prices kept');
  assert.equal(eventsFreeActive(s, '2026-12-04'), true, 'event listings free (4 Dec 2026)');
  assert.equal(extrasFreeActive(s, '2027-11-03'), true, 'promotions and AI tools free until 3 Nov 2027');
  assert.equal(extrasFreeActive(s, '2027-11-04'), false, 'then paid again');
  assert.equal(s.institutionFreeUntil, '2027-11-03', 'institution offer kept');
  // The admin later changes the price: a restart does not undo it.
  await withDb(null, d => { d[STORAGE_KEYS.PLAN_SETTINGS] = { ...(d[STORAGE_KEYS.PLAN_SETTINGS] as object), eventPriceInr: 750 }; }, { write: true });
  assert.deepEqual(await applySettingsChanges(), []);
  s = await read();
  assert.equal(s.eventPriceInr, 750);
  // New installs: paid by default at the new prices.
  assert.equal(eventsFreeActive(DEFAULT_PLAN_SETTINGS), false);
  assert.deepEqual(eventPrices(DEFAULT_PLAN_SETTINGS), { eventPriceInr: 500, conferencePriceInr: 1000 });
  console.log('settings-changes: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
