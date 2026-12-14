#!/usr/bin/env bash
# Creates the site and installs ERPNext + India Compliance. Run once after the stack is up.
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

compose exec backend bench new-site "$SITE_NAME" \
  --mariadb-user-host-login-scope='%' \
  --db-root-password "$DB_PASSWORD" \
  --admin-password "$ADMIN_PASSWORD" \
  --install-app erpnext \
  --set-default
compose exec backend bench --site "$SITE_NAME" install-app india_compliance
compose exec backend bench --site "$SITE_NAME" list-apps
