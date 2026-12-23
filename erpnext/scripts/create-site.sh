#!/usr/bin/env bash
# Creates a site, installs ERPNext + India Compliance, and prints the API key and secret that
# connect it (site-key.sh). Run once per site, after the stack is up.
# Usage: ./scripts/create-site.sh [site-name]   (without a name: SITE_NAME from .env, the default site)
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

SITE="$(target_site "${1:-}")"
# Only the server's first site becomes the default one; a company's own site must not replace it.
default_flag=()
if [[ "$SITE" == "$SITE_NAME" ]]; then default_flag=(--set-default); fi

# The site helper sets RESUME=1 to finish a creation of its own that stopped half way.
if [[ -n "${RESUME:-}" ]] && compose exec -T backend test -f "sites/$SITE/site_config.json"; then
  compose exec -T backend bench --site "$SITE" install-app erpnext
else
  compose exec -T backend bench new-site "$SITE" \
    --mariadb-user-host-login-scope='%' \
    --db-root-password "$DB_PASSWORD" \
    --admin-password "$ADMIN_PASSWORD" \
    --install-app erpnext \
    ${default_flag[@]+"${default_flag[@]}"}
fi
compose exec -T backend bench --site "$SITE" install-app india_compliance
compose exec -T backend bench --site "$SITE" list-apps
# The site helper asks for the key separately (SKIP_KEY=1), so it is not printed into its output.
if [[ -z "${SKIP_KEY:-}" ]]; then "$(dirname "$0")/site-key.sh" "$SITE"; fi
