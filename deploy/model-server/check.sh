#!/usr/bin/env bash
# Checks the public endpoint end to end: HTTPS, the access key, and a BGE-M3 embedding. Run on the server.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a
URL="https://$MODEL_DOMAIN"
echo "No key (expect 401):  $(curl -s -o /dev/null -w '%{http_code}' "$URL/api/tags")"
echo "Blocked path (404):   $(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $MODEL_SERVER_KEY" "$URL/api/pull")"
OUT="$(curl -s "$URL/api/embed" -H "Authorization: Bearer $MODEL_SERVER_KEY" -d '{"model":"bge-m3","input":["Assistant Professor, machine learning"]}')"
DIM="$(printf '%s' "$OUT" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)["embeddings"][0]))' 2>/dev/null || echo "error: ${OUT:0:200}")"
echo "Embedding dimension:  $DIM (expect 1024)"
