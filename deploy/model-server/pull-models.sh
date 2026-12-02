#!/usr/bin/env bash
# Downloads the models once into the cached volume (run after `docker compose up -d`). Re-running is safe.
set -euo pipefail
docker compose exec ollama ollama pull bge-m3            # BAAI BGE-M3, 1024-dimension embeddings (primary)
docker compose exec ollama ollama pull qwen3:8b          # Qwen3-8B, 4-bit quantised by default in Ollama
# Optional, for comparison only (do not switch automatically):
# docker compose exec ollama ollama pull qwen3-embedding:0.6b
docker compose exec ollama ollama list
