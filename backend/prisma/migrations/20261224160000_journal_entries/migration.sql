-- CreateEnum
CREATE TYPE "JournalKind" AS ENUM ('JOURNAL', 'CONTRA', 'DEPRECIATION', 'OPENING');

-- CreateEnum
CREATE TYPE "JournalAction" AS ENUM ('CREATE', 'EDIT', 'DELETE', 'SUBMIT', 'CANCEL', 'REVERSE', 'SYNC_RETRY');

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "posting_date" DATE NOT NULL,
    "kind" "JournalKind" NOT NULL,
    "narration" VARCHAR(500) NOT NULL,
    "reference_no" VARCHAR(100),
    "reference_date" DATE,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "DocStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "client_request_id" UUID NOT NULL,
    "reversal_of_id" UUID,
    "erp_name" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(3),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "journal_entry_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "account_name" TEXT NOT NULL,
    "account_type" TEXT NOT NULL DEFAULT '',
    "root_type" TEXT NOT NULL DEFAULT '',
    "debit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "note" VARCHAR(200),

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_changes" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "journal_entry_id" UUID NOT NULL,
    "action" "JournalAction" NOT NULL,
    "changed_by_id" UUID,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "journal_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "journal_entries_company_id_posting_date_idx" ON "journal_entries"("company_id", "posting_date" DESC);

-- CreateIndex
CREATE INDEX "journal_entries_company_id_status_idx" ON "journal_entries"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_company_id_code_key" ON "journal_entries"("company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_company_id_client_request_id_key" ON "journal_entries"("company_id", "client_request_id");

-- CreateIndex
CREATE INDEX "journal_lines_company_id_account_name_idx" ON "journal_lines"("company_id", "account_name");

-- CreateIndex
CREATE UNIQUE INDEX "journal_lines_journal_entry_id_line_no_key" ON "journal_lines"("journal_entry_id", "line_no");

-- CreateIndex
CREATE INDEX "journal_changes_journal_entry_id_changed_at_idx" ON "journal_changes"("journal_entry_id", "changed_at");

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_changes" ADD CONSTRAINT "journal_changes_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One side per line, never negative.
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_one_side" CHECK ("debit" >= 0 AND "credit" >= 0 AND ("debit" > 0) <> ("credit" > 0));

-- One reversal per entry that is still alive.
CREATE UNIQUE INDEX "journal_entries_one_reversal" ON "journal_entries"("reversal_of_id") WHERE "status" NOT IN ('CANCELLED', 'DELETED');
