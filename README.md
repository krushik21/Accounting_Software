# Accounting Software

Accounting software for businesses (first release: one textile trading company), built as four independent parts:

```
Next.js frontend  →  Main Backend (NestJS)  →  ERPNext Wrapper (NestJS)  →  ERPNext v16 + India Compliance
     :3000                 :3001                       :3002                         :8080
                      PostgreSQL (main)          Wrapper DB (small)                 MariaDB
```

| Folder | What it is |
|---|---|
| `frontend/` | Next.js web app. Talks only to the Main Backend. |
| `backend/` | Main Backend. Business logic, users, masters, workflows. Never calls ERPNext directly. |
| `erpnext-wrapper/` | ERPNext Wrapper. The only component that talks to ERPNext. Internal only. |
| `erpnext/` | Docker config to build and run ERPNext v16 with India Compliance. |
| `infra/` | Local development infrastructure (PostgreSQL). |
| `docs/` | BRD (single source of truth), architecture, database, API, integration, development and testing docs. |

## How we work

1. **The BRD is the single source of truth.** Start at [docs/BRD/MASTER_BRD.md](docs/BRD/MASTER_BRD.md). No code is written for a requirement until it is **APPROVED** in [the register](docs/BRD/REQUIREMENT_REGISTER.md).
2. Every change has a GitHub issue linked to a requirement ID, one branch and one pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Tooling
- Node.js 24 LTS (`.nvmrc`), Yarn 4 via corepack, one `yarn.lock` per app.
- Docker + Docker Compose for ERPNext and PostgreSQL.

Setup instructions: [docs/DEVELOPMENT/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT/DEVELOPMENT_SETUP.md) (completed as Phase 0 progresses; plan in [PROJECT_SETUP_PLAN.md](docs/DEVELOPMENT/PROJECT_SETUP_PLAN.md)).
