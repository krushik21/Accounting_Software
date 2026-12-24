import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Env } from '../config/env.schema.js';
import { selectedCompanyId } from '../common/company-context.js';

/** Models whose rows belong to one company (they have a companyId column). */
const COMPANY_OWNED = new Set([
  'CompanyBankAccount',
  'CompanySettings',
  'CreditNote',
  'Customer',
  'CustomerPayment',
  'DebitNote',
  'DeliveryNote',
  'DocumentCounter',
  'Item',
  'ItemAttribute',
  'JournalChange',
  'JournalEntry',
  'JournalLine',
  'MasterListEntry',
  'OpeningBalance',
  'OpeningStock',
  'PaymentTermsTemplate',
  'PurchaseInvoice',
  'PurchaseOrder',
  'PurchaseReceipt',
  'PurchaseReturn',
  'SalesInvoice',
  'SalesOrder',
  'SalesReturn',
  'StockLedgerEntry',
  'Supplier',
  'SupplierPayment',
]);
const FILTERED = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'updateMany',
  'deleteMany',
]);
const BY_KEY = new Set(['findUnique', 'findUniqueOrThrow']);

/** Prisma client for the main application database (accounting_db). Connects lazily. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        // The adapter sends dates as plain text, which the server reads in ITS time zone. On a
        // database server set to e.g. Asia/Kolkata every timestamp would shift by 5.5 hours (retry
        // times landed in the past, so failed syncs retried at once). Pin the session to UTC.
        options: '-c timezone=UTC',
      }),
    });
    // Company isolation: while a request works inside one company, every read of company-owned
    // data is limited to that company, and a record fetched by id from another company is "not found".
    const scoped = this.$extends({
      query: {
        $allModels: {
          async $allOperations({ model, operation, args, query }) {
            const companyId = selectedCompanyId();
            if (!companyId || !COMPANY_OWNED.has(model)) return query(args);
            if (FILTERED.has(operation)) {
              const a = args as { where?: unknown };
              a.where = a.where ? { AND: [a.where, { companyId }] } : { companyId };
              return query(args);
            }
            const result = await query(args);
            if (BY_KEY.has(operation) && result && typeof result === 'object') {
              const owner = (result as { companyId?: string }).companyId;
              if (owner && owner !== companyId) {
                if (operation === 'findUniqueOrThrow') {
                  throw new Error('No record found');
                }
                return null;
              }
            }
            return result;
          },
        },
      },
    });
    Object.defineProperties(scoped, {
      isReachable: { value: () => this.isReachable() },
      onModuleDestroy: { value: () => this.onModuleDestroy() },
    });
    return scoped as unknown as PrismaService;
  }

  async isReachable(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
