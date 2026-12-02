/* A stand-in model server for tests: deterministic "embeddings" (hashed bag of words) over the Ollama and
 * OpenAI-compatible APIs, and a chat endpoint. It is NOT BGE-M3 — it only exercises the plumbing. */
import http from 'http';
import { AddressInfo } from 'net';

export function fakeEmbed(text: string, dim = 1024): number[] {
  const v = new Array(dim).fill(0);
  for (const w of text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(x => x.length > 2)) {
    let h = 2166136261;
    for (const ch of w.slice(0, 6)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    v[Math.abs(h) % dim] += 1;
  }
  v[0] += 0.5; // every text shares a little, like real models
  return v;
}

export async function startMockModelServer(opts: { dim?: number; key?: string } = {}) {
  const calls: { path: string; n: number; auth?: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const auth = req.headers.authorization;
      if (opts.key && auth !== `Bearer ${opts.key}`) { res.writeHead(401); res.end('unauthorised'); return; }
      const b = body ? JSON.parse(body) : {};
      const dim = opts.dim || 1024;
      const input: string[] = Array.isArray(b.input) ? b.input : [b.input];
      if (req.url === '/api/embed') { calls.push({ path: req.url, n: input.length, auth }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ model: b.model, embeddings: input.map(t => fakeEmbed(t, dim)) })); return; }
      if (req.url === '/v1/embeddings') { calls.push({ path: req.url, n: input.length, auth }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: input.map((t, i) => ({ index: i, embedding: fakeEmbed(t, dim) })).reverse() })); return; }
      if (req.url === '/api/chat') { calls.push({ path: req.url, n: 1, auth }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: { content: '<think>x</think>OK' } })); return; }
      if (req.url === '/v1/chat/completions') { calls.push({ path: req.url, n: 1, auth }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'OK' } }] })); return; }
      res.writeHead(404); res.end();
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, calls, close: () => new Promise<void>(r => server.close(() => r())) };
}
