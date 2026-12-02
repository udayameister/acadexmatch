'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Cpu, Loader2, PlugZap, RefreshCw, Save } from 'lucide-react';
import type { ModelSettings } from '@/lib/server/modelServer';

interface Coverage { model: string; dim: number; jobs: { vectors: number; total: number; updatedAt: string | null; storedModel: string | null }; candidates: { vectors: number; total: number; updatedAt: string | null; storedModel: string | null }; lastSync: { at: string; report: { ok: boolean; error?: string } } | null }
interface Data { settings: ModelSettings; coverage: Coverage; env: { embeddingUrl: boolean; embeddingModel: boolean; llmUrl: boolean; llmModel: boolean; key: boolean }; presets: Record<string, { model: string; dim: number; label: string }> }

const field = 'w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-normal focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50';
const btn2 = 'px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50';
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'never');

/** Admin: self-hosted open models (BGE-M3 embeddings, Qwen3-8B) — connection, matching weights, embedding coverage. */
export default function AiModelsAdminCard() {
  const [d, setD] = useState<Data | null>(null);
  const [s, setS] = useState<ModelSettings | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [test, setTest] = useState<{ embedding: { ok: boolean; detail: string; ms?: number }; llm: { ok: boolean; detail: string; ms?: number } } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/ai-models', { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return;
    const x: Data = await r.json();
    setD(x); setS(x.settings);
  }, []);
  useEffect(() => { load(); }, [load]);

  const post = async (body: Record<string, unknown>) => {
    const r = await fetch('/api/admin/ai-models', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, d: await r.json().catch(() => ({})) };
  };
  if (!d || !s) return null;
  const w = s.weights;
  const sum = w.eligibility + w.semantic + w.research + w.teaching;
  const setW = (k: keyof ModelSettings['weights'], v: string) => setS({ ...s, weights: { ...w, [k]: Number(v.replace(/\D/g, '')) || 0 } });
  const cov = d.coverage;
  const connected = s.enabled && !!s.embedding.url;

  return (
    <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Cpu className="w-4 h-4 text-gold-600" /> Open AI models: semantic matching (BGE-M3) and Qwen3-8B</h3>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${connected ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>{connected ? 'On' : 'Off — keyword matching in use'}</span>
      </div>
      <p className="text-xs text-slate-500">Free, self-hosted models on your own model server (Ollama, or an OpenAI-compatible server such as vLLM or Hugging Face TEI). The website host cannot run them. Until a server is connected, job matching uses keywords and the UGC rules. Only academic text is sent (never names, contacts or documents). Setup: docs/AI_MODELS.md.</p>

      <div className="grid lg:grid-cols-2 gap-4">
        <fieldset className="p-3 rounded-xl border border-slate-200 space-y-2">
          <legend className="text-xs font-semibold text-slate-700 px-1">Embedding model (matching and search)</legend>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-semibold text-slate-700">Server type
              <select value={s.embedding.protocol} onChange={e => setS({ ...s, embedding: { ...s.embedding, protocol: e.target.value as 'ollama' | 'openai' } })} className={`${field} mt-1`}><option value="ollama">Ollama</option><option value="openai">OpenAI-compatible (vLLM, TEI)</option></select>
            </label>
            <label className="text-xs font-semibold text-slate-700">Model
              <select value={d.presets[s.embedding.model] ? s.embedding.model : '__custom'} disabled={d.env.embeddingModel} onChange={e => { const p = d.presets[e.target.value]; if (p) setS({ ...s, embedding: { ...s.embedding, model: p.model, dim: p.dim } }); }} className={`${field} mt-1`}>
                {Object.entries(d.presets).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
                {!d.presets[s.embedding.model] && <option value="__custom">{s.embedding.model}</option>}
              </select>
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">Server address {d.env.embeddingUrl && <span className="font-normal text-slate-500">(from AI_EMBEDDING_URL)</span>}
            <input value={s.embedding.url} disabled={d.env.embeddingUrl} onChange={e => setS({ ...s, embedding: { ...s.embedding, url: e.target.value.trim() } })} placeholder="https://models.example.com" className={`${field} mt-1 font-mono`} />
          </label>
          <label className="block text-xs font-semibold text-slate-700">Dimension
            <input inputMode="numeric" value={s.embedding.dim} onChange={e => setS({ ...s, embedding: { ...s.embedding, dim: Number(e.target.value.replace(/\D/g, '')) || 0 } })} className={`${field} mt-1 w-32`} />
          </label>
        </fieldset>
        <fieldset className="p-3 rounded-xl border border-slate-200 space-y-2">
          <legend className="text-xs font-semibold text-slate-700 px-1">Text model (next phases: CV and vacancy analysis, career assistant)</legend>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-semibold text-slate-700">Server type
              <select value={s.llm.protocol} onChange={e => setS({ ...s, llm: { ...s.llm, protocol: e.target.value as 'ollama' | 'openai' } })} className={`${field} mt-1`}><option value="ollama">Ollama</option><option value="openai">OpenAI-compatible (vLLM)</option></select>
            </label>
            <label className="text-xs font-semibold text-slate-700">Model
              <input value={s.llm.model} disabled={d.env.llmModel} onChange={e => setS({ ...s, llm: { ...s.llm, model: e.target.value.trim() } })} className={`${field} mt-1 font-mono`} />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">Server address {d.env.llmUrl && <span className="font-normal text-slate-500">(from AI_LLM_URL)</span>}
            <input value={s.llm.url} disabled={d.env.llmUrl} onChange={e => setS({ ...s, llm: { ...s.llm, url: e.target.value.trim() } })} placeholder="https://models.example.com" className={`${field} mt-1 font-mono`} />
          </label>
          <p className="text-[11px] text-slate-500">Access key: {d.env.key ? 'set (AI_MODEL_SERVER_KEY)' : 'not set — add AI_MODEL_SERVER_KEY in the hosting secrets if your server requires one'}.</p>
        </fieldset>
      </div>

      <fieldset className="p-3 rounded-xl border border-slate-200 space-y-2">
        <legend className="text-xs font-semibold text-slate-700 px-1">Match score weights (starting values, not validated optimal weights)</legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {([['eligibility', 'Eligibility alignment'], ['semantic', 'Semantic similarity'], ['research', 'Research alignment'], ['teaching', 'Teaching & experience']] as const).map(([k, label]) => (
            <label key={k} className="text-xs font-semibold text-slate-700">{label} (%)<input inputMode="numeric" value={w[k]} onChange={e => setW(k, e.target.value)} className={`${field} mt-1`} /></label>
          ))}
        </div>
        <p className={`text-[11px] ${sum === 100 ? 'text-slate-500' : 'text-crimson-700 font-semibold'}`}>Total {sum}% (must be 100). Mandatory eligibility is always checked separately; a candidate who fails it is never shown as eligible.</p>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" checked={s.enabled} onChange={e => setS({ ...s, enabled: e.target.checked })} /> Use the model server</label>
        <button type="button" disabled={!!busy || sum !== 100} onClick={async () => { setBusy('save'); setMsg(null); const r = await post({ action: 'save', settings: s }); setBusy(''); setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: r.d.error || 'Could not save.' }); if (r.ok) load(); }} className="px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">{busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save</button>
        <button type="button" disabled={!!busy || (!s.embedding.url && !s.llm.url)} onClick={async () => { setBusy('test'); setTest(null); const r = await post({ action: 'test' }); setBusy(''); if (r.ok) setTest(r.d); else setMsg({ ok: false, text: r.d.error || 'Test failed.' }); }} className={btn2}>{busy === 'test' ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />} Test connection</button>
        <button type="button" disabled={!!busy || !connected} onClick={async () => { setBusy('sync'); setMsg(null); const r = await post({ action: 'sync' }); setBusy(''); setMsg(r.d.ok ? { ok: true, text: `Updated: ${r.d.jobs.embedded} vacancies and ${r.d.candidates.embedded} profiles embedded${r.d.jobs.pending + r.d.candidates.pending ? `; ${r.d.jobs.pending + r.d.candidates.pending} more in the next runs` : ''}.` } : { ok: false, text: r.d.error || 'Update failed.' }); load(); }} className={btn2}>{busy === 'sync' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Update embeddings now</button>
        {msg && <span role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-crimson-700'}`}>{msg.text}</span>}
      </div>
      {test && (
        <ul className="text-sm space-y-1">
          <li className={test.embedding.ok ? 'text-emerald-700' : 'text-crimson-700'}>Embedding: {test.embedding.detail}{test.embedding.ms != null ? ` (${test.embedding.ms} ms)` : ''}</li>
          <li className={test.llm.ok ? 'text-emerald-700' : 'text-crimson-700'}>Text model: {test.llm.detail}{test.llm.ms != null ? ` (${test.llm.ms} ms)` : ''}</li>
        </ul>
      )}
      <div className="grid sm:grid-cols-2 gap-3 text-sm">
        <div className="p-3 rounded-xl bg-ivory border border-slate-200"><p className="font-semibold text-slate-800">Vacancies</p><p className="text-slate-600">{cov.jobs.vectors} of {cov.jobs.total} open vacancies embedded with {cov.model} · updated {when(cov.jobs.updatedAt)}</p></div>
        <div className="p-3 rounded-xl bg-ivory border border-slate-200"><p className="font-semibold text-slate-800">Candidate profiles</p><p className="text-slate-600">{cov.candidates.vectors} of {cov.candidates.total} consenting profiles embedded · updated {when(cov.candidates.updatedAt)}</p></div>
      </div>
      {cov.lastSync && !cov.lastSync.report.ok && cov.lastSync.report.error && <p className="text-xs text-crimson-700">Last update ({when(cov.lastSync.at)}): {cov.lastSync.report.error}</p>}
      <p className="text-[11px] text-slate-500">New and changed vacancies and profiles are embedded automatically every 10 minutes. Changing the model re-embeds everything; unchanged items are never re-sent.</p>
    </div>
  );
}
