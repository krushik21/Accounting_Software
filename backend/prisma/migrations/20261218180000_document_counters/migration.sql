-- One counter per company and document type; replaces "count + 1" numbering, which duplicated
-- numbers under concurrent saves and after a document was deleted.
CREATE TABLE "document_counters" (
    "company_id" UUID NOT NULL,
    "prefix" TEXT NOT NULL,
    "last_number" INTEGER NOT NULL,
    CONSTRAINT "document_counters_pkey" PRIMARY KEY ("company_id", "prefix")
);

-- Start each counter at the highest number already used.
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'PO', MAX(substring("code" from '[0-9]+$')::int) FROM "purchase_orders" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'PR', MAX(substring("code" from '[0-9]+$')::int) FROM "purchase_receipts" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'PRET', MAX(substring("code" from '[0-9]+$')::int) FROM "purchase_returns" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'PINV', MAX(substring("code" from '[0-9]+$')::int) FROM "purchase_invoices" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'DN', MAX(substring("code" from '[0-9]+$')::int) FROM "debit_notes" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'PAY', MAX(substring("code" from '[0-9]+$')::int) FROM "supplier_payments" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'SO', MAX(substring("code" from '[0-9]+$')::int) FROM "sales_orders" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'DLN', MAX(substring("code" from '[0-9]+$')::int) FROM "delivery_notes" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'SRET', MAX(substring("code" from '[0-9]+$')::int) FROM "sales_returns" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'SINV', MAX(substring("code" from '[0-9]+$')::int) FROM "sales_invoices" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'CN', MAX(substring("code" from '[0-9]+$')::int) FROM "credit_notes" GROUP BY "company_id";
INSERT INTO "document_counters" ("company_id","prefix","last_number")
SELECT "company_id", 'REC', MAX(substring("code" from '[0-9]+$')::int) FROM "customer_payments" GROUP BY "company_id";
