# AcadeXMatch model server

Runs the free, open-weight models on a machine of your own (not on the website host):

- **BGE-M3** (BAAI) — embeddings for semantic job matching and search.
- **Qwen3-8B** — text model for the next phases (CV and vacancy analysis, career assistant).

```bash
# On a fresh Ubuntu 22.04/24.04 server (as root), after the DNS record models.<domain> → server IP exists:
git clone https://github.com/udayameister/acadexmatch.git && cd acadexmatch/deploy/model-server
./setup.sh models.acadexmatch.com        # installs Docker + firewall, generates the key, starts, pulls BGE-M3
./check.sh                               # expects 401 without key, 404 on blocked paths, 1024-dim embedding
```

`./setup.sh <domain> --with-llm` also pulls Qwen3-8B (needs about 16 GB RAM or a GPU). The key is printed once and
kept only in `.env` on the server.

Then on the website: hosting secrets → `AI_MODEL_SERVER_KEY` = the same key; Admin → Services & prices →
“Open AI models” → server address `https://$MODEL_DOMAIN`, Ollama, BGE-M3 → **Test connection** → tick **Use the
model server** → **Save** → **Update embeddings now**. Full guide: `docs/AI_MODELS.md`.
