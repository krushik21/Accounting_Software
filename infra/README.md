# infra – local development infrastructure

PostgreSQL 18 in Docker with two separate databases:

| Database | User | Used by |
|---|---|---|
| `accounting_db` | `accounting_app` | Main Backend (`backend/`) |
| `erp_wrapper_db` | `erp_wrapper` | ERPNext Wrapper (`erpnext-wrapper/`, ADR-011) |

Each user owns only its own database, so neither app can read the other's data.

## Start
```bash
cd infra
cp .env.example .env        # set the passwords
docker compose -f docker-compose.dev.yml --env-file .env up -d
docker compose -f docker-compose.dev.yml ps      # wait for "healthy"
```

Connection strings (for `backend/.env` and `erpnext-wrapper/.env`):
```
postgresql://accounting_app:<APP_DB_PASSWORD>@localhost:5434/accounting_db
postgresql://erp_wrapper:<WRAPPER_DB_PASSWORD>@localhost:5434/erp_wrapper_db
```

**Port 5434** is the default because on the owner's iMac 5432 (Homebrew PostgreSQL) and 5433 are already in use. Any free port works: set `POSTGRES_HOST_PORT` and use the same port in the apps' `.env` files. Change `POSTGRES_HOST_PORT` if needed. The port is bound to `127.0.0.1` only.

## Notes
- The init script runs only when the data volume is empty. To recreate the databases from scratch: `docker compose -f docker-compose.dev.yml down -v` (**this deletes all local data**).
- ERPNext uses its own MariaDB inside the ERPNext stack (`erpnext/`), not this server.
