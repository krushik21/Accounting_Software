-- A debit / credit note line can say that part of its quantity is goods that physically went back
-- (debit note: out of our stock) or came back (credit note: into our stock).
ALTER TYPE "StockVoucherType" ADD VALUE IF NOT EXISTS 'DEBIT_NOTE';
ALTER TYPE "StockVoucherType" ADD VALUE IF NOT EXISTS 'CREDIT_NOTE';

ALTER TABLE "debit_note_items" ADD COLUMN "goods_back_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;
ALTER TABLE "credit_note_items" ADD COLUMN "goods_back_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;
