-- Party-level tax settings: supplier lower-deduction certificate (s.197), customer TCS and customer-deducted TDS.
ALTER TABLE "suppliers"
  ADD COLUMN "tds_lower_cert_no" TEXT,
  ADD COLUMN "tds_lower_rate" DECIMAL(5,2),
  ADD COLUMN "tds_lower_valid_from" DATE,
  ADD COLUMN "tds_lower_valid_to" DATE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_tds_lower_rate_check"
  CHECK ("tds_lower_rate" IS NULL OR ("tds_lower_rate" >= 0 AND "tds_lower_rate" <= 100));

ALTER TABLE "customers"
  ADD COLUMN "tcs_applicable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "tcs_section" TEXT,
  ADD COLUMN "tcs_rate" DECIMAL(5,2),
  ADD COLUMN "deducts_tds" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "deducts_tds_section" TEXT;
ALTER TABLE "customers" ADD CONSTRAINT "customers_tcs_rate_check"
  CHECK ("tcs_rate" IS NULL OR ("tcs_rate" >= 0 AND "tcs_rate" <= 20));
