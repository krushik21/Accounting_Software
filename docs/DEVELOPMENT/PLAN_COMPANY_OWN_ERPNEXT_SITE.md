# Plan: every company has its own ERPNext site (fully separate companies)

Status: **BUILT, including the save-first, connect-after flow of section 8.1 (2026-12-22, with the manual-site Option A). Who makes the site (Option A or B) is still a PENDING DECISION.** Written 2026-12-22 after the owner decided: "we have to create a new company fully separate, not share".
Resolves the pending ADR-004 (tenant mapping) and part of ADR-015 (who provisions a business). To be built in **one pull request**.

## 1. Why

Today there is one ERPNext site. Each of our companies is a separate ERPNext *Company* on that site, so the books (accounts, warehouses, GST, TDS) are separate, but these ERPNext masters are **shared by every company on the site**: items, units, customers, suppliers, banks, payment terms, TDS categories. Our app keeps them apart per company, but the wrapper writes them into ERPNext under one shared name, so two companies using the same item code or customer name overwrite each other there. (Found by reading the code on 2026-12-22; not run against duplicate names.)

Decision: **one ERPNext site per company.** A site has its own database, so nothing is shared. Our own database stays as it is (every row already carries its company id).

## 2. What the owner described (the user flow)

1. Someone creates a site in ERPNext (or ops does) and opens ERPNext's dashboard.
2. In ERPNext, the user generates an **API key and secret** (user settings → API Access → Generate Keys).
3. In our app, the admin opens **Create company**, fills the company details and, in a section **"Accounting connection"**, pastes the ERPNext address, site name, API key and API secret.
4. **Test connection** shows plain pass/fail checks before anything is saved.
5. Save creates the company; the wrapper runs the company setup on that site in the background (as today).
6. Later, the admin can change the connection (new key) from the company's settings.

Automatic site creation (we run `bench new-site` ourselves) is **not** in this PR. The design leaves one clean place for it (section 9).

## 3. Design

### 3.1 Where the credentials live
- **Only in the wrapper's own database** (ADR-011: it already keeps the tenant register). Encrypted at rest with AES-256-GCM using a key from the wrapper's environment (`TENANT_SECRET_KEY`, 32 bytes, required).
- **Never in our main database, never in the sync queue (outbox), never in logs, audit entries or API responses.** The main database keeps only non-secret facts: ERPNext address, site name, key hint (last 4 characters), connection status and last-checked time.
- The secret is sent once over the existing service-to-service channel (signed calls between backend and wrapper), in a **direct call at save time**, not through the outbox.

### 3.2 Wrapper changes
- `tenants` table gets: `erpBaseUrl`, `erpSiteName`, `apiKeyEnc`, `apiSecretEnc`, `keyHint`, `lastCheckedAt`, `connectionStatus`; unique on site name + address (one site per company).
- `ErpNextClient` stops reading one fixed address/site/key from settings. It resolves the **active company's** connection (decrypted, cached for a short time) for every call. Calls with no company (health, ping) use the default connection if one is configured.
- New endpoints (service-authenticated):
  - `POST /connections/test` — stateless check of a pasted connection, saves nothing.
  - `PUT /tenants/:id/connection` — save or replace a company's connection after a passing test.
- **Connection checks** (each with a plain message):
  1. address reachable (ping);
  2. key and secret accepted (logged-in user);
  3. that user can create companies and masters (System Manager role);
  4. ERPNext and India Compliance are installed, ERPNext major version 16;
  5. site has no company that belongs to another of our companies (empty fresh site, or the one that already belongs to this company);
  6. site name and address not used by another company.
- **Safety for a user-supplied address** (the server calls it): HTTPS required except for localhost in development; refuse private/metadata addresses in production (SSRF guard, allow-list switch `ALLOW_PRIVATE_ERPNEXT_URLS=1` for dev); short timeouts; never follow redirects; never echo the secret in errors.
- **Company setup on a site** (existing path, now per site): first-time wizard on a fresh site, then company, fiscal year, address. Added to it, all idempotent: the `TDS Receivable` account (found missing on both SKT and TST), and a readiness report of every account the app posts to.

### 3.3 Backend (main app) changes
- `companies` gets the non-secret connection fields and `connectionStatus`.
- `POST /companies` takes the connection fields; it **tests and saves the connection in the wrapper first**, then saves the company and queues the setup job (no secret in the job). If the wrapper says no, nothing is created and the admin sees the plain reason.
- `POST /companies/connection/test` (admin only) proxies the check; `PUT /companies/current/connection` replaces the key later (admin only, audited without values, re-tests first).
- When ERPNext later rejects the key (revoked or expired), sync errors read: "ERPNext no longer accepts this company's key. Update it in Company → Connection." (uses the existing plain-sync-error layer.)

### 3.4 Frontend changes
- **Create company** form: new section "Accounting connection" with the four fields, a **Test connection** button and a result list (green/red per check), and a short "How to get these" guide (steps 1–2 above) with the exact ERPNext menu path. Save stays disabled until a test has passed for the values on screen. Validation red inline, API reasons as toasts (project UI rules).
- **Company settings**: a **Connection** card showing address, site, key hint (never the secret), status and last checked, with **Test** and **Change key** actions.
- Plain language throughout; no codes, no "engine".

### 3.5 Existing data
- **SKT** (real) stays on the current site. A migration registers its connection from the wrapper's current settings so nothing changes for it. After that the old global settings become only the dev default.
- **TST** (test company created 2026-12-22 on the shared site) is not real: drop it, then create it again on its own site as the first test of this feature. Its ERPNext Company stays behind on the shared site (ERPNext cannot easily delete a company); leave it, named clearly as a test.

### 3.6 Docs and tracking (same PR)
- BRD: new requirements REQ-COM-008..012 (own site per company, pasted connection, test before save, change key, no secrets stored in the main app); close ADR-004; note ADR-015 decision for now: "the owner or ops creates the site, the admin pastes the key".
- `docs/TESTING/TEST_CASES.md`: fix the stale "second company refused" row; add the new cases.
- Admin guide: `docs/DEVELOPMENT/` "Creating a company's ERPNext site and key" (create site with `erpnext/scripts/create-site.sh`, install both apps, generate key).
- `docs/ACCOUNTING_INFO/`: the TDS Receivable account explanation, changelog line, and a CA question (how customer TDS should be booked) per the standing rule.
- API documentation, OpenAPI snapshot and frontend types regenerated.

## 4. Build order inside the one PR (separate commits)
1. Wrapper: encryption helper, `tenants` columns + migration, per-company client, connection test/save endpoints, safety guards, unit tests.
2. Wrapper: TDS Receivable + readiness report in company setup; migration step registering SKT's connection.
3. Backend: columns + migration, create/test/replace endpoints, audit, plain sync errors; e2e tests (mocked wrapper).
4. Frontend: Create company section, Connection card, tests.
5. Docs, BRD, test cases, OpenAPI/types.
6. Real check on the dev stack: create a second site, create the company through the screen, confirm nothing shared (same item code and customer name in both companies stay separate in ERPNext).

## 5. Tests
- Wrapper: secret is encrypted and never returned or logged; two companies with the same item code, unit and customer name stay separate on two sites; wrong key, wrong address, missing India Compliance and non-empty foreign site each give the right plain message; SSRF guard cases.
- Backend: create refused when the connection fails (nothing saved); secret absent from main database, outbox and audit; replace key; only admin.
- Frontend: Save disabled until test passes; messages; masked key.
- Real stack (manual, step 4.6): second site end to end.

## 6. Questions for the owner
1. **Who makes the site?** This PR assumes the owner or ops makes it and the admin pastes the key (as you described). Do you also want the app to create the site itself later (needs shell access to the ERPNext servers, takes minutes)? Recommended: later, as its own change.
2. **One ERPNext server for all sites, or a separate server per company?** Plan assumes one server hosting many sites (one address, the site name picks the site). If a company must be on a different machine, the same fields work (different address).
3. **Backups and upgrades** are then per site; who runs them? (Operations, not code.)
4. **TST:** OK to drop and recreate on its own site?

## 7. Risks
- The biggest code change is making the ERPNext client per company (every wrapper service uses it); covered by tests that run two companies side by side.
- A pasted key can be revoked later; the app shows a clear message and the Change key action.
- Handling secrets: must follow section 3.1 exactly (encrypted, wrapper only, never logged).
- Per-site cost: each site adds its own database and takes minutes for first-time setup.

## 8. How the site and its key come to exist (flow confirmed 2026-12-22 in section 8.1; who makes the site is still open)

**Fact (web search, not tested on our server):** self-hosted ERPNext has no web call that creates a site. A site is made by a server command (`bench new-site`). The setup wizard *is* a web call and the wrapper already runs it, but only on an existing site with a key. So the chain is: site (server command) → key → wizard (web call) → company.

**What is built today:** the create form asks for the ERPNext address, site name, key and secret of a site that **already exists**; someone makes the site and the key by hand first (`docs/DEVELOPMENT/CREATING_A_COMPANY_SITE.md`).

**Flow the owner described (2026-12-22), not built yet:** admin logs in → Create company → fills details → app saves the company → redirected to a connection page → owner/ops makes the key in ERPNext and pastes it → both sides are configured → dashboard. Correction agreed in discussion: ERPNext setup can only start after the key is saved (the app cannot talk to ERPNext without it), so the company is "Waiting for ERPNext connection" in between, the picker shows "Finish setup", and a progress screen redirects to the dashboard when ready.

**Open question that blocks the choice: who makes the site?**
- **Option A, manual:** ops runs `create-site.sh` and two key commands, then the admin pastes the key (needs server access).
- **Option B, automatic:** a small provisioning helper on the ERPNext server (the only thing allowed to run `bench new-site`, install ERPNext + India Compliance and generate the key; holds the database root password; reachable only by the wrapper with its signed service token) returns the key to the wrapper, which stores it encrypted and runs the wizard. The admin fills one form and sees a progress screen; no key page. Keep an "I already have a site" paste path. Needs a production hosting design; in development it would drive the Docker setup. A site takes a minute or two to create, first-time setup a few more.

**Not decided:** A or B; whether the connection moves out of the create form into a second page (flow above); where the helper runs in production; who runs backups and upgrades per site.

### 8.1 Flow the owner confirmed in discussion (2026-12-22): save first, connect after

1. **Create company** (admin): the company details and the ERPNext site name. The company is saved at once as "Waiting for ERPNext connection"; nothing is sent to ERPNext yet.
2. **The ERPNext site is made** by operations with the existing script (Option A, built first), using that site name. Later a helper (Option B) can do this step and could also make the key; the paste path
   would then stay only for clients who bring their own ERPNext.
3. **Connection page** (admin): the ERPNext address, an "Open ERPNext" button (opens the site; to check whether it can open the page with Generate Keys directly), fields for the key and secret, and Test
   connection. The company picker shows "Finish setup" until this is done.
4. **Setup runs by itself** once the key is saved: key stored encrypted in the wrapper, ERPNext first-time setup, the company with the India chart of accounts, the April–March year, the address with
   GSTIN and the TDS Receivable ledger. A progress screen ends on the dashboard.
5. **Finish business setup** (admin, `docs/PENDING.md` item 14): bank account, default payment terms, default customer group. The rest of Default Masters (import defaults, payment modes, readiness) runs by
   itself so the Accounting Readiness card is green on arrival.

**Built before this change:** the key stored encrypted, Test connection, Change Key, the background ERPNext company setup. **Changed by this flow:** the company can be saved before the connection exists (until now
nothing was saved unless the test passed), the waiting state, the connection page, "Finish setup" in the picker, the progress screen, the business-setup step.

**Built 2026-12-22 (branch `feat/company-setup-flow`):** the company is saved with its site name and waits (`awaitingConnection` is worked out from "no address, but a site name", so no database change); the connection page with "Open ERPNext", Test connection and Save & Set Up Company; the first key saved queues the one `COMPANY_SETUP` job; the company list says Finish setup / View progress / Fix setup; the progress screen with plain reasons, Retry Setup and Change Key; the optional business-setup step with Skip for now (step 5 is optional, not automatic: the owner said it can be skipped and done later under Default Masters); a Settings panel on the sidebar card with Change company, Log out and Delete company. Delete refuses any company that has saved records (found in every table with a company column, so a table added later is covered), asks for the name to be typed, and makes the accounting service forget the saved key; the ERPNext site is never touched.

**Changed 2026-12-23 (first real try on a new site):** ERPNext sends every sign-in on a new site to its setup wizard, so the admin could not reach API Access. The "Open ERPNext" button is gone; `erpnext/scripts/create-site.sh <site>` now prints the key and secret of the service user, and the admin pastes them (owner chose this over typing the Administrator password on our screen).

**Not yet seen:** any of this in a browser on a real second site.

**Still undecided:** who makes the site (Option A by hand, or B a helper); where the helper would run in production; who runs backups and upgrades per site (`docs/PENDING.md` item 5); whether Delete company should ever remove a company that has records (`docs/ACCOUNTING_INFO/CA_QUESTIONS.md` row 32).
