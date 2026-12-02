import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, sameOrigin } from '@/lib/server/auth';
import { modelSettings, saveModelSettings, testModelServer, envOverrides, EMBEDDING_PRESETS, type ModelSettings } from '@/lib/server/modelServer';
import { coverage, syncEmbeddings } from '@/lib/server/embeddings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Administrator: self-hosted model server settings, embedding coverage and the last sync. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const [settings, cov] = await Promise.all([modelSettings(), coverage()]);
  return NextResponse.json({ settings, coverage: cov, env: envOverrides(), presets: EMBEDDING_PRESETS }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Actions: save · test · sync. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: 'Not allowed' }, { status: 403 });
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  if (b.action === 'save') { const r = await saveModelSettings((b.settings || {}) as Partial<ModelSettings>); return NextResponse.json(r, { status: r.ok ? 200 : 400 }); }
  if (b.action === 'test') return NextResponse.json({ ok: true, ...(await testModelServer()) });
  if (b.action === 'sync') { const r = await syncEmbeddings({ max: 400 }); return NextResponse.json(r, { status: r.ok ? 200 : 424 }); }
  return NextResponse.json({ ok: false, error: 'Unknown action.' }, { status: 400 });
}
