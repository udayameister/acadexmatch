/*
 * Self-hosted model server (free, open-weight models): BGE-M3 (or Qwen3-Embedding-0.6B) for embeddings, Qwen3-8B
 * for text. Talks to Ollama (/api/embed, /api/chat) or any OpenAI-compatible server — vLLM, Hugging Face TEI,
 * LM Studio — (/v1/embeddings, /v1/chat/completions).
 *
 * Nothing here is required: when no server is configured, matching falls back to keyword similarity and the
 * existing features keep working. Configuration comes from the environment (wins) or Admin → Services & prices.
 * The optional access key is read from the environment only and is never sent to the browser.
 */
import { readJson, writeJson } from './persist';

export type Protocol = 'ollama' | 'openai';
export interface EndpointConfig { protocol: Protocol; url: string; model: string }
export interface ModelSettings {
  enabled: boolean;
  embedding: EndpointConfig & { dim: number };
  llm: EndpointConfig;
  /** Hybrid score weights (percent, must add up to 100). */
  weights: { eligibility: number; semantic: number; research: number; teaching: number };
  /** Cosine values mapped to 0 % and 100 % semantic similarity (BGE-M3 scores rarely go below ~0.3). */
  semanticFloor: number;
  semanticCeiling: number;
}

export const EMBEDDING_PRESETS: Record<string, { model: string; dim: number; label: string }> = {
  'bge-m3': { model: 'bge-m3', dim: 1024, label: 'BAAI BGE-M3 (primary, multilingual)' },
  'qwen3-embedding:0.6b': { model: 'qwen3-embedding:0.6b', dim: 1024, label: 'Qwen3-Embedding-0.6B (lighter, for comparison)' },
};

export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
  enabled: false,
  embedding: { protocol: 'ollama', url: '', model: 'bge-m3', dim: 1024 },
  llm: { protocol: 'ollama', url: '', model: 'qwen3:8b' },
  weights: { eligibility: 40, semantic: 35, research: 15, teaching: 10 },
  semanticFloor: 0.3,
  semanticCeiling: 0.85,
};

const STORE = 'model-server-settings';
const env = (k: string) => (process.env as Record<string, string | undefined>)[k]?.trim() || '';
const protocolOf = (v: string, d: Protocol): Protocol => (v === 'openai' || v === 'ollama' ? v : d);

/** Which values are fixed by the environment (shown read-only in the admin console). */
export function envOverrides() {
  return {
    embeddingUrl: !!env('AI_EMBEDDING_URL'), embeddingModel: !!env('AI_EMBEDDING_MODEL'), llmUrl: !!env('AI_LLM_URL'), llmModel: !!env('AI_LLM_MODEL'),
    key: !!env('AI_MODEL_SERVER_KEY'),
  };
}

let cache: { at: number; s: ModelSettings } | null = null;

export async function modelSettings(): Promise<ModelSettings> {
  if (cache && Date.now() - cache.at < 15_000) return cache.s;
  const saved = await readJson<Partial<ModelSettings>>(STORE).catch(() => null);
  const s: ModelSettings = {
    ...DEFAULT_MODEL_SETTINGS, ...(saved || {}),
    embedding: { ...DEFAULT_MODEL_SETTINGS.embedding, ...(saved?.embedding || {}) },
    llm: { ...DEFAULT_MODEL_SETTINGS.llm, ...(saved?.llm || {}) },
    weights: { ...DEFAULT_MODEL_SETTINGS.weights, ...(saved?.weights || {}) },
  };
  if (env('AI_EMBEDDING_URL')) s.embedding.url = env('AI_EMBEDDING_URL');
  if (env('AI_EMBEDDING_MODEL')) s.embedding.model = env('AI_EMBEDDING_MODEL');
  if (env('AI_EMBEDDING_PROTOCOL')) s.embedding.protocol = protocolOf(env('AI_EMBEDDING_PROTOCOL'), s.embedding.protocol);
  if (env('AI_EMBEDDING_DIM')) s.embedding.dim = Number(env('AI_EMBEDDING_DIM')) || s.embedding.dim;
  if (env('AI_LLM_URL')) s.llm.url = env('AI_LLM_URL');
  if (env('AI_LLM_MODEL')) s.llm.model = env('AI_LLM_MODEL');
  if (env('AI_LLM_PROTOCOL')) s.llm.protocol = protocolOf(env('AI_LLM_PROTOCOL'), s.llm.protocol);
  if (env('AI_MODELS_ENABLED') === '1') s.enabled = true;
  if (env('AI_MODELS_ENABLED') === '0') s.enabled = false;
  cache = { at: Date.now(), s };
  return s;
}

export const embeddingsReady = (s: ModelSettings) => s.enabled && !!s.embedding.url && !!s.embedding.model && s.embedding.dim > 0;
export const llmReady = (s: ModelSettings) => s.enabled && !!s.llm.url && !!s.llm.model;

const validUrl = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:'; } catch { return false; } };

/** Admin: validates and saves (environment values stay in charge). */
export async function saveModelSettings(input: Partial<ModelSettings>): Promise<{ ok: true; settings: ModelSettings } | { ok: false; error: string }> {
  const cur = await modelSettings();
  const saved = (await readJson<Partial<ModelSettings>>(STORE).catch(() => null)) || {};
  const next: ModelSettings = {
    ...DEFAULT_MODEL_SETTINGS, ...saved,
    embedding: { ...DEFAULT_MODEL_SETTINGS.embedding, ...(saved.embedding || {}), ...(input.embedding || {}) },
    llm: { ...DEFAULT_MODEL_SETTINGS.llm, ...(saved.llm || {}), ...(input.llm || {}) },
    weights: { ...DEFAULT_MODEL_SETTINGS.weights, ...(saved.weights || {}), ...(input.weights || {}) },
    enabled: typeof input.enabled === 'boolean' ? input.enabled : saved.enabled ?? cur.enabled,
    semanticFloor: input.semanticFloor ?? saved.semanticFloor ?? DEFAULT_MODEL_SETTINGS.semanticFloor,
    semanticCeiling: input.semanticCeiling ?? saved.semanticCeiling ?? DEFAULT_MODEL_SETTINGS.semanticCeiling,
  };
  for (const [k, e] of [['Embedding', next.embedding], ['Text model', next.llm]] as const) {
    if (e.url && !validUrl(e.url)) return { ok: false, error: `${k} server address must start with https:// or http://` };
    if (!['ollama', 'openai'].includes(e.protocol)) return { ok: false, error: `${k}: choose Ollama or OpenAI-compatible.` };
    if (!/^[\w.:/-]{1,120}$/.test(e.model)) return { ok: false, error: `${k}: the model name looks wrong.` };
  }
  if (!Number.isInteger(next.embedding.dim) || next.embedding.dim < 64 || next.embedding.dim > 8192) return { ok: false, error: 'Embedding dimension must be between 64 and 8192 (BGE-M3: 1024).' };
  const w = next.weights;
  const vals = [w.eligibility, w.semantic, w.research, w.teaching];
  if (vals.some(v => !Number.isInteger(v) || v < 0 || v > 100) || vals.reduce((a, b) => a + b, 0) !== 100) return { ok: false, error: 'The four weights must be whole numbers that add up to 100.' };
  if (!(next.semanticFloor >= 0 && next.semanticFloor < next.semanticCeiling && next.semanticCeiling <= 1)) return { ok: false, error: 'Semantic range: 0 ≤ floor < ceiling ≤ 1.' };
  await writeJson(STORE, next);
  cache = null;
  return { ok: true, settings: await modelSettings() };
}

export class ModelServerError extends Error {}

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = env('AI_MODEL_SERVER_KEY');
  if (key) h.Authorization = `Bearer ${key}`;
  return h;
}

async function post(url: string, body: unknown, timeoutMs: number): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: 'POST', headers: headers(), body: JSON.stringify(body), signal: ctl.signal, cache: 'no-store' });
    const text = await r.text();
    if (!r.ok) throw new ModelServerError(`Model server answered ${r.status}${text ? `: ${text.slice(0, 160)}` : ''}`);
    try { return JSON.parse(text); } catch { throw new ModelServerError('Model server sent something that is not JSON.'); }
  } catch (e) {
    if (e instanceof ModelServerError) throw e;
    throw new ModelServerError((e as Error).name === 'AbortError' ? `Model server did not answer within ${Math.round(timeoutMs / 1000)} s.` : `Cannot reach the model server (${(e as Error).message}).`);
  } finally { clearTimeout(t); }
}

const join = (base: string, path: string) => `${base.replace(/\/+$/, '')}${path}`;

/** Embeds texts in batches; returns one vector per text (in order). */
export async function embedTexts(texts: string[], s?: ModelSettings, opts: { batch?: number; timeoutMs?: number } = {}): Promise<number[][]> {
  const cfg = s || await modelSettings();
  if (!embeddingsReady(cfg)) throw new ModelServerError('The embedding model server is not configured.');
  const e = cfg.embedding;
  const batch = Math.max(1, Math.min(64, opts.batch || 16));
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += batch) {
    const input = texts.slice(i, i + batch);
    let vecs: number[][];
    if (e.protocol === 'ollama') {
      const d = await post(join(e.url, '/api/embed'), { model: e.model, input, truncate: true }, opts.timeoutMs || 60_000) as { embeddings?: number[][] };
      vecs = d.embeddings || [];
    } else {
      const d = await post(join(e.url, '/v1/embeddings'), { model: e.model, input }, opts.timeoutMs || 60_000) as { data?: { embedding: number[]; index: number }[] };
      vecs = (d.data || []).slice().sort((a, b) => a.index - b.index).map(x => x.embedding);
    }
    if (vecs.length !== input.length) throw new ModelServerError(`Model server returned ${vecs.length} vectors for ${input.length} texts.`);
    for (const v of vecs) {
      if (!Array.isArray(v) || v.length !== e.dim) throw new ModelServerError(`Embedding has ${Array.isArray(v) ? v.length : 0} dimensions; ${e.dim} are configured for ${e.model}. Fix the dimension in the settings.`);
      out.push(v);
    }
  }
  return out;
}

/** Text generation (used by the career assistant and document features in the next phases). */
export async function chatText(system: string, user: string, opts: { maxTokens?: number; timeoutMs?: number; json?: boolean } = {}, s?: ModelSettings): Promise<string> {
  const cfg = s || await modelSettings();
  if (!llmReady(cfg)) throw new ModelServerError('The text model server is not configured.');
  const l = cfg.llm;
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  if (l.protocol === 'ollama') {
    const d = await post(join(l.url, '/api/chat'), { model: l.model, messages, stream: false, think: false, ...(opts.json ? { format: 'json' } : {}), options: { num_predict: opts.maxTokens || 800, temperature: 0.2 } }, opts.timeoutMs || 120_000) as { message?: { content?: string } };
    return String(d.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  }
  const d = await post(join(l.url, '/v1/chat/completions'), { model: l.model, messages, max_tokens: opts.maxTokens || 800, temperature: 0.2, ...(opts.json ? { response_format: { type: 'json_object' } } : {}) }, opts.timeoutMs || 120_000) as { choices?: { message?: { content?: string } }[] };
  return String(d.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

/** Admin "Test connection": embeds a sample and, if configured, asks the text model for one word. */
export async function testModelServer(): Promise<{ embedding: { ok: boolean; detail: string; ms?: number }; llm: { ok: boolean; detail: string; ms?: number } }> {
  const s = await modelSettings();
  const forced = { ...s, enabled: true };
  const res = { embedding: { ok: false, detail: 'Not configured.' } as { ok: boolean; detail: string; ms?: number }, llm: { ok: false, detail: 'Not configured.' } as { ok: boolean; detail: string; ms?: number } };
  if (s.embedding.url) {
    const t0 = Date.now();
    try { const [v] = await embedTexts(['Assistant Professor in Computer Science, deep learning'], forced, { timeoutMs: 30_000 }); res.embedding = { ok: true, detail: `${s.embedding.model}: ${v.length} dimensions.`, ms: Date.now() - t0 }; }
    catch (e) { res.embedding = { ok: false, detail: (e as Error).message, ms: Date.now() - t0 }; }
  }
  if (s.llm.url) {
    const t0 = Date.now();
    try { const t = await chatText('Answer with one word.', 'Reply with the word OK.', { maxTokens: 10, timeoutMs: 60_000 }, forced); res.llm = { ok: !!t, detail: `${s.llm.model} answered: “${t.slice(0, 40)}”`, ms: Date.now() - t0 }; }
    catch (e) { res.llm = { ok: false, detail: (e as Error).message, ms: Date.now() - t0 }; }
  }
  return res;
}
