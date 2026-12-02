# AcadeXMatch model server

Runs the free, open-weight models on a machine of your own (not on the website host):

- **BGE-M3** (BAAI) — embeddings for semantic job matching and search.
- **Qwen3-8B** — text model for the next phases (CV and vacancy analysis, career assistant).

```bash
# On a Linux server with Docker (Ubuntu 22.04/24.04), with a DNS name pointing to it:
git clone https://github.com/udayameister/acadexmatch.git && cd acadexmatch/deploy/model-server
cp .env.example .env && nano .env        # set MODEL_DOMAIN and a long random MODEL_SERVER_KEY
docker compose up -d
./pull-models.sh                         # downloads the models once (several GB), cached in a volume
curl -s https://$MODEL_DOMAIN/api/embed -H "Authorization: Bearer $MODEL_SERVER_KEY" \
  -d '{"model":"bge-m3","input":["Assistant Professor, machine learning"]}' | head -c 200
```

Then on the website: hosting secrets → `AI_MODEL_SERVER_KEY` = the same key; Admin → Services & prices →
“Open AI models” → server address `https://$MODEL_DOMAIN`, Ollama, BGE-M3 → **Test connection** → tick **Use the
model server** → **Save** → **Update embeddings now**. Full guide: `docs/AI_MODELS.md`.
