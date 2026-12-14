#!/usr/bin/env bash
# Runs once, on first start of an empty volume. Creates one database + owner user per application.
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username postgres \
  -v app_db="$APP_DB_NAME" -v app_user="$APP_DB_USER" -v app_pw="$APP_DB_PASSWORD" \
  -v wr_db="$WRAPPER_DB_NAME" -v wr_user="$WRAPPER_DB_USER" -v wr_pw="$WRAPPER_DB_PASSWORD" <<'SQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_pw';
CREATE DATABASE :"app_db" OWNER :"app_user";
REVOKE ALL ON DATABASE :"app_db" FROM PUBLIC;

CREATE ROLE :"wr_user" LOGIN PASSWORD :'wr_pw';
CREATE DATABASE :"wr_db" OWNER :"wr_user";
REVOKE ALL ON DATABASE :"wr_db" FROM PUBLIC;
SQL
