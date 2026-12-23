#!/usr/bin/env bash
# Prints a new API key and secret for one site, for the app's "Connect to ERPNext" screen (or for
# erpnext-wrapper/.env for the default site). They belong to WRAPPER_USER, not to Administrator.
# Nothing is saved: copy them straight away. Running it again replaces the secret, so a company
# already connected to the site then needs the new one (Company -> Change Key).
# Usage: ./scripts/site-key.sh <site-name>
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

SITE="$(target_site "${1:-}")"
"$(dirname "$0")/create-wrapper-user.sh" "$SITE"

out="$(compose exec -T backend bench --site "$SITE" execute frappe.core.doctype.user.user.generate_keys \
  --args "[\"$WRAPPER_USER\"]" | tail -n 1)"
key="$(printf '%s' "$out" | sed -n 's/.*"api_key": *"\([^"]*\)".*/\1/p')"
secret="$(printf '%s' "$out" | sed -n 's/.*"api_secret": *"\([^"]*\)".*/\1/p')"
if [[ -z "$key" || -z "$secret" ]]; then
  echo "ERPNext did not return a key for $SITE." >&2
  exit 1
fi

echo
echo "Site name : $SITE"
echo "API key   : $key"
echo "API secret: $secret"
