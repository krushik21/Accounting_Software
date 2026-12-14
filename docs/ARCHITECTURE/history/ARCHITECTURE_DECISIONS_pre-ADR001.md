# Architecture Decisions Register (ADR)

All PENDING. Each is presented to the owner one at a time with options and a recommendation; nothing is decided silently.

| ID | Decision | Why it matters | Options | Status |
|---|---|---|---|---|
| ADR-001 | Who is the "source of truth" for stock (inventory) quantities and stock movements? | The guide puts delivery notes, purchase receipts and warehouses in PostgreSQL, but also gives "stock accounting" to ERPNext. In ERPNext, stock value in the ledger is only updated by stock documents (Delivery Note, Purchase Receipt, Stock Entry, or invoices with "update stock"). If those documents live only in PostgreSQL, ERPNext's stock ledger and inventory value will be wrong unless we sync them. | (a) NestJS keeps the workflow and pushes every stock movement to ERPNext; (b) ERPNext owns stock entirely and NestJS reads it; (c) no perpetual inventory in ERPNext | PENDING |
| ADR-002 | Where are invoice totals and GST calculated for display before saving? | The guide says ERPNext does GST calculations and NestJS must not re-implement them, yet the user needs to see totals while filling the form. | (a) NestJS asks ERPNext for a calculated draft before submit; (b) NestJS calculates a preview and ERPNext's figures win on save | PENDING |
| ADR-003 | Tenant mapping: one ERPNext site with many companies, or one site per business | Isolation, backups, upgrades, cost. Existing sites business-a.local and business-b.local suggest site-per-business was being tried. | (a) one site, many companies; (b) one site per business; (c) mixed | PENDING |
| ADR-004 | GST support in ERPNext v16 | Since v14, Indian GST lives in a separate app, **India Compliance** (resilient-tech/india-compliance, v16 releases available). The standard pwd.yml image ships ERPNext only. | **Chosen: (a) include India Compliance** in the ERPNext Docker setup (custom frappe_docker image with ERPNext v16 + India Compliance v16). | DECIDED by owner 2026-12-14 |
| ADR-005 | ORM: TypeORM or Prisma | Required by the guide before implementation. | TypeORM / Prisma | PENDING |
| ADR-006 | Sync model: synchronous ERPNext call during the user's request, or background queue | Affects user experience when ERPNext is slow or down, and retry design. | (a) synchronous; (b) queued (e.g. BullMQ on Redis); (c) synchronous for invoices, queued for masters | PENDING |
| ADR-007 | Repository layout: one monorepo or three repos | Guide shows one root folder with three apps. | monorepo / three repos | PENDING |
| ADR-008 | Authentication method in NestJS (sessions vs JWT, refresh tokens) | Security and frontend session handling. | | PENDING |
| ADR-009 | Who can edit or cancel a submitted accounting document, and how is that mirrored? | ERPNext submitted documents can't be edited, only cancelled and amended. The app's workflow must follow that. | | PENDING (business question first) |

## ADR-004 detail: India Compliance (DECIDED 2026-12-14)

- **Decision:** The ERPNext accounting engine includes the India Compliance app for GST.
- **Consequences (to be designed in the technical phase, not done now):**
  - The plain pwd.yml image is not enough; a custom image must be built with frappe_docker (apps list: erpnext v16 + india_compliance on a matching v16 release).
  - Existing sites (business-a.local, business-b.local) would need the app installed. That changes those sites, so it needs the owner's go-ahead and a backup first.
  - India Compliance adds GST fields and doctypes (GSTIN on parties, HSN/SAC on items, GST tax templates, GSTR reports). Our customer, supplier, item and invoice designs must map to those fields.
  - E-invoice and e-way bill features in India Compliance need GSP/API credentials; whether we use them is still Q-008.
