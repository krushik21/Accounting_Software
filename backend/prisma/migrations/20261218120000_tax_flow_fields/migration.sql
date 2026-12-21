-- Tax flow fields: reverse charge and place of supply on purchase invoices; place of supply and export flag on sales invoices.
ALTER TABLE "purchase_invoices"
  ADD COLUMN "is_reverse_charge" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "place_of_supply" TEXT;

ALTER TABLE "sales_invoices"
  ADD COLUMN "place_of_supply" TEXT,
  ADD COLUMN "is_export" BOOLEAN NOT NULL DEFAULT false;
