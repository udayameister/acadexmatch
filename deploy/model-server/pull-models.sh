#!/usr/bin/env bash
# Downloads the models once into the cached volume (run after `docker compose up -d`). Re-running is safe.
#   ./pull-models.sh             BGE-M3 only (semantic matching; runs well on an 8 GB CPU server)
#   ./pull-models.sh --with-llm  also Qwen3-8B (text features; needs ~16 GB RAM or a GPU)
set -euo pipefail
cd "$(dirname "$0")"
docker compose exec -T ollama ollama pull bge-m3            # BAAI BGE-M3, 1024-dimension embeddings (primary)
if [[ "${1:-}" == "--with-llm" ]]; then
  docker compose exec -T ollama ollama pull qwen3:8b        # Qwen3-8B, 4-bit quantised by default in Ollama
fi
# Optional, for comparison only (do not switch automatically):
# docker compose exec -T ollama ollama pull qwen3-embedding:0.6b
docker compose exec -T ollama ollama list
