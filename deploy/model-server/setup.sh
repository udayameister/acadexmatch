#!/usr/bin/env bash
# One-time setup of the AcadeXMatch model server on a fresh Ubuntu 22.04/24.04 VPS (run as root).
#
#   git clone https://github.com/udayameister/acadexmatch.git && cd acadexmatch/deploy/model-server
#   ./setup.sh models.acadexmatch.com            # embeddings only (BGE-M3) — enough for semantic matching
#   ./setup.sh models.acadexmatch.com --with-llm # also Qwen3-8B (needs ~16 GB RAM or a GPU)
#
# Point the DNS record (A: models → this server's IP) at the server BEFORE running, so HTTPS can be issued.
# The access key is generated here and shown once; copy it into the website's hosting secret
# AI_MODEL_SERVER_KEY yourself. It is stored only in .env on this server (mode 600), never in the repository.
set -euo pipefail
cd "$(dirname "$0")"

DOMAIN="${1:-}"; WITH_LLM="${2:-}"
if [[ -z "$DOMAIN" || "$DOMAIN" == -* ]]; then echo "Usage: ./setup.sh <model-domain> [--with-llm]"; exit 1; fi
if [[ $EUID -ne 0 ]]; then echo "Run as root (or with sudo)."; exit 1; fi

echo "==> Installing Docker and the firewall"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y docker.io docker-compose-v2 ufw openssl dnsutils
systemctl enable --now docker

ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

echo "==> Checking DNS for $DOMAIN"
MYIP="$(curl -4 -s https://api.ipify.org || true)"
DNSIP="$(dig +short A "$DOMAIN" | tail -n1)"
if [[ -n "$MYIP" && "$DNSIP" != "$MYIP" ]]; then
  echo "    Warning: $DOMAIN points to '${DNSIP:-nothing}', this server is $MYIP."
  echo "    HTTPS will start working once the DNS record points here (Caddy retries automatically)."
fi

if [[ -f .env ]]; then
  echo "==> Keeping the existing .env (key unchanged)"
  sed -i "s|^MODEL_DOMAIN=.*|MODEL_DOMAIN=$DOMAIN|" .env
  NEWKEY=""
else
  NEWKEY="$(openssl rand -hex 32)"
  umask 077
  printf 'MODEL_DOMAIN=%s\nMODEL_SERVER_KEY=%s\n' "$DOMAIN" "$NEWKEY" > .env
fi
chmod 600 .env

echo "==> Starting Ollama and Caddy"
docker compose up -d

echo "==> Waiting for Ollama"
for i in $(seq 1 30); do docker compose exec -T ollama ollama list >/dev/null 2>&1 && break; sleep 2; done

echo "==> Downloading models (once; cached)"
./pull-models.sh $WITH_LLM

echo "==> Local check (embedding inside the server)"
docker compose exec -T ollama sh -c 'ollama run bge-m3 "test" >/dev/null 2>&1 || true'
docker compose exec -T ollama ollama list

echo
echo "Done. Server address for the admin console: https://$DOMAIN  (protocol: Ollama, model: bge-m3)"
if [[ -n "$NEWKEY" ]]; then
  echo
  echo "ACCESS KEY (shown once — copy it into GoDaddy hosting secrets as AI_MODEL_SERVER_KEY):"
  echo "  $NEWKEY"
  echo "It is also saved in $(pwd)/.env if you need it again."
fi
echo
echo "Test from anywhere:  ./check.sh"
