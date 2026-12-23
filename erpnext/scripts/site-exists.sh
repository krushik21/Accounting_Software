#!/usr/bin/env bash
# Prints "yes" if the site is already on this ERPNext server, else "no". Used by the site helper.
# Usage: ./scripts/site-exists.sh <site-name>
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

SITE="$(target_site "${1:-}")"
# shellcheck disable=SC2016 # $1 belongs to the shell inside the container
found="$(compose exec -T backend sh -c 'if [ -d "sites/$1" ]; then echo yes; else echo no; fi' sh "$SITE")"
echo "$found"
