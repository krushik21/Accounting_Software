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
# .env is also read by docker compose, where FRAPPE_SITE_NAME_HEADER=$host names nginx's own variable.
# Define it so the shell keeps those words as written instead of stopping on an unknown variable.
# shellcheck disable=SC2016 # the single quotes are meant
host='$host'
set -a; source "$ENV_FILE"; set +a
unset host
WRAPPER_USER="${WRAPPER_USER:-erpnext-wrapper@accounting.local}"

compose() {
  docker compose -p "$PROJECT_NAME" -f "$COMPOSE_FILE" "$@"
}

# The site a script works on: its first argument, else SITE_NAME from .env.
target_site() {
  local site="${1:-$SITE_NAME}"
  if [[ ! "$site" =~ ^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$ ]]; then
    echo "Not a site name: $site" >&2
    exit 1
  fi
  echo "$site"
}
