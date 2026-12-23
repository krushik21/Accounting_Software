#!/usr/bin/env bash
# Creates (or updates) the ERPNext user that the ERPNext Wrapper signs in as, with the roles it needs.
# Safe to run again: existing roles are kept, missing ones are added. Never prints or stores API keys
# (site-key.sh makes those).
# Usage: ./scripts/create-wrapper-user.sh [site-name]
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

SITE_NAME="$(target_site "${1:-}")"
# System Manager: settings and site-level masters. The managers below are needed by ERPNext's
# one-time setup (run by the Wrapper on the first company) and by the masters/flows that follow.
ROLES=("System Manager" "Accounts Manager" "Stock Manager" "Sales Manager" "Sales Master Manager" "Purchase Manager" "Purchase Master Manager" "Item Manager")

bench_site() {
  compose exec -T backend bench --site "$SITE_NAME" "$@"
}

exists="$(bench_site execute frappe.db.exists --args "[\"User\", \"$WRAPPER_USER\"]" | tail -n 1)"
if [[ -z "$exists" || "$exists" == "None" || "$exists" == "null" ]]; then
  role_args=()
  for r in "${ROLES[@]}"; do role_args+=(--add-role "$r"); done
  bench_site add-user "$WRAPPER_USER" --first-name "ERPNext Wrapper" --user-type "System User" "${role_args[@]}"
  echo "Created $WRAPPER_USER"
else
  for r in "${ROLES[@]}"; do
    bench_site execute frappe.utils.user.add_role --args "[\"$WRAPPER_USER\", \"$r\"]" >/dev/null
  done
  echo "Updated roles of $WRAPPER_USER"
fi
echo "Roles: ${ROLES[*]}"
