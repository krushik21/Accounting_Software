#!/usr/bin/env bash
# READ-ONLY. Lists existing Docker containers, volumes and compose projects so the owner can confirm
# what will be removed in SETUP-004. Deletes nothing.
set -euo pipefail
echo "== Docker versions =="; docker --version; docker compose version
echo; echo "== Compose projects =="; docker compose ls -a
echo; echo "== Containers =="; docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
echo; echo "== Volumes =="; docker volume ls
echo; echo "== Ports 3000-3002, 5432-5434, 8080 in use =="
for p in 3000 3001 3002 5432 5433 5434 8080; do (lsof -nP -iTCP:$p -sTCP:LISTEN 2>/dev/null | tail -n +2) || true; done
