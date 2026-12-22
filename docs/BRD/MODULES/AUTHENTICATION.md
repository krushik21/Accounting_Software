# Authentication and User Access – Module BRD

**Module code:** AUTH
**Module status:** FIRST RELEASE, requirements recorded (owner decisions 2026-12-14)
**Last updated:** 2026-12-14

## Scope
Login for **our own admin users** in the **Main Backend**, stored in **our PostgreSQL** (`accounting_db`).
- Not an ERPNext login. ERPNext users are not used by our app.
- Not the Wrapper's service authentication (that is ADR-012, backend-to-Wrapper only).
- Tested with Swagger UI (REQ-GEN-004) until the frontend is built.

## Plain-language summary
An admin logs in with email and password. The backend checks them against our users table and returns a short login token. Swagger (later the website) sends that token with every request. The token renews quietly for up to 7 days; logging out or disabling the admin ends access at once. The first admin is created once by a server command. There is no public sign-up.

## Functional Requirements
| ID | Title | Description | BRD Status |
|---|---|---|---|
| REQ-AUTH-001 | Admin login | An admin logs in to the Main Backend with email + password. Users are stored in PostgreSQL. Not ERPNext, not the Wrapper. | APPROVED |
| REQ-AUTH-002 | Admins only in first release | Every logged-in user is an admin with full access. Each user has a `role` field (only `ADMIN` for now) so staff roles can be added later without redesign. | APPROVED |
| REQ-AUTH-003 | Session length | Access token valid 15 minutes; refresh token renews it for up to 7 days. Logout, or disabling the admin, revokes access immediately. | APPROVED |
| REQ-AUTH-004 | First admin | The first admin is created once with a server-side setup command. No public sign-up endpoint. | APPROVED |
| REQ-AUTH-005 | Admin management | A logged-in admin can create, disable and re-enable other admins through the API. An admin cannot disable themselves or the last active admin. | APPROVED |
| REQ-AUTH-006 | Audit log | ~~Logins, logouts and admin changes recorded in an audit table.~~ Owner 2026-12-14: no audit table. These events are written to the application log only (`[Security]` lines with correlation ID). | DEPRECATED |
| REQ-AUTH-007 | Forgotten password | Not needed (owner, 2026-12-21). |  NOT NEEDED |
| REQ-AUTH-008 | Repeated wrong passwords | After 5 wrong passwords for an email the account cannot sign in for 15 minutes (the message says how long). The count resets on a good sign-in. Another admin can unlock it earlier (`POST /admin-users/{id}/unlock`). Numbers are constants in `backend/src/auth/lockout.ts`. | APPROVED (default numbers, owner to confirm: Q-020) |

## Technical design (proposed, follows the approved requirements)
- Passwords hashed with Argon2id; never stored or logged in plain text. Emails stored lower-case and unique.
- Access token: JWT signed by the backend (separate key from ADR-012), claims `sub` (user id), `role`, `exp`.
- Refresh token: random value, stored only as a hash in `refresh_sessions`, rotated on every use; reuse of an old one revokes that session.
- Tables (Prisma, `accounting_db`): `users` and `refresh_sessions`, approved by the owner 2026-12-14. See [DATABASE_DESIGN.md](../../DATABASE/DATABASE_DESIGN.md).
- Endpoints (prefix `/api`): `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `GET /admin-users`, `POST /admin-users`, `PATCH /admin-users/{id}` (enable/disable).
- All other backend endpoints require a valid access token, except health checks.
- Setup command: `yarn admin:create` (prompts for email, name and password; refuses if any user exists).
- Admin passwords set through the API or the setup command must be at least 8 characters (owner 2026-12-14; first draft said 12).

## Pending Clarifications
- Q-019: forgotten password reset (owner skipped the decision card 2026-12-14).
- Q-020: behaviour after repeated wrong passwords (owner skipped the decision card 2026-12-14).
See [OPEN_QUESTIONS.md](../OPEN_QUESTIONS.md).

## History
- 2026-12-14: Owner approved the schema, then removed `audit_events` ("audit_events not needed"). REQ-AUTH-006 DEPRECATED; security events go to the application log only.
- 2026-12-14: Placeholder replaced with owner-approved requirements (decision cards: admins only, short token + refresh, admins add admins in the app; "record via a PR").
