# Creating a company's ERPNext site and key

Every company in the app has **its own ERPNext site** (decision ADR-004, 2026-12-22). The app does not create the site itself yet (see `PLAN_COMPANY_OWN_ERPNEXT_SITE.md` section 8, Option B), so someone makes the site and a key for it, in this order of events:

1. The admin **saves the company** in the app with its site name (section 2). The company waits as "Waiting for ERPNext connection".
2. Someone **makes the site** with that exact name (section 1).
3. The admin **connects the company** by pasting the key and secret made with the site (section 3). Setup in ERPNext then runs by itself (section 4).

The site can be made before or after the company is saved; the company only needs it when it is connected.

## The one-button way

Where the **site helper** runs on the ERPNext server (`erpnext/README.md`, "Site helper"), nobody runs commands: the admin saves the company (section 2), presses **Create ERPNext Site** on the next screen, waits a few minutes, and the books are set up. The key is never shown. The site name must be lower case and end with the helper's allowed ending (locally `.localhost`). The sections below are the by-hand way, for a server without the helper or a site made elsewhere ("I already have a site and its key").

## 1. Make the site (whoever looks after the ERPNext server)

On the ERPNext server, with the same ERPNext image the other sites use (ERPNext 16 + India Compliance):

```bash
cd erpnext
./scripts/create-site.sh acme.localhost   # the new company's site name
```

That creates the site, installs ERPNext and India Compliance, makes the service user the app signs in as, and **prints the site name, API key and API secret**. Give the key and secret to the company's admin safely (they are not saved anywhere and are not shown again). Without a name the script makes the server's default site (`SITE_NAME` in `erpnext/.env`). Use one site name per company, for example `acme.localhost` in development or `acme.erp.example.com` in production, and the same name in the app. One ERPNext server can host many sites; the app tells ERPNext which site a call is for by name.

If the key is lost, `./scripts/site-key.sh acme.localhost` makes a new secret. A company already connected to that site then needs it (**Change Key**).

Do **not** run ERPNext's setup wizard by hand. A new site sends everyone who signs in to that wizard, which is also why the key is made here and not in ERPNext's screens: the app runs the setup itself, with the company's details.

## 2. Save the company in the app

**Company list → Add company** (the list is shown after signing in, and from **Settings → Change company** in the sidebar). Fill in the company details and the **ERPNext Site**, then **Save Company & Continue**. Nothing is sent to ERPNext yet. The site name must be used by no other company (any letter case); the app says which company has it.

## 3. Connect the company (admin)

The next screen is **Connect to ERPNext**. A company that was left half-way shows **Finish setup** on the company list and returns here.

| Field | What to put |
|---|---|
| ERPNext Address | the address ERPNext is reached on, e.g. `https://erp.example.com`. Local development: the site's own name, `http://acme.localhost:8080` (not `http://localhost:8080`; needs `ALLOW_PRIVATE_ERPNEXT_URLS=true` on the accounting service) |
| Site Name | filled in from step 2 |
| API Key / API Secret | the two values printed when the site was made (section 1) |

**Test Connection** checks the address, the key, the user's permission, that ERPNext 16 and India Compliance are installed, and that no other company in the app uses this site. **Save & Set Up Company** runs the same checks first; the key is not kept unless they pass.

## 4. Setup runs by itself

Once the key is saved the app sets up the company in ERPNext: the first-time wizard, the company, the India chart of accounts, the April-March year, the address with the GSTIN and the TDS Receivable ledger. A progress screen says what is being made; a short ERPNext outage shows "trying again by itself", and a real refusal shows a plain reason with **Retry Setup** and **Change Key**.

## 5. Finish business setup (optional)

When the books are ready, an optional step offers a **bank account**, **payment terms** (Net 30 filled in) and the **default customer group and territory**. Every part can stay empty, and **Skip for now** goes straight to the dashboard; the same things are on **Company** and **Default Masters**. Opening the step copies ERPNext's standard groups, territories and units into the app. Saving puts the bank account first, then the payment terms, waits until ERPNext has the bank account, and only then saves the sales defaults, so the payment modes can be linked to that bank. A brand-new company starts with the GST accounts, the default ledgers and "stock kept out of accounting" green and the bank account, payment modes, payment terms and sales defaults missing (read from the code, not yet seen on a new site).

## Deleting a company

**Settings (company card at the bottom of the sidebar) → Delete company.** The company name must be typed again. The app refuses while **anything is saved in the company** (items, parties, documents, stock; the refusal lists what is there), so books are never thrown away by a slip. A company with nothing saved is removed with its settings and queued jobs, and the accounting service forgets its saved key. **Its ERPNext site is not touched**: whoever looks after ERPNext removes the site if it is not needed. The retention rules behind this are `docs/ACCOUNTING_INFO/CA_QUESTIONS.md` row 32.

## Where the key lives

Only in the accounting service's own database, encrypted (needs `TENANT_SECRET_KEY` there: 32 random bytes in base64, `openssl rand -base64 32`). Back that key up with the other secrets: without it the saved keys cannot be read, and each company's key would have to be pasted again with **Change Key**. The main app keeps only the address, the site name and the last 4 characters of the key.

## Changing the key later

**Company → Accounting Connection → Change Key.** Same address and site only; a company cannot be moved to a different site, because its documents are in the old one. Revoked or expired keys show up as failed syncs ("ERPNext no longer accepts this company's key"); changing the key retries them.

## Companies made before this change

They keep using the shared default site (the one in the accounting service's settings) and show a note on their Accounting Connection card. A new company can never use that site. Moving an old company to its own site is a separate step.
