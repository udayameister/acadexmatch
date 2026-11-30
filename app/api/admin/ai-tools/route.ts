import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin } from '@/lib/server/auth';
import { withDb } from '@/lib/server/db';
import { STORAGE_KEYS, DEFAULT_PLAN_SETTINGS } from '@/lib/storage';
import { AI_FEATURES, AI_FEATURE_KEYS, aiToolSettings, isAiFeature } from '@/lib/aiTools';
import { aiToolStats } from '@/lib/server/aiTools';
import { aiConfigured, lastAiProblem } from '@/lib/server/ai';
import { journalListsInfo, saveJournalList, type ListKey } from '@/lib/server/journalLists';
import { readSpreadsheet } from '@/lib/xlsxio';
import type { PlanSettings } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Administrator: every AI feature's switch, price and daily limit, usage, and the journal lists. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const s = await withDb(null, db => ({ ...DEFAULT_PLAN_SETTINGS, ...((db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>) || {}) }));
  const stats = await aiToolStats();
  return NextResponse.json({
    configured: aiConfigured(), problem: lastAiProblem(),
    features: AI_FEATURE_KEYS.map(k => ({ key: k, ...AI_FEATURES[k], ...aiToolSettings(s, k), stats: stats[k] || { runs: 0, failures: 0, tokensIn: 0, tokensOut: 0 } })),
    lists: await journalListsInfo(),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const denied = await requireAdmin(req);
  if (denied) return denied;
  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    const file = form?.get('file'), list = String(form?.get('list') || '') as ListKey;
    if (!(file instanceof File) || !['ugc', 'scopus'].includes(list)) return NextResponse.json({ error: 'Choose the list and a CSV or Excel file.' }, { status: 400 });
    if (file.size > 40 * 1024 * 1024) return NextResponse.json({ error: 'The file must be 40 MB or smaller.' }, { status: 400 });
    try {
      const sheets = await readSpreadsheet(file.name, new Uint8Array(await file.arrayBuffer()));
      const rows = sheets.sort((a, b) => b.rows.length - a.rows.length)[0]?.rows || [];
      const r = await saveJournalList(list, rows.map(r => r.map(c => (c == null ? null : typeof c === 'number' ? c : String(c)))), { source: String(form!.get('source') || ''), fileName: file.name });
      return r.ok ? NextResponse.json({ ok: true, count: r.count, lists: await journalListsInfo() }) : NextResponse.json({ error: r.error }, { status: 400 });
    } catch (e) { return NextResponse.json({ error: (e as Error).message || 'Could not read the file.' }, { status: 400 }); }
  }
  const b = await req.json().catch(() => ({})) as { feature?: string; enabled?: boolean; priceInr?: number; perDay?: number };
  if (!isAiFeature(b.feature)) return NextResponse.json({ error: 'Unknown feature.' }, { status: 400 });
  const f = b.feature;
  const n = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : undefined);
  await withDb(null, db => {
    const s = { ...DEFAULT_PLAN_SETTINGS, ...((db[STORAGE_KEYS.PLAN_SETTINGS] as Partial<PlanSettings>) || {}) } as PlanSettings;
    const cur = (s.aiTools || {})[f] || {};
    const next = { ...cur, ...(typeof b.enabled === 'boolean' ? { enabled: b.enabled } : {}), ...(n(b.priceInr, 100000) !== undefined ? { priceInr: n(b.priceInr, 100000) } : {}), ...(n(b.perDay, 1000) ? { perDay: n(b.perDay, 1000) } : {}) };
    db[STORAGE_KEYS.PLAN_SETTINGS] = { ...s, aiTools: { ...(s.aiTools || {}), [f]: next } };
  }, { write: true });
  return GET(req);
}
