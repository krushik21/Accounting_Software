#!/usr/bin/env bash
# Local development: gives the site helper and the accounting service one shared secret token and
# points the service at the helper. Writes erpnext/.env and erpnext-wrapper/.env; prints no secret.
# Safe to run again (an existing token is kept).
# Then: node erpnext/helper/server.mjs   and restart the accounting service.
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

WRAPPER_ENV="$ERPNEXT_DIR/../erpnext-wrapper/.env"
if [[ ! -f "$WRAPPER_ENV" ]]; then
  echo "Missing $WRAPPER_ENV. Copy erpnext-wrapper/.env.example to .env first." >&2
  exit 1
fi

# Puts NAME=value in a settings file, replacing an earlier line for NAME.
put() {
  local file="$1" name="$2" value="$3" rest
  rest="$(grep -v "^$name=" "$file" || true)"
  printf '%s\n%s=%s\n' "$rest" "$name" "$value" > "$file"
}

token="${SITE_HELPER_TOKEN:-$(openssl rand -hex 32)}"
put "$ENV_FILE" SITE_HELPER_TOKEN "$token"
put "$WRAPPER_ENV" SITE_HELPER_URL "http://127.0.0.1:${SITE_HELPER_PORT:-3003}"
put "$WRAPPER_ENV" SITE_HELPER_TOKEN "$token"
echo "Done. Start the helper with: node erpnext/helper/server.mjs  (and restart the accounting service)"
