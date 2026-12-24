# Deployment requirements

Written 2026-12-24 from the code, the local setup and published price lists. **Nothing has been deployed or load-tested yet.** Sizes for real use are estimates; prices come from third-party pages, so check the provider's own page before buying.

## 1. What has to run

| Part | What it is | Port | Needs |
|---|---|---|---|
| Web app (`frontend/`) | Next.js. The only thing users open | 3000 | Node 24.9+ |
| Backend (`backend/`) | NestJS API and background sync worker | 3001 | Node 24.9+, its database |
| Accounting service (`erpnext-wrapper/`) | NestJS, the only caller of ERPNext | 3002 | Node 24.9+, its database |
| PostgreSQL 18 | two databases: `accounting_db`, `erp_wrapper_db`, one user each | 5432 | disk, backups |
| ERPNext 16 + India Compliance | 9 containers: web, app, websocket, 2 workers, scheduler, MariaDB 11.8, 2 Redis | 8080 | Docker, Docker Compose v2 |
| Site helper (`erpnext/helper/`) | creates a company's ERPNext site from the app's button | 3003 | runs on the ERPNext server, needs Docker access |
| Reverse proxy (to add) | Caddy, nginx or Traefik: HTTPS and domain names | 443 | SSL certificates |

Only port 443 (and SSH for you) is open to the internet. Databases, Redis, the backend, the accounting service and the site helper are never public.

Each company has its **own ERPNext site** (its own database) on the shared ERPNext server.

## 2. Measured on the development Mac (idle, very little data)

| Part | Memory | Disk |
|---|---|---|
| ERPNext, all 9 containers, 5 sites | about 1.3 GB (app 475 MB, MariaDB 360 MB) | image 7.75 GB; one site: about 70 MB database, 1 MB files |
| Backend (development mode) | about 220 MB | |
| Accounting service | about 90 MB | |
| Web app | about 100 MB | build output 630 MB |
| PostgreSQL | about 100 MB | |
| Libraries (`node_modules`, three apps) | | about 2 GB |
| Docker build cache after building ERPNext | | 23 GB |

Under real use memory rises several times over. Building the ERPNext image and the web app needs much more memory and disk than running them: build in CI or on a separate machine and copy the result, or clean the build cache after each build.

## 3. The three options

The user capacity figures are rough estimates, not tested.

### Option 1: everything on one server

```
Internet ── 443 ── [ proxy ─ web ─ backend ─ accounting service ─ PostgreSQL ─ ERPNext stack ─ site helper ]
```

| | Trial / pilot (up to about 5 companies) | Recommended start (about 25 companies, 30 users at once) |
|---|---|---|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 8 GB + 4 GB swap | 16 GB |
| SSD | 100 GB | 200 GB |

- **For:** cheapest, simplest, no network between parts to secure.
- **Against:** one failure stops everything; a heavy ERPNext job or an upgrade slows or stops the app too.

### Option 2: ERPNext on one server, everything of ours on another

```
Internet ── 443 ── [ A: proxy ─ web ─ backend ─ accounting service ─ PostgreSQL ] ──► [ B: ERPNext stack ─ site helper ]
```

| | A: app server | B: ERPNext server |
|---|---|---|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 8 GB | 8 GB (16 GB beyond about 25 companies) |
| SSD | 100 GB | 200 GB |

- **For:** ERPNext load and upgrades do not slow the app; each server can grow on its own; our code already expects ERPNext to be elsewhere.
- **Against:** two servers to patch and back up; the site helper must be reachable from server A.

### Option 3: ERPNext, accounting service and app each on their own server

```
Internet ── 443 ── [ A: proxy ─ web ─ backend ─ app DB ] ──► [ C: accounting service ─ its DB ] ──► [ B: ERPNext stack ─ site helper ]
```

| | A: app | C: accounting service | B: ERPNext |
|---|---|---|---|
| CPU | 2 vCPU | 1–2 vCPU | 4 vCPU |
| RAM | 8 GB | 4 GB | 8–16 GB |
| SSD | 100 GB | 50 GB | 200 GB |

- **For:** the keys of every company's ERPNext sit on a server the internet never reaches; the accounting engine can be replaced without touching the app server.
- **Against:** most cost and work. It does not add speed: the accounting service is small.

### Recommendation
Start with **Option 1** (4 vCPU, 16 GB, 200 GB) for the pilot and first clients, with daily backups kept off the server. Move to **Option 2** when you have paying clients who cannot afford an outage, or memory stays above 75%. Choose Option 3 only if a client or a security review asks for it.

Keep each part in its own containers from the start, so moving to Option 2 means copying data and changing addresses, not changing code.

None of the three is high availability: if a server fails, its parts are down until it is restored.

## 4. Monthly server cost

Approximate, for the sizes above, before backups and domain.

| Provider | Option 1 | Option 2 | Option 3 |
|---|---|---|---|
| Hostinger VPS (renewal price, + 18% GST) | ₹2,399 (KVM 4) | ₹3,598 (KVM 2 + KVM 4) | ₹4,597 (KVM 2 + KVM 1 + KVM 4) |
| AWS Lightsail, Mumbai | about $84 | about $128 (8 GB + 16 GB) | about $152 |
| DigitalOcean | about $96 | about $144 | about $168 |

- Options 2 and 3 are priced with a 16 GB ERPNext server, as Hostinger's 8 GB plan has only 2 vCPU. On AWS or DigitalOcean an 8 GB ERPNext server saves about $40–48.
- Hostinger's first-term offers are much lower than the renewal price. Check that it offers a private network before using it for Option 2 or 3.
- AWS Mumbai gives half the usual data transfer allowance.
- Price sources: [Hostinger India](https://www.digitalpritam.in/hostinger-vps/), [Lightsail India](https://www.digitalpritam.in/aws-lightsail-india/), [DigitalOcean](https://onedollarvps.com/pricing/digitalocean-pricing). All third party.
- **Also budget:** off-server backup storage (object storage in India, a few hundred rupees a month at first), a domain (about ₹1,000 a year), SSL (free with Let's Encrypt).

## 5. Storage planning

| Item | Plan for (estimate) |
|---|---|
| Operating system, Docker images, app builds | 40 GB |
| Each company's ERPNext site | 0.5–1 GB per year |
| App database, all companies | 5 GB in the first year |
| Logs (with rotation on) | 10 GB |
| Backups held on the server (7 days) | about 3 times the live data |

Watch disk use and alert at 75%.

## 6. Domains and HTTPS (needed for all options)

- `app.yourdomain.com` → web app. **HTTPS is required:** in production the sign-in cookies are only sent over HTTPS.
- `<company>.erp.yourdomain.com` → ERPNext. Use a wildcard DNS record and wildcard certificate so a new company needs no manual step.
- The accounting service accepts a company's ERPNext address **only if it is public HTTPS**. Private addresses are refused unless `ALLOW_PRIVATE_ERPNEXT_URLS=true`, which also allows plain http and removes that protection. Prefer public HTTPS names, limited by firewall to your own servers.

## 7. Settings for production

| Where | Set |
|---|---|
| All three apps | `NODE_ENV=production` |
| Backend and accounting service | `SWAGGER_ENABLED=false` |
| Backend | `DATABASE_URL`, `ACCOUNTING_ENGINE_URL`, `SERVICE_PRIVATE_KEY`, `AUTH_JWT_SECRET` (32+ characters), `DEMO_DATA=false` |
| Accounting service | `WRAPPER_DATABASE_URL`, `TENANT_SECRET_KEY`, `SERVICE_AUTH_PUBLIC_KEY_MAIN_BACKEND`, `SITE_HELPER_URL`, `SITE_HELPER_TOKEN` |
| Web app | `BACKEND_API_URL` |
| ERPNext (`erpnext/.env`) | new `DB_PASSWORD` and `ADMIN_PASSWORD`, `SITE_HELPER_SUFFIX` = your domain, `SITE_HELPER_SITE_URL=https://{site}`, `SITE_HELPER_HOST` (private address in Options 2 and 3) |

**Never lose `TENANT_SECRET_KEY`.** The stored ERPNext keys cannot be read without it. Keep a copy of all secrets outside the server.

## 8. Backups (not built yet)

What exists: `erpnext/scripts/backup-site.sh` backs up **one** site, by hand, onto the same disk. Nothing backs up PostgreSQL.

To build before real clients:
1. Every night: each ERPNext site (database and files), both PostgreSQL databases, `erpnext/helper/.sites.json`.
2. Copy them off the server, to storage **in India**. For companies, Indian rules are understood to require a daily backup of electronic books on a server in India (CA question 57; unconfirmed).
3. Keep 7 daily, 4 weekly, 12 monthly. How many years in all: ask your CA.
4. Restore one onto a spare machine before the first client, then every quarter.

## 9. What is missing in the code before deploying

| # | Missing | Effort |
|---|---|---|
| 1 | Dockerfiles and a production Compose file for the web app, backend and accounting service (only the dev database and ERPNext have them) | 1–2 days |
| 2 | Production PostgreSQL setup (the file in `infra/` is for development) | with 1 |
| 3 | Reverse proxy and certificates, and the ERPNext setup with HTTPS (today it publishes plain port 8080) | 1–2 days |
| 4 | Site helper as a service that restarts itself, with a private or TLS link in Options 2 and 3 | half a day |
| 5 | Automatic backups and a tested restore | 1–2 days |
| 6 | Monitoring and alerts (health checks exist at `/api/health`), log rotation | 1 day |
| 7 | Deployment steps or pipeline (CI only tests) | 1 day |
| 8 | A load test, to replace the estimates in section 3 | 1 day |

The effort figures are estimates.

## 10. Order of a first deployment

1. Buy the server (Ubuntu LTS), add a non-root user, SSH keys only, firewall open on 22 and 443.
2. Point the domain and the wildcard name at it.
3. Install Docker; build or load the ERPNext image; start the ERPNext stack; create the first site (`erpnext/README.md`).
4. Start PostgreSQL; run `prisma migrate deploy` for the accounting service and the backend.
5. Make the service keys (`yarn keys:generate` in the accounting service) and fill the three env files.
6. Start the accounting service, the backend and the web app; run the site helper.
7. Create the first admin (`npm run admin:create` in `backend/`).
8. Add the proxy and HTTPS, turn on backups and monitoring.
9. Create a test company end to end, run the test cases, restore a backup once.
