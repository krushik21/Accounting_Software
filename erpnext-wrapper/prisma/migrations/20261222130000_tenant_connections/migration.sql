-- CreateTable
CREATE TABLE "tenant_connections" (
    "tenant_id" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "site_name" TEXT NOT NULL,
    "api_key_enc" TEXT NOT NULL,
    "api_secret_enc" TEXT NOT NULL,
    "key_hint" TEXT NOT NULL,
    "last_checked_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tenant_connections_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenant_connections_base_url_site_name_key" ON "tenant_connections"("base_url", "site_name");
