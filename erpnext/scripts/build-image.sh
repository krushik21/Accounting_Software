#!/usr/bin/env bash
# Builds the ERPNext v16 + India Compliance image with the official frappe_docker "layered" Containerfile.
# Usage: ./scripts/build-image.sh
# shellcheck source=erpnext/scripts/_common.sh
source "$(dirname "$0")/_common.sh"

if [[ ! -d "$WORK_DIR/.git" ]]; then
  git clone https://github.com/frappe/frappe_docker "$WORK_DIR"
fi
git -C "$WORK_DIR" fetch --tags origin
git -C "$WORK_DIR" checkout "$FRAPPE_DOCKER_REF"
git -C "$WORK_DIR" pull --ff-only 2>/dev/null || true   # no-op when pinned to a tag/commit

echo "Building ${IMAGE_NAME}:${IMAGE_TAG} (frappe ${FRAPPE_BRANCH}) with apps from apps.json"
docker build \
  --no-cache \
  --build-arg=FRAPPE_PATH=https://github.com/frappe/frappe \
  --build-arg=FRAPPE_BRANCH="$FRAPPE_BRANCH" \
  --secret=id=apps_json,src="$ERPNEXT_DIR/apps.json" \
  --tag="${IMAGE_NAME}:${IMAGE_TAG}" \
  --file="$WORK_DIR/images/layered/Containerfile" \
  "$WORK_DIR"
