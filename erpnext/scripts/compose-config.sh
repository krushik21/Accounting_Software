#!/usr/bin/env bash
# Generates compose.generated.yaml from frappe_docker's compose files plus our overrides.
# Services: frontend, backend, websocket, db (MariaDB), redis-cache, redis-queue, queue-short, queue-long, scheduler.
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

docker compose --env-file "$ENV_FILE" \
  -f "$WORK_DIR/compose.yaml" \
  -f "$WORK_DIR/overrides/compose.mariadb.yaml" \
  -f "$WORK_DIR/overrides/compose.redis.yaml" \
  -f "$WORK_DIR/overrides/compose.noproxy.yaml" \
  -f "$ERPNEXT_DIR/compose.override.yml" \
  config > "$COMPOSE_FILE"

echo "Wrote $COMPOSE_FILE. Start with: docker compose -p $PROJECT_NAME -f $COMPOSE_FILE up -d"
