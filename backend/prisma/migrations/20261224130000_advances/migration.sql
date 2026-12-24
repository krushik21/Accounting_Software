-- AlterTable
ALTER TABLE "customer_payments" ADD COLUMN     "advance_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "advance_gst_rate" DECIMAL(5,2),
ADD COLUMN     "advance_used" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "is_opening" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "supplier_payments" ADD COLUMN     "advance_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "advance_used" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "is_opening" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tds_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "tds_category_id" UUID;

-- CreateTable
CREATE TABLE "customer_advance_uses" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "advance_id" UUID NOT NULL,
    "sales_invoice_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "customer_advance_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_advance_uses" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "advance_id" UUID NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "supplier_advance_uses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_advance_uses_advance_id_idx" ON "customer_advance_uses"("advance_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_advance_uses_payment_id_advance_id_sales_invoice_i_key" ON "customer_advance_uses"("payment_id", "advance_id", "sales_invoice_id");

-- CreateIndex
CREATE INDEX "supplier_advance_uses_advance_id_idx" ON "supplier_advance_uses"("advance_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_advance_uses_payment_id_advance_id_purchase_invoic_key" ON "supplier_advance_uses"("payment_id", "advance_id", "purchase_invoice_id");

-- AddForeignKey
ALTER TABLE "customer_advance_uses" ADD CONSTRAINT "customer_advance_uses_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "customer_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_advance_uses" ADD CONSTRAINT "customer_advance_uses_advance_id_fkey" FOREIGN KEY ("advance_id") REFERENCES "customer_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_advance_uses" ADD CONSTRAINT "customer_advance_uses_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_advance_uses" ADD CONSTRAINT "supplier_advance_uses_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "supplier_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_advance_uses" ADD CONSTRAINT "supplier_advance_uses_advance_id_fkey" FOREIGN KEY ("advance_id") REFERENCES "supplier_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_advance_uses" ADD CONSTRAINT "supplier_advance_uses_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
