#!/usr/bin/env bash
# Variables here are used by the scripts that source this file; .env is local.
# shellcheck disable=SC2034,SC1090
# Shared helpers. Sourced by the other scripts.
set -euo pipefail

ERPNEXT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK_DIR="$ERPNEXT_DIR/.frappe_docker"          # git-ignored clone of frappe_docker
ENV_FILE="$ERPNEXT_DIR/.env"
COMPOSE_FILE="$ERPNEXT_DIR/compose.generated.yaml"  # git-ignored
PROJECT_NAME="accounting-erpnext"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE. Copy .env.example to .env and fill it in." >&2
  exit 1
fi
set -a; source "$ENV_FILE"; set +a

compose() {
  docker compose -p "$PROJECT_NAME" -f "$COMPOSE_FILE" "$@"
}
