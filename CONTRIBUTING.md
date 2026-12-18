# Contributing

## 1. BRD first
Understand → document in BRD → owner approves → design → develop → test → update BRD.
Code only for requirements marked **APPROVED** in `docs/BRD/REQUIREMENT_REGISTER.md`. If code and BRD disagree, stop and raise it; do not silently pick one.

## 2. Tickets
Every piece of work has a GitHub issue (Requirement, Task, Bug or Change request template) that names its requirement ID (e.g. `REQ-CUS-001`) or setup ticket (`SETUP-003`).

## 3. Branches
`main` is protected. Branch from `main`:
- `feat/REQ-CUS-001-create-customer`
- `setup/SETUP-003-erpnext-config`
- `docs/REQ-ARC-011-contract-update`
- `fix/<issue-number>-short-description`

## 4. Commits
`type(scope): ID short description`, e.g. `feat(backend): REQ-CUS-001 add customer DTO validation`.
Types: feat, fix, docs, chore, test, refactor, ci. Scopes: frontend, backend, wrapper, erpnext, infra, docs.

## 5. Pull requests
- One PR per ticket, title `ID: summary`, body uses the PR template.
- BRD, register, changelog and technical docs updated in the same PR when behaviour or contracts change.
- Tests pass. For accounting changes, verify the resulting ERPNext documents and ledger entries, not just a success response.
- The project owner reviews and approves every PR. Squash merge.

## 6. Never
- Commit `.env` files or secrets.
- Call ERPNext from `frontend/` or `backend/`.
- Access ERPNext's MariaDB directly.
- Re-implement accounting or GST calculations outside ERPNext.

## Accounting notes
Changes involving GST, TDS, RCM, ITC, TCS, MSME, place of supply or accounting documents must update the matching file in `docs/ACCOUNTING_INFO/` and its `CHANGELOG.md` in the same PR.
