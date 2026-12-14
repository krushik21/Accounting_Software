#!/usr/bin/env bash
# Backs up the site database and files (stored inside the sites volume under <site>/private/backups).
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"
compose exec backend bench --site "$SITE_NAME" backup --with-files
