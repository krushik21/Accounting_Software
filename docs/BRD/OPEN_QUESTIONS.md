# Open Questions and Pending Decisions

**Last updated:** 2026-12-15

**Parked (owner, 2026-12-14):** business questions are answered module by module when development of that module starts. Project setup (Phase 0) comes first; see ../DEVELOPMENT/PROJECT_SETUP_PLAN.md.

Questions are asked one at a time, in the order below. Answers are copied here and then into the BRD.

| ID | Question | Why it matters | Affects | Status | Answer |
|---|---|---|---|---|---|
| Q-000 | Please share the Project Understanding & Technical Setup Guide and the code repository (GitHub link), if one exists. | The guide defines the architecture; the repo shows what already exists. | All | ANSWERED | 2026-12-14: No repository exists yet; repos created only after BRD and architecture are approved. Setup guide shared 2026-12-14 and captured in ../ARCHITECTURE/ARCHITECTURE.md. |
| Q-001 | Who will use this software: your own business, your clients' businesses, or will it be sold as a product (SaaS) to many businesses? | Decides multi-company / multi-tenant design, pricing, onboarding. | All | PARTLY ANSWERED | 2026-12-14: First version is for **textile businesses**; after building and testing, other kinds of businesses will be added. Still open: are these the owner's own businesses, clients, or paying sign-ups (SaaS)? |
| Q-002 | What kind of business(es) will use it: trading, retail, manufacturing, services, or a mix? | Decides whether inventory, manufacturing, or service billing is needed. | ITM, INV, SAL, PUR | PARTLY ANSWERED | 2026-12-14: Textile industry first. See Q-015 for which part of the textile chain. |
| Q-003 | Who are the users inside a business (owner, accountant, sales staff, storekeeper, auditor)? | Defines roles and permissions. | AUTH | OPEN | |
| Q-004 | Should different users see or do different things (for example sales staff cannot see the Profit and Loss report)? | Permission design. | AUTH, all | OPEN | |
| Q-005 | Will users only use our app, or will some also log in to ERPNext directly? | Decides whether ERPNext is fully hidden behind our backend. | AUTH, architecture | PARTLY ANSWERED | Guide: frontend never talks to ERPNext. Still open: may an admin or accountant ever use the ERPNext screens directly (e.g. for reports or corrections)? |
| Q-006 | What data must live in PostgreSQL versus only in ERPNext? | Avoids duplicate data getting out of sync. | Architecture, DATABASE | ANSWERED (DRAFT) | Ownership table in the guide, see ARCHITECTURE.md §2. Updated by ADR-001: three stores. Stock ownership still open as ADR-002. |
| Q-007 | Does one login need to handle more than one company? | Multi-company design. | COM | PARTLY ANSWERED | 2026-12-14: Start with one textile company; more businesses later (Q-001). |
| Q-008 | Is the business in India and registered under GST? Are e-invoicing and e-way bills needed? | GST invoices, tax templates, compliance reports; India Compliance is now included (ADR-005). | SAL, PUR, ACC, RPT | PARTLY ANSWERED | Guide lists GST calculations and GST reports, so Indian GST is implied. E-invoice / e-way bill still open. |
| Q-009 | Which sales steps are used: quotation, sales order, delivery, invoice, payment? Same question for purchases. | Defines the sales and purchase flows. | SAL, PUR | ANSWERED | 2026-12-14: Purchase: Purchase Order → Purchase Receipt → Purchase Invoice → Payment. Sales: Sales Order → Delivery Note → Sales Invoice → Payment. No quotation mentioned. |
| Q-010 | Do you need to track stock quantities (inventory), and in one or several warehouses? | Inventory module in or out. | INV | PARTLY ANSWERED | Delivery notes and purchase receipts are used, which move stock, so stock is tracked (ASSUMPTION until confirmed). Number of warehouses still open. |
| Q-011 | Are you moving from existing software or spreadsheets, and must old data be imported? | Data migration scope. | All | OPEN | |
| Q-012 | What must be in the first release (MVP), and is there a target date? | Phase planning. | All | PARTLY ANSWERED | 2026-12-14: Order = company setup, masters (customers, suppliers, items), purchase cycle, sales cycle, payments, records/reports, GST. Target date open. |
| Q-013 | Which reports matter most (ledgers, P&L, balance sheet, GST returns, outstanding payments)? | Report scope. | RPT | OPEN | |
| Q-014 | Where will it be hosted (your own server, cloud) and how many users/transactions per month are expected? | Infrastructure sizing. | Architecture | OPEN | |
| Q-015 | Which textile businesses come first? | Decides units, job work, lots. | ITM, INV, SAL, PUR, GST | ANSWERED | 2026-12-14: Not tracking production operations (no manufacturing or job-work tracking). One textile company doing buying and selling: company setup → masters → purchase cycle → sales cycle → records and GST. 2026-12-15: buys and sells a mix of fabric, yarn and ready-made garments (decision card). |
| Q-016 | Should the Wrapper have its own small database? | Owner asked for analysis before any new DB. | Wrapper, DATABASE | ANSWERED | 2026-12-14: Yes, small separate DB/schema (ADR-011). |
| Q-017 | Can ERPNext's own desk screens be used by anyone (admin, accountant), or is all access through our app only? | Affects security and whether data can change in ERPNext behind the Wrapper's back. | Security, Wrapper | OPEN | (refines Q-005) |
| Q-018 | When the company is set up, will its books start fresh from a date, or must opening balances (party balances, stock, account balances) be brought in from earlier books such as Tally? | Decides the opening-balance and data-import requirements in Company Setup. | COM, ACC, INV | ANSWERED | 2026-12-14: Start fresh from a chosen date; no opening balances (REQ-COM-005). |
| Q-019 | If an admin forgets their password, how is it reset? (another admin sets a temporary one, or an email link) | Email reset needs an email service first. | AUTH (REQ-AUTH-007) | OPEN | Owner skipped 2026-12-14 |
| Q-020 | After repeated wrong passwords, should the account lock for a while, or only slow down? | Protects admin accounts from password guessing. | AUTH (REQ-AUTH-008) | OPEN | Owner skipped 2026-12-14 |
| Q-021 | Must a purchase order exist before a purchase invoice? | Enforces the buying flow or allows direct bills. | MST (REQ-MST-006), PUR | ANSWERED | No (owner 2026-12-14): purchase orders live only in our app (ADR-017); ERPNext setting = No |
| Q-022 | Must a sales order exist before a sales invoice (and a delivery note)? | Enforces the selling flow or allows direct invoices. | MST (REQ-MST-006), SAL | ANSWERED | No (owner 2026-12-14): sales orders and delivery notes live only in our app (ADR-017); ERPNext setting = No |
| Q-023 | Must a supplier's bill number be unique per supplier? | Stops the same bill being entered twice. | MST (REQ-MST-006), PUR | ANSWERED | 2026-12-14 (owner, 13:18 UTC): **Yes, unique per supplier.** Earlier text: "OPEN, asked when MST-006 is built; recommended yes". |
| Q-024 | May stock go below zero? | Currently not allowed in ERPNext. | MST (REQ-MST-006), INV | OPEN | Now about our app's stock (ADR-017), not ERPNext; asked when the stock module is built |
| Q-025 | Will you use GST e-invoice and e-way bill from the software? | Needs a GST API account in India Compliance; e-way bill is switched on but not connected. | GST, SAL | OPEN | Before sales invoices |
| Q-026 | Must the business deduct TDS on purchases (e.g. 194Q when buying goods above ₹50 lakh a year, if turnover is above ₹10 crore) or collect TCS? | Decides whether tax withholding is set up (REQ-MST-009). | MST, PUR, SAL | OPEN | Docs check 2026-12-14 |
| Q-027 | How is closing stock valued and how often is it posted to accounting (monthly / yearly; FIFO / weighted average)? | Stock lives in our app (ADR-017); the balance sheet and profit need it. | INV, ACC, RPT | OPEN | Ask at reports |
| Q-028 | How many digits must an item's HSN/SAC code have: at least 6, at least 4 (turnover up to ₹5 crore), or exactly 8? | Validation on items and the India Compliance HSN setting. | ITM, GST | ANSWERED | 2026-12-15 06:05 UTC (decision card): at least 6 digits (6 or 8). |

## Pending architecture decisions
See [../ARCHITECTURE/ARCHITECTURE_DECISIONS.md](../ARCHITECTURE/ARCHITECTURE_DECISIONS.md): ADR-002, 003, 004, 006–010, 012–015.
