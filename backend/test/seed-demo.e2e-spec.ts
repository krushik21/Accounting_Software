/**
 * Sales end-to-end against a real PostgreSQL (REQ-SAL-001..007; ADR-017).
 * The Wrapper is replaced by a recorder; the worker is driven with drain(). Needs TEST_DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { HttpStatus, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import {
  AccountingEngineClient,
  type CallContext,
} from '../src/accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../src/common/error-codes.js';
import { createFirstAdmin } from '../src/cli/create-first-admin.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { seedDemo } from '../scripts/seed-demo-data.mjs';
import { SyncWorkerService } from '../src/sync/sync-worker.service.js';
import { checkContract } from './support/contract.js';

const DB = process.env.TEST_DATABASE_URL;
const ADMIN = { email: 'owner@example.com', fullName: 'Owner', password: 'owner-pass-1' };
const COMPANY = {
  name: 'Shree Krishna Textiles',
  abbreviation: 'SKT',
  legalName: 'Shree Krishna Textiles Private Limited',
  gstin: '24AAPFU0939F1Z1',
  stateCode: '24',
  addressLine1: 'Plot 12, Ring Road',
  city: 'Surat',
  pincode: '395003',
  booksStartDate: '2026-12-01',
  connection: {
    baseUrl: 'http://erp.test',
    siteName: 'e2e.localhost',
    apiKey: 'e2e-key-1234',
    apiSecret: 'e2e-secret',
  },
};

interface Call {
  method: string;
  path: string;
  ctx: CallContext;
  body: Record<string, unknown>;
}

describe.skipIf(!DB)('Demo data script (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  let supplierId: string;
  let itemId: string;
  let uomId: string;
  let warehouseId: string;
  let bankAccountId: string;

  const engine = {
    ready: async () => ({ status: 'ready', checks: {} }),
    request: async (
      method: string,
      path: string,
      ctx: CallContext,
      body: Record<string, unknown>,
    ) => {
      checkContract(method, path, body);
      if (path === '/connection')
        return { baseUrl: 'http://erp.test', siteName: 'e2e.localhost', keyHint: '…1234' };
      calls.push({ method, path, ctx, body });
      if (path.endsWith('/discard')) return { deleted: true };
      if (path === '/companies') return { companyRef: body.companyName, status: 'READY' };
      if (path.startsWith('/masters/lists/')) return { erpName: body.name };
      if (path.startsWith('/masters/bank-accounts/')) {
        return { erpLedger: `${body.accountName} - SKT`, erpBankAccount: `${body.accountName} - ${body.bankName}` };
      }
      if (path === '/masters/settings') return { applied: true };
      if (path.startsWith('/hsn-codes?')) {
        return { codes: [{ code: '520812', description: 'Plain weave, of cotton' }], next: null };
      }
      if (path.startsWith('/items/')) return { erpName: body.itemCode };
      if (path.startsWith('/suppliers/') || path.startsWith('/customers/')) {
        const addresses = (body.addresses as { ref: string }[]) ?? [];
        const contacts = (body.contacts as { ref: string }[]) ?? [];
        return {
          erpName: body.name,
          addresses: addresses.map((a, i) => ({ ref: a.ref, erpName: `Addr-${i}` })),
          contacts: contacts.map((c, i) => ({ ref: c.ref, erpName: `Contact-${i}` })),
        };
      }
      if (path.startsWith('/sales-invoices/')) {
        return {
          erpName: `ACC-SINV-${body.code}`,
          subtotal: 20000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          totalAmount: 20000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0) + Number(body.igstAmount ?? 0),
        };
      }
      if (path.startsWith('/credit-notes/')) {
        return {
          erpName: `ACC-CN-${body.code}`,
          subtotal: 2000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          totalAmount: 2000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0) + Number(body.igstAmount ?? 0),
        };
      }
      if (path.startsWith('/customer-payments/')) return { erpName: `ACC-REC-${body.code}` };
      if (path.startsWith('/purchase-invoices/')) {
        return {
          erpName: `ACC-PINV-${body.code}`,
          subtotal: 25000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          tdsAmount: 0,
          totalAmount: 25000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0) + Number(body.igstAmount ?? 0),
        };
      }
      if (path.startsWith('/debit-notes/')) return { erpName: `ACC-DN-${body.code}` };
      if (path.startsWith('/supplier-payments/')) return { erpName: `ACC-PAY-${body.code}` };
      throw new AppError(ErrorCode.NOT_FOUND, `Unhandled mock ${path}`, HttpStatus.NOT_FOUND);
    },
  };

  const http = () => request(app.getHttpServer());
  const post = (url: string, body: object = {}) =>
    http().post(url).set('Authorization', auth).send(body);
  const put = (url: string, body: object) =>
    http().put(url).set('Authorization', auth).send(body);
  const get = (url: string) => http().get(url).set('Authorization', auth);

  async function cleanAll() {
    await db.documentCounter.deleteMany();
    await db.syncJob.deleteMany();
    await db.customerPaymentAllocation.deleteMany();
    await db.customerPayment.deleteMany();
    await db.creditNoteItem.deleteMany();
    await db.creditNote.deleteMany();
    await db.salesInvoiceItem.deleteMany();
    await db.salesInvoice.deleteMany();
    await db.salesReturnItem.deleteMany();
    await db.salesReturn.deleteMany();
    await db.deliveryNoteItem.deleteMany();
    await db.deliveryNote.deleteMany();
    await db.salesOrderItem.deleteMany();
    await db.salesOrder.deleteMany();
    await db.supplierPaymentAllocation.deleteMany();
    await db.supplierPayment.deleteMany();
    await db.debitNoteItem.deleteMany();
    await db.debitNote.deleteMany();
    await db.purchaseInvoiceItem.deleteMany();
    await db.purchaseInvoice.deleteMany();
    await db.stockLedgerEntry.deleteMany();
    await db.purchaseReturnItem.deleteMany();
    await db.purchaseReturn.deleteMany();
    await db.purchaseReceiptItem.deleteMany();
    await db.purchaseReceipt.deleteMany();
    await db.purchaseOrderItem.deleteMany();
    await db.purchaseOrder.deleteMany();
    await db.customerBankAccount.deleteMany();
    await db.customerContact.deleteMany();
    await db.customerAddress.deleteMany();
    await db.customer.deleteMany();
    await db.supplierBankAccount.deleteMany();
    await db.supplierContact.deleteMany();
    await db.supplierAddress.deleteMany();
    await db.supplier.deleteMany();
    await db.itemAttributeLink.deleteMany();
    await db.itemUnit.deleteMany();
    await db.item.deleteMany();
    await db.hsnTaxRate.deleteMany();
    await db.hsnCode.deleteMany();
    await db.hsnCatalogEntry.deleteMany();
    await db.companySettings.deleteMany();
    await db.companyBankAccount.deleteMany();
    await db.paymentTermsTemplate.deleteMany();
    await db.masterListEntry.deleteMany();
    await db.company.deleteMany();
    await db.refreshSession.deleteMany();
    await db.user.deleteMany();
  }

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: DB,
      ACCOUNTING_ENGINE_URL: 'http://wrapper.test/api/v1',
      AUTH_JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-1234',
      SYNC_WORKER_ENABLED: 'false',
    });
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DB! }) });
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AccountingEngineClient)
      .useValue(engine)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    worker = app.get(SyncWorkerService);
  });

  afterAll(async () => {
    await cleanAll();
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    calls.length = 0;
    await cleanAll();
    await createFirstAdmin(db, ADMIN);
    const res = await http()
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password });
    auth = `Bearer ${res.body.data.accessToken}`;

    await post('/api/companies', COMPANY).expect(201);
    await worker.drain();

    const bank = await post('/api/masters/bank-accounts', {
      bankName: 'HDFC Bank',
      accountName: 'HDFC Main',
      accountNumber: '50200011223344',
      ifsc: 'HDFC0001234',
      isDefault: true,
    }).expect(201);
    bankAccountId = bank.body.data.id;

    const sg = await post('/api/masters/lists/SUPPLIER_GROUP', { name: 'Fabric Mills' }).expect(201);
    const cg = await post('/api/masters/lists/CUSTOMER_GROUP', { name: 'Wholesale' }).expect(201);
    const tr = await post('/api/masters/lists/TERRITORY', { name: 'Gujarat' }).expect(201);
    const ig = await post('/api/masters/lists/ITEM_GROUP', { name: 'Fabric' }).expect(201);
    const uom = await post('/api/masters/lists/UOM', { name: 'Metre', wholeNumberOnly: false }).expect(201);
    uomId = uom.body.data.id;
    const wh = await post('/api/masters/lists/WAREHOUSE', { name: 'Main Godown' }).expect(201);
    warehouseId = wh.body.data.id;
    await worker.drain();

    await put('/api/masters/settings', {
      defaultCustomerGroupId: cg.body.data.id,
      defaultTerritoryId: tr.body.data.id,
      bankTransferAccountId: bankAccountId,
    }).expect(200);
    await worker.drain();

    await post('/api/hsn-catalog/import').expect(200);
    const hsn = await post('/api/hsn-codes', {
      code: '520812',
      description: 'Plain weave, of cotton',
      rates: [{ validFrom: '2025-09-22', gstRate: 5, gstTreatment: 'TAXABLE' }],
    }).expect(201);

    const item = await post('/api/items', {
      itemCode: 'FAB-001',
      itemName: 'Cotton Poplin',
      itemType: 'GOODS',
      itemGroupId: ig.body.data.id,
      stockUomId: uomId,
      hsnCodeId: hsn.body.data.id,
      canBuy: true,
      canSell: true,
    }).expect(201);
    itemId = item.body.data.id;

    const sup = await post('/api/suppliers', {
      name: 'Ramesh Textiles',
      supplierType: 'COMPANY',
      supplierGroupId: sg.body.data.id,
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAACR5055K1ZD',
      addresses: [
        { addressType: 'BILLING', line1: '42 Ring Road', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true },
      ],
    }).expect(201);
    supplierId = sup.body.data.id;

    const cust = await post('/api/customers', {
      name: 'Meera Garments',
      customerType: 'COMPANY',
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAACR5055K1ZD',
      creditLimit: 25000,
      addresses: [
        { addressType: 'BILLING', line1: '18 Textile Tower', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true },
      ],
    }).expect(201);
    expect(cust.body.data.id).toBeTruthy();
    await worker.drain();

    // Seed 100 qty stock via Purchase Receipt
    const pr = await post('/api/purchase-receipts', {
      supplierId,
      warehouseId,
      receiptDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
  });

  it('adds demo documents in every state through the real API', async () => {
    await db.customer.updateMany({ data: { creditLimit: 99999999 } });
    const api = {
      get: async (path: string) => (await get(`/api${path}`).expect(200)).body.data,
      post: async (path: string, body: object = {}) => {
        const res = await http().post(`/api${path}`).set('Authorization', auth).send(body);
        if (res.status >= 300) throw new Error(JSON.stringify(res.body?.error ?? res.status).slice(0, 300));
        return res.body.data;
      },
      settle: () => worker.drain(),
    };
    const lines: string[] = [];
    await seedDemo(api, (m: string) => lines.push(m), { bulk: 2 });
    const failed = lines.filter((l) => l.includes('FAILED'));
    expect(failed).toEqual([]);

    const status = async (path: string) =>
      (await get(`/api${path}/page?pageSize=100`).expect(200)).body.data.docs.map((d: { status: string }) => d.status);
    const po = await status('/purchase-orders');
    expect(po).toEqual(expect.arrayContaining(['DRAFT', 'SUBMITTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED']));
    const sorders = await status('/sales-orders');
    expect(sorders).toEqual(expect.arrayContaining(['DRAFT', 'SUBMITTED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED']));

    const bills = (await get('/api/purchase-invoices').expect(200)).body.data as { paidAmount: number; outstandingAmount: number }[];
    expect(bills.some((b) => b.outstandingAmount === 0)).toBe(true); // fully paid
    expect(bills.some((b) => b.paidAmount > 0 && b.outstandingAmount > 0)).toBe(true); // partly paid
    expect(bills.some((b) => b.paidAmount === 0)).toBe(true); // unpaid
    const invs = (await get('/api/sales-invoices').expect(200)).body.data as { paidAmount: number; outstandingAmount: number }[];
    expect(invs.some((b) => b.outstandingAmount === 0)).toBe(true);
    expect(invs.some((b) => b.paidAmount > 0 && b.outstandingAmount > 0)).toBe(true);
    expect(invs.some((b) => b.paidAmount === 0)).toBe(true);
    expect((await get('/api/debit-notes').expect(200)).body.data.length).toBeGreaterThan(0);
    expect((await get('/api/credit-notes').expect(200)).body.data.length).toBeGreaterThan(0);

    // A second run is refused (it would double everything) unless forced.
    await expect(seedDemo(api, () => undefined, { bulk: 0 })).rejects.toThrow(/already here/);
  });
});
