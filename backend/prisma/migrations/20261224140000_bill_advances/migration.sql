-- CreateTable
CREATE TABLE "supplier_bill_advances" (
    "id" UUID NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "advance_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "supplier_bill_advances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_bill_advances_advance_id_idx" ON "supplier_bill_advances"("advance_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_bill_advances_purchase_invoice_id_advance_id_key" ON "supplier_bill_advances"("purchase_invoice_id", "advance_id");

-- AddForeignKey
ALTER TABLE "supplier_bill_advances" ADD CONSTRAINT "supplier_bill_advances_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_bill_advances" ADD CONSTRAINT "supplier_bill_advances_advance_id_fkey" FOREIGN KEY ("advance_id") REFERENCES "supplier_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
