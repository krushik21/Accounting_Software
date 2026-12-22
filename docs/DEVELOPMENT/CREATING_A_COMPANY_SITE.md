# Creating a company's ERPNext site and key

Every company in the app has **its own ERPNext site** (decision ADR-004, 2026-12-22). Before an admin can create a company in the app, someone must make the site and a key for it. The app does not create sites itself (that may come later).

## 1. Make the site (whoever looks after the ERPNext server)

On the ERPNext server, with the same ERPNext image the other sites use (ERPNext 16 + India Compliance):

```bash
cd erpnext
./scripts/create-site.sh        # uses SITE_NAME from erpnext/.env; edit it to the new company's site name first
```

That creates the site and installs ERPNext and India Compliance. Use one site name per company, for example `acme.localhost` in development or `acme.erp.example.com` in production. One ERPNext server can host many sites; the app tells ERPNext which site a call is for by name.

## 2. Make the key (in ERPNext)

1. Open the new site in a browser and sign in as **Administrator** (or a user with the System Manager role).
2. Click your picture at the top right, then **My Settings**.
3. Scroll to **API Access** and click **Generate Keys**.
4. Copy the **API Secret** at once: ERPNext shows it only once. The **API Key** stays on the page.

## 3. Create the company in the app

**Companies → New company.** Fill in the company details, then **Accounting Connection**:

| Field | What to put |
|---|---|
| ERPNext Address | the address ERPNext is opened on, e.g. `https://erp.example.com` (local development: `http://localhost:8080`, needs `ALLOW_PRIVATE_ERPNEXT_URLS=true` on the accounting service) |
| Site Name | the site's name, e.g. `acme.localhost` |
| API Key / API Secret | from step 2 |

**Test Connection** checks the address, the key, the user's permission, that ERPNext 16 and India Compliance are installed, and that no other company in the app uses this site. Creating the company runs the same test first; nothing is saved if a check fails.

## Where the key lives

Only in the accounting service's own database, encrypted (needs `TENANT_SECRET_KEY` there: 32 random bytes in base64, `openssl rand -base64 32`). Back that key up with the other secrets: without it the saved keys cannot be read, and each company's key would have to be pasted again with **Change Key**. The main app keeps only the address, the site name and the last 4 characters of the key.

## Changing the key later

**Company → Accounting Connection → Change Key.** Same address and site only; a company cannot be moved to a different site, because its documents are in the old one. Revoked or expired keys show up as failed syncs ("ERPNext no longer accepts this company's key"); changing the key retries them.

## Companies made before this change

They keep using the shared default site (the one in the accounting service's settings) and show a note on their Accounting Connection card. A new company can never use that site. Moving an old company to its own site is a separate step.
