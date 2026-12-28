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

describe.skipIf(!DB)('Sales (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  let supplierId: string;
  let customerId: string;
  let itemId: string;
  let uomId: string;
  let warehouseId: string;
  let bankAccountId: string;
  let rejectPayments = false;

  /** Set to make the next new draft get this number, as accounting does after a draft is discarded. */
  let reusedName: string | undefined;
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
      if (path.includes('/pdf?')) return { contentBase64: Buffer.from('%PDF-1.4 test').toString('base64') };
      if (path.startsWith('/sales-invoices/')) {
        return {
          // the number given on the first save stays with the document
          erpName: (body.erpName as string | undefined) ?? reusedName ?? `ACC-SINV-${body.code}`,
          subtotal: 20000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          totalAmount: 20000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0) + Number(body.igstAmount ?? 0),
        };
      }
      if (path.startsWith('/credit-notes/')) {
        return {
          erpName: (body.erpName as string | undefined) ?? reusedName ?? `ACC-CN-${body.code}`,
          subtotal: 2000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          totalAmount: 2000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0) + Number(body.igstAmount ?? 0),
        };
      }
      if (path.startsWith('/customer-payments/')) {
        if (rejectPayments)
          throw new AppError(ErrorCode.ENGINE_VALIDATION_ERROR, 'refused', HttpStatus.UNPROCESSABLE_ENTITY);
        // a cancel of something accounting never got finds nothing there
        if (body.status === 'CANCELLED' && !body.erpName) return { erpName: '' };
        return { erpName: `ACC-REC-${body.code}` };
      }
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
    rejectPayments = false;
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
    customerId = cust.body.data.id;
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

  it('runs complete Sales Flow: SO -> Delivery Note -> Sales Return -> Stock -> SI (Draft->Submit + Credit Limit) -> Credit Note -> Payment (REQ-SAL-001..007)', async () => {
    // 1. Sales Order
    const so = await post('/api/sales-orders', {
      customerId,
      orderDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 50, rate: 400 }],
    }).expect(201);
    expect(so.body.data.code).toBe('SO-0001');
    const soId = so.body.data.id;
    const soItemId = so.body.data.items[0].id;
    await post(`/api/sales-orders/${soId}/submit`).expect(200);

    // 2. Delivery Note (deducts local stock 100 -> 50)
    const dln = await post('/api/delivery-notes', {
      customerId,
      salesOrderId: soId,
      warehouseId,
      deliveryDate: '2026-12-16',
      items: [{ itemId, soItemId, uomId, qty: 50, rate: 400 }],
    }).expect(201);
    expect(dln.body.data.code).toBe('DLN-0001');
    const dlnId = dln.body.data.id;
    const dlnItemId = dln.body.data.items[0].id;
    await post(`/api/delivery-notes/${dlnId}/submit`).expect(200);

    const soAfter = await get(`/api/sales-orders/${soId}`).expect(200);
    expect(soAfter.body.data.status).toBe('DELIVERED');

    const stock1 = await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    expect(stock1.body.data[0].qty).toBe(50);

    // Insufficient stock rejected (409)
    // The draft itself is refused now (the message names the item and warehouse), not only the Submit.
    const badDln = await post('/api/delivery-notes', {
      customerId,
      warehouseId,
      deliveryDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 60, rate: 400 }],
    }).expect(409);
    expect(badDln.body.error.message).toMatch(/Not enough stock of .* in .*: 50 available, 60 needed/);

    // 4. Sales Invoice (Draft-in-ERPNext + Submit + Credit Limit)
    const si = await post('/api/sales-invoices', { warehouseId,
      customerId,
      salesOrderId: soId,
      deliveryNoteId: dlnId,
      postingDate: '2026-12-16',
      items: [{ itemId, soItemId, dlnItemId, uomId, qty: 50, rate: 400 }],
    }).expect(201);
    // accounting's number is the invoice number
    expect(si.body.data.code).toBe('ACC-SINV-SINV-0001');
    expect(si.body.data.status).toBe('DRAFT');
    expect(si.body.data.erpName).toBe('ACC-SINV-SINV-0001');
    expect(si.body.data.syncStatus).toBe('SUCCESS');
    expect(si.body.data.totalAmount).toBe(21000);
    const siId = si.body.data.id;

    // Goods already invoiced cannot go back by a sales return: the credit note carries them (ticked below).
    const refused = await post('/api/sales-returns', {
      deliveryNoteId: dlnId,
      returnDate: '2026-12-16',
      reason: 'Shade issue',
      items: [{ dlnItemId, qty: 5 }],
    }).expect(400);
    expect(refused.body.error.message).toMatch(/Raise a credit note and tick the goods/);

    const siItemId = si.body.data.items[0].id;

    await post(`/api/sales-invoices/${siId}/submit`).expect(200);
    await worker.drain();

    // Credit limit check (open 21000 + new 10500 > 25000 -> 409)
    await post('/api/sales-invoices', { warehouseId,
      customerId,
      postingDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 25, rate: 400 }],
    }).expect(409);

    // Customer & Item marked isUsed
    const custAfter = await get(`/api/customers/${customerId}`).expect(200);
    expect(custAfter.body.data.isUsed).toBe(true);
    const itemAfter = await get(`/api/items/${itemId}`).expect(200);
    expect(itemAfter.body.data.isUsed).toBe(true);

    // 5. Credit Note (Draft-in-ERPNext -> Submit -> reduces outstanding 21000 -> 18900)
    const cn = await post('/api/credit-notes', {
      salesInvoiceId: siId,
      postingDate: '2026-12-16',
      reason: 'Shade issue',
      items: [{ siItemId, qty: 5, goodsBackQty: 5 }],
    }).expect(201);
    expect(cn.body.data.code).toBe('ACC-CN-CN-0001');
    expect(cn.body.data.erpName).toBe('ACC-CN-CN-0001');
    expect(cn.body.data.totalAmount).toBe(2100);
    // Notes together may not return more than was invoiced (5 already on this note).
    const invoicedQty = Number((await get(`/api/sales-invoices/${siId}`).expect(200)).body.data.items[0].qty);
    await post('/api/credit-notes', {
      salesInvoiceId: siId, postingDate: '2026-12-16', reason: 'Too much',
      items: [{ siItemId, qty: invoicedQty - 4 }],
    }).expect(400);
    await post(`/api/credit-notes/${cn.body.data.id}/submit`).expect(200);
    await worker.drain();
    // The 5 metres came back with the note: stock 50 -> 55.
    const stock2 = await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    expect(stock2.body.data[0].qty).toBe(55);

    const siAfterCn = await get(`/api/sales-invoices/${siId}`).expect(200);
    expect(siAfterCn.body.data.outstandingAmount).toBe(18900);

    // 6. Customer Payment (settles remaining 18900 & syncs)
    const rec = await post('/api/customer-payments', {
      customerId,
      postingDate: '2026-12-16',
      modeOfPayment: 'Bank Transfer',
      bankAccountId,
      amount: 18900,
      referenceNo: 'UTR654321',
      referenceDate: '2026-12-16',
      allocations: [{ salesInvoiceId: siId, allocatedAmount: 18900 }],
    }).expect(201);
    expect(rec.body.data.code).toBe('REC-0001');
    await post(`/api/customer-payments/${rec.body.data.id}/submit`).expect(200);
    await worker.drain();

    const siSettled = await get(`/api/sales-invoices/${siId}`).expect(200);
    expect(siSettled.body.data.paidAmount).toBe(18900);
    expect(siSettled.body.data.outstandingAmount).toBe(0);
  });

  it('delivers against a sales order in parts, bills only what was delivered, and refuses over-delivery', async () => {
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 50, rate: 400 }],
    }).expect(201);
    const soId = so.body.data.id as string;
    const soItemId = so.body.data.items[0].id as string;
    await post(`/api/sales-orders/${soId}/submit`).expect(200);

    const delivery = (qty: number) =>
      post('/api/delivery-notes', {
        customerId, salesOrderId: soId, warehouseId, deliveryDate: '2026-12-17',
        items: [{ itemId, soItemId, uomId, qty, rate: 400 }],
      });
    await delivery(51).expect(400);
    await post('/api/delivery-notes', {
      customerId, salesOrderId: soId, warehouseId, deliveryDate: '2026-12-17',
      items: [{ itemId, uomId, qty: 5, rate: 400 }],
    }).expect(400);

    const first = await delivery(30).expect(201);
    await delivery(30).expect(400); // 30 on a draft + 30 = 60 > 50
    await post(`/api/delivery-notes/${first.body.data.id}/submit`).expect(200);
    expect((await get(`/api/sales-orders/${soId}`)).body.data.status).toBe('PARTIALLY_DELIVERED');
    const closed = await post(`/api/sales-orders/${soId}/close`).expect(200);
    expect(closed.body.data.status).toBe('CLOSED');
    await delivery(20).expect(409);
    const reopened = await post(`/api/sales-orders/${soId}/reopen`).expect(200);
    expect(reopened.body.data.status).toBe('PARTIALLY_DELIVERED');
    const second = await delivery(20).expect(201);
    await post(`/api/delivery-notes/${second.body.data.id}/submit`).expect(200);
    expect((await get(`/api/sales-orders/${soId}`)).body.data.status).toBe('DELIVERED');

    // An invoice may bill at most what was delivered on the line it picks.
    const dlnItemId = first.body.data.items[0].id as string;
    const invoice = (qty: number) =>
      post('/api/sales-invoices', { warehouseId,
        customerId, salesOrderId: soId, deliveryNoteId: first.body.data.id, postingDate: '2026-12-17',
        items: [{ itemId, soItemId, dlnItemId, uomId, qty, rate: 400 }],
      });
    await invoice(31).expect(400);
    await invoice(30).expect(201);
    await invoice(1).expect(400);
  });

  it('lets only one of two deliveries submitted at once take the last stock, unless negative stock is allowed', async () => {
    // 100 in stock from the seed receipt.
    const draft = () =>
      post('/api/delivery-notes', {
        customerId, warehouseId, deliveryDate: '2026-12-17',
        items: [{ itemId, uomId, qty: 70, rate: 400 }],
      }).expect(201);
    const [a, b] = [await draft(), await draft()];
    const results = await Promise.all([
      post(`/api/delivery-notes/${a.body.data.id}/submit`),
      post(`/api/delivery-notes/${b.body.data.id}/submit`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const bal = await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    expect(bal.body.data[0].qty).toBe(30);

    await put('/api/masters/settings', { negativeStockAllowed: true }).expect(200);
    const big = await post('/api/delivery-notes', {
      customerId, warehouseId, deliveryDate: '2026-12-17',
      items: [{ itemId, uomId, qty: 50, rate: 400 }],
    }).expect(201);
    await post(`/api/delivery-notes/${big.body.data.id}/submit`).expect(200);
    const after = await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    expect(after.body.data[0].qty).toBe(-20);
  });

  it('cancels deliveries and returns, keeps the order and stock right, and blocks cancelling what was invoiced', async () => {
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 50, rate: 400 }],
    }).expect(201);
    const soId = so.body.data.id as string;
    const soItemId = so.body.data.items[0].id as string;
    await post(`/api/sales-orders/${soId}/submit`).expect(200);
    const stock = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data[0]?.qty ?? 0;
    const deliver = async (qty: number) => {
      const d = await post('/api/delivery-notes', {
        customerId, salesOrderId: soId, warehouseId, deliveryDate: '2026-12-17',
        items: [{ itemId, soItemId, uomId, qty, rate: 400 }],
      }).expect(201);
      await post(`/api/delivery-notes/${d.body.data.id}/submit`).expect(200);
      return d.body.data as { id: string; items: { id: string }[] };
    };

    const d1 = await deliver(30);
    expect(await stock()).toBe(70);
    await post(`/api/sales-orders/${soId}/cancel`, { reason: 'Not needed' }).expect(409);
    const sret = await post('/api/sales-returns', {
      deliveryNoteId: d1.id, returnDate: '2026-12-17', reason: 'Shade',
      items: [{ dlnItemId: d1.items[0].id, qty: 5 }],
    }).expect(201);
    await post(`/api/sales-returns/${sret.body.data.id}/submit`).expect(200);
    expect(await stock()).toBe(75);
    await post(`/api/delivery-notes/${d1.id}/cancel`, { reason: 'Wrong customer' }).expect(409);
    await post(`/api/sales-returns/${sret.body.data.id}/cancel`, { reason: 'Not returned after all' }).expect(200);
    expect(await stock()).toBe(70);

    await post(`/api/delivery-notes/${d1.id}/cancel`, { reason: 'Wrong customer' }).expect(200);
    expect(await stock()).toBe(100);
    expect((await get(`/api/sales-orders/${soId}`)).body.data.status).toBe('SUBMITTED');

    // Delivered and then invoiced: the delivery can no longer be cancelled.
    const d2 = await deliver(20);
    await post('/api/sales-invoices', { warehouseId,
      customerId, salesOrderId: soId, deliveryNoteId: d2.id, postingDate: '2026-12-17',
      items: [{ itemId, soItemId, dlnItemId: d2.items[0].id, uomId, qty: 20, rate: 400 }],
    }).expect(201);
    await post(`/api/delivery-notes/${d2.id}/cancel`, { reason: 'Too late' }).expect(409);
  });

  it('cancels sales invoices (same day only), credit notes and receipts', async () => {
    // (the mocked accounting side prices every invoice at about 20000: no credit limit in this test)
    await db.customer.update({ where: { id: customerId }, data: { creditLimit: null } });
    const bill = async () => {
      const r = await post('/api/sales-invoices', { warehouseId,
        customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 10, rate: 100 }],
      }).expect(201);
      await post(`/api/sales-invoices/${r.body.data.id}/submit`).expect(200);
      await worker.drain();
      return r.body.data as { id: string; items: { id: string }[]; outstandingAmount: number };
    };
    const inv = (id: string) => get(`/api/sales-invoices/${id}`).expect(200).then((r) => r.body.data);

    const a = await bill();
    await post(`/api/sales-invoices/${a.id}/cancel`, {}).expect(400);
    const done = await post(`/api/sales-invoices/${a.id}/cancel`, { reason: 'Wrong customer' }).expect(200);
    expect(done.body.data.status).toBe('CANCELLED');
    await worker.drain();
    expect((await inv(a.id)).syncStatus).toBe('SUCCESS');

    const b = await bill();
    const cn = await post('/api/credit-notes', {
      salesInvoiceId: b.id, postingDate: '2026-12-16', reason: 'Shade',
      items: [{ siItemId: b.items[0].id, qty: 4 }],
    }).expect(201);
    await post(`/api/credit-notes/${cn.body.data.id}/submit`).expect(200);
    await worker.drain();
    await post(`/api/sales-invoices/${b.id}/cancel`, { reason: 'Mistake' }).expect(409);
    await post(`/api/credit-notes/${cn.body.data.id}/cancel`, { reason: 'Not needed' }).expect(200);
    expect((await inv(b.id)).outstandingAmount).toBe(b.outstandingAmount);
    await post('/api/credit-notes', {
      salesInvoiceId: b.id, postingDate: '2026-12-16', reason: 'Full',
      items: [{ siItemId: b.items[0].id, qty: 10 }],
    }).expect(201);

    const c = await bill();
    const rec = await post('/api/customer-payments', {
      customerId, postingDate: '2026-12-16', modeOfPayment: 'Bank Transfer', bankAccountId,
      amount: c.outstandingAmount, referenceNo: 'UTR7', referenceDate: '2026-12-16',
      allocations: [{ salesInvoiceId: c.id, allocatedAmount: c.outstandingAmount }],
    }).expect(201);
    await post(`/api/customer-payments/${rec.body.data.id}/submit`).expect(200);
    await worker.drain();
    expect((await inv(c.id)).outstandingAmount).toBe(0);
    await post(`/api/sales-invoices/${c.id}/cancel`, { reason: 'Mistake' }).expect(409);
    await post(`/api/customer-payments/${rec.body.data.id}/cancel`, { reason: 'Cheque bounced' }).expect(200);
    expect((await inv(c.id)).outstandingAmount).toBe(c.outstandingAmount);
    expect((await inv(c.id)).paidAmount).toBe(0);
    await db.salesInvoice.update({ where: { id: c.id }, data: { createdAt: new Date(Date.now() - 2 * 86_400_000) } });
    await post(`/api/sales-invoices/${c.id}/cancel`, { reason: 'Too late' }).expect(409);
  });

  it('one delivery can serve two sales orders; both orders move to DELIVERED and cancel back', async () => {
    const mkOrder = async (qty: number) => {
      const so = await post('/api/sales-orders', {
        customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty, rate: 400 }],
      }).expect(201);
      await post(`/api/sales-orders/${so.body.data.id}/submit`).expect(200);
      return { id: so.body.data.id as string, itemLine: so.body.data.items[0].id as string };
    };
    const a = await mkOrder(1);
    const b = await mkOrder(2);
    const dln = await post('/api/delivery-notes', {
      customerId, warehouseId, deliveryDate: '2026-12-18',
      items: [
        { itemId, uomId, qty: 1, rate: 400, soItemId: a.itemLine },
        { itemId, uomId, qty: 2, rate: 400, soItemId: b.itemLine },
      ],
    }).expect(201);
    await post(`/api/delivery-notes/${dln.body.data.id}/submit`).expect(200);
    for (const o of [a, b]) {
      expect((await get(`/api/sales-orders/${o.id}`).expect(200)).body.data.status).toBe('DELIVERED');
    }
    await post(`/api/sales-orders/${a.id}/cancel`, { reason: 'Changed my mind' }).expect(409);
    await post(`/api/delivery-notes/${dln.body.data.id}/cancel`, { reason: 'wrong' }).expect(200);
    for (const o of [a, b]) {
      expect((await get(`/api/sales-orders/${o.id}`).expect(200)).body.data.status).toBe('SUBMITTED');
    }
  });

  it('makes no order or submits a draft for a customer accounting does not have', async () => {
    const body = { customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 100 }] };
    const draft = await post('/api/sales-orders', body).expect(201);
    const cust = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
    await db.customer.update({ where: { id: customerId }, data: { erpName: null } });
    const created = await post('/api/sales-orders', body);
    const submitted = await post(`/api/sales-orders/${draft.body.data.id}/submit`);
    await db.customer.update({ where: { id: customerId }, data: { erpName: cust.erpName } });
    expect([created.status, submitted.status]).toEqual([409, 409]);
    expect(submitted.body.error.message).toMatch(/not in accounting yet/);
  });

  it('takes no order line for an item accounting does not have', async () => {
    const item = await db.item.findUniqueOrThrow({ where: { id: itemId } });
    await db.item.update({ where: { id: itemId }, data: { erpName: null } });
    const refused = await post('/api/sales-orders', {
      customerId,
      orderDate: '2026-12-18',
      items: [{ itemId, uomId, qty: 1, rate: 100 }],
    });
    await db.item.update({ where: { id: itemId }, data: { erpName: item.erpName } });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/not in accounting yet/);
  });

  it('keeps no draft invoice without accounting numbers, and will not submit an unconfirmed draft', async () => {
    const body = {
      warehouseId,
      customerId,
      postingDate: '2026-12-18',
      items: [{ itemId, uomId, qty: 1, rate: 100 }],
    };
    const countBefore = await db.salesInvoice.count();

    // Customer not set up in accounting yet: refused, nothing left behind, plain message.
    const cust = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
    await db.customer.update({ where: { id: customerId }, data: { erpName: null } });
    const refused = await post('/api/sales-invoices', body);
    await db.customer.update({ where: { id: customerId }, data: { erpName: cust.erpName } });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/not in accounting yet/);
    expect(await db.salesInvoice.count()).toBe(countBefore);

    // A draft accounting has not confirmed cannot be submitted.
    const ok = await post('/api/sales-invoices', body).expect(201);
    expect(ok.body.data.syncStatus).toBe('SUCCESS');
    await db.salesInvoice.update({
      where: { id: ok.body.data.id },
      data: { syncStatus: 'RETRY_REQUIRED' },
    });
    const blocked = await post(`/api/sales-invoices/${ok.body.data.id}/submit`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/not confirmed/);
    await db.salesInvoice.update({
      where: { id: ok.body.data.id },
      data: { syncStatus: 'SUCCESS' },
    });
    await post(`/api/sales-invoices/${ok.body.data.id}/submit`).expect(200);
  });

  it('deletes a draft invoice: accounting draft removed, row kept as DELETED, hidden, quantity given back', async () => {
    const body = {
      warehouseId,
      customerId,
      postingDate: '2026-12-18',
      items: [{ itemId, uomId, qty: 1, rate: 100 }],
    };
    const draft = await post('/api/sales-invoices', body).expect(201);
    const id = draft.body.data.id as string;
    const del = () => http().delete(`/api/sales-invoices/${id}`).set('Authorization', auth);

    const before = calls.length;
    const res = await del().expect(200);
    expect(res.body.data.status).toBe('DELETED');
    expect(calls.slice(before).some((c) => c.method === 'POST' && c.path === `/sales-invoices/${id}/discard`)).toBe(true);
    const row = await db.salesInvoice.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('DELETED');
    expect(row.deletedAt).not.toBeNull();
    expect(row.deletedById).not.toBeNull();
    const list = await get('/api/sales-invoices').expect(200);
    expect(list.body.data.some((r: { id: string }) => r.id === id)).toBe(false);
    await del().expect(409);

    // A submitted invoice cannot be deleted.
    const live = await post('/api/sales-invoices', body).expect(201);
    await post(`/api/sales-invoices/${live.body.data.id}/submit`).expect(200);
    const refused = await http().delete(`/api/sales-invoices/${live.body.data.id}`).set('Authorization', auth);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/Only a draft/);
  });

  it('deletes draft orders and deliveries (our system only): kept as DELETED, hidden, numbers not reused', async () => {
    const del = (url: string) => http().delete(url).set('Authorization', auth);
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 2, rate: 100 }],
    }).expect(201);
    const dln = await post('/api/delivery-notes', {
      customerId, warehouseId, deliveryDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(201);

    expect((await del(`/api/delivery-notes/${dln.body.data.id}`).expect(200)).body.data.status).toBe('DELETED');
    expect((await del(`/api/sales-orders/${so.body.data.id}`).expect(200)).body.data.status).toBe('DELETED');
    for (const [url, id] of [['/api/delivery-notes', dln.body.data.id], ['/api/sales-orders', so.body.data.id]]) {
      const list = await get(url).expect(200);
      expect(list.body.data.some((r: { id: string }) => r.id === id)).toBe(false);
      await del(`${url}/${id}`).expect(409);
    }
    const row = await db.salesOrder.findUniqueOrThrow({ where: { id: so.body.data.id } });
    expect(row.deletedAt).not.toBeNull();

    // A submitted order is cancelled, not deleted.
    const live = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(201);
    await post(`/api/sales-orders/${live.body.data.id}/submit`).expect(200);
    await del(`/api/sales-orders/${live.body.data.id}`).expect(409);
  });

  it('refuses a draft delivery that asks for more than the warehouse holds, adding same-item lines together', async () => {
    await put('/api/masters/settings', { negativeStockAllowed: false }).expect(200);
    const bal = await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    const have = bal.body.data[0].qty as number;
    const half = Math.floor(have / 2) + 1; // two lines of this size together exceed the stock
    const res = await post('/api/delivery-notes', {
      customerId, warehouseId, deliveryDate: '2026-12-18',
      items: [{ itemId, uomId, qty: half, rate: 100 }, { itemId, uomId, qty: half, rate: 100 }],
    });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/Not enough stock of/);
    // Exactly what is there is fine.
    await post('/api/delivery-notes', {
      customerId, warehouseId, deliveryDate: '2026-12-18',
      items: [{ itemId, uomId, qty: have, rate: 100 }],
    }).expect(201);
  });

  it('lists documents a page at a time, with search and a status filter', async () => {
    const codes: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await post('/api/sales-orders', {
        customerId, orderDate: '2026-12-19', items: [{ itemId, uomId, qty: 1, rate: 100 }],
      }).expect(201);
      codes.push(r.body.data.code);
    }
    const first = await get('/api/sales-orders/page?page=1&pageSize=2').expect(200);
    expect(first.body.data.docs).toHaveLength(2);
    expect(first.body.data.pageSize).toBe(2);
    expect(first.body.data.total).toBeGreaterThanOrEqual(3);
    const last = await get(`/api/sales-orders/page?page=${Math.ceil(first.body.data.total / 2)}&pageSize=2`).expect(200);
    expect(last.body.data.docs.length).toBeGreaterThan(0);
    // Search by number, case-insensitive; deleted drafts never appear.
    const found = await get(`/api/sales-orders/page?search=${codes[1]!.toLowerCase()}`).expect(200);
    expect(found.body.data.docs.map((d: { code: string }) => d.code)).toEqual([codes[1]]);
    const drafts = await get('/api/sales-orders/page?status=DRAFT&pageSize=100').expect(200);
    expect(drafts.body.data.docs.every((d: { status: string }) => d.status === 'DRAFT')).toBe(true);
    await get('/api/sales-orders/page?pageSize=500').expect(400);
    await get('/api/sales-orders/page?status=DELETED').expect(400);
  });

  it('goods are not counted twice: a delivery after an invoice made straight from the order is refused, and so is that invoice after a delivery', async () => {
    const order = async (qty: number) => {
      const so = await post('/api/sales-orders', {
        customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty, rate: 100 }],
      }).expect(201);
      await post(`/api/sales-orders/${so.body.data.id}/submit`).expect(200);
      const full = await get(`/api/sales-orders/${so.body.data.id}`).expect(200);
      return { id: so.body.data.id as string, lineId: full.body.data.items[0].id as string };
    };
    const delivery = (o: { id: string; lineId: string }, qty: number) =>
      post('/api/delivery-notes', {
        customerId, salesOrderId: o.id, warehouseId, deliveryDate: '2026-12-18',
        items: [{ itemId, soItemId: o.lineId, uomId, qty, rate: 100 }],
      });
    const invoice = (o: { id: string; lineId: string }, qty: number) =>
      post('/api/sales-invoices', {
        customerId, postingDate: '2026-12-18', warehouseId, salesOrderId: o.id,
        items: [{ itemId, uomId, qty, rate: 100, soItemId: o.lineId }],
      });

    const a = await order(10);
    await invoice(a, 10).expect(201);
    const res = await delivery(a, 10).expect(400);
    expect(res.body.error.message).toMatch(/through an invoice made straight from the order/);

    const b = await order(10);
    await invoice(b, 4).expect(201);
    await delivery(b, 7).expect(400);
    await delivery(b, 6).expect(201);

    const c = await order(10);
    const dn = await delivery(c, 10).expect(201);
    await post(`/api/delivery-notes/${dn.body.data.id}/submit`).expect(200);
    const res2 = await invoice(c, 10).expect(400);
    expect(res2.body.error.message).toMatch(/already delivered on a delivery note/);
  });

  it('a draft sales order, delivery note and return can be edited (same number); a submitted one cannot', async () => {
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 5, rate: 400 }],
    }).expect(201);
    const edited = await put(`/api/sales-orders/${so.body.data.id}`, {
      customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 6, rate: 500 }],
    }).expect(200);
    expect(edited.body.data.code).toBe(so.body.data.code);
    expect(edited.body.data.totalAmount).toBe(3000);
    await post(`/api/sales-orders/${so.body.data.id}/submit`).expect(200);
    await put(`/api/sales-orders/${so.body.data.id}`, {
      customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 1 }],
    }).expect(409);

    const soItemId = (await get(`/api/sales-orders/${so.body.data.id}`).expect(200)).body.data.items[0].id;
    const dln = await post('/api/delivery-notes', {
      customerId, salesOrderId: so.body.data.id, warehouseId, deliveryDate: '2026-12-18',
      items: [{ itemId, soItemId, uomId, qty: 6, rate: 500 }],
    }).expect(201);
    const body = (qty: number) => ({
      customerId, salesOrderId: so.body.data.id, warehouseId, deliveryDate: '2026-12-18',
      items: [{ itemId, soItemId, uomId, qty, rate: 500 }],
    });
    await put(`/api/delivery-notes/${dln.body.data.id}`, body(4)).expect(200);
    await put(`/api/delivery-notes/${dln.body.data.id}`, body(5000)).expect(400); // more than the order allows: refused, the draft stays as it was
    expect(Number((await get(`/api/delivery-notes/${dln.body.data.id}`).expect(200)).body.data.items[0].qty)).toBe(4);
    await post(`/api/delivery-notes/${dln.body.data.id}/submit`).expect(200);
    await put(`/api/delivery-notes/${dln.body.data.id}`, body(4)).expect(409);

    const dlnItemId = (await get(`/api/delivery-notes/${dln.body.data.id}`).expect(200)).body.data.items[0].id;
    const ret = await post('/api/sales-returns', {
      deliveryNoteId: dln.body.data.id, returnDate: '2026-12-18', items: [{ dlnItemId, qty: 1 }],
    }).expect(201);
    const ret2 = await put(`/api/sales-returns/${ret.body.data.id}`, {
      deliveryNoteId: dln.body.data.id, returnDate: '2026-12-18', reason: 'Shade', items: [{ dlnItemId, qty: 3 }],
    }).expect(200);
    expect(ret2.body.data.code).toBe(ret.body.data.code);
    expect(Number(ret2.body.data.items[0].qty)).toBe(3);
  });

  it('an invoice with no delivery takes the goods out of stock itself: needs a warehouse, refuses without stock, cancel puts them back', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const before = await stockNow();
    const direct = (qty: number, extra: Record<string, unknown> = {}) =>
      post('/api/sales-invoices', {
        customerId, postingDate: '2026-12-18', items: [{ itemId, uomId, qty, rate: 400 }], ...extra,
      });
    const noWh = await direct(2).expect(400);
    expect(noWh.body.error.message).toMatch(/Pick the warehouse/);
    const tooMany = await direct(before + 1000, { warehouseId });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.message).toMatch(/Not enough stock/);

    const inv = await direct(2, { warehouseId }).expect(201);
    expect(await stockNow()).toBe(before); // a draft moves nothing
    await post(`/api/sales-invoices/${inv.body.data.id}/submit`).expect(200);
    expect(await stockNow()).toBe(before - 2);
    await post(`/api/sales-invoices/${inv.body.data.id}/cancel`, { reason: 'Wrong invoice' }).expect(200);
    expect(await stockNow()).toBe(before);
  });

  it('an older invoice with no stock entry is listed and can have its goods taken out of stock once', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const inv = await post('/api/sales-invoices', {
      warehouseId, customerId, postingDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 400 }],
    }).expect(201);
    await post(`/api/sales-invoices/${inv.body.data.id}/submit`).expect(200);
    await db.stockLedgerEntry.deleteMany({ where: { voucherId: inv.body.data.id } });
    await db.salesInvoice.update({ where: { id: inv.body.data.id }, data: { warehouseId: null } });
    const before = await stockNow();
    const list = (await get('/api/sales-invoices/without-stock').expect(200)).body.data;
    expect(list.map((x: { id: string }) => x.id)).toContain(inv.body.data.id);
    await post(`/api/sales-invoices/${inv.body.data.id}/take-stock`, { warehouseId }).expect(200);
    expect(await stockNow()).toBe(before - 1);
    await post(`/api/sales-invoices/${inv.body.data.id}/take-stock`, { warehouseId }).expect(409);
  });

  it('a credit note can say the goods came back: stock goes up once, a sales return cannot take the same goods, cancelling takes it out again', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    const soItemId = so.body.data.items[0].id as string;
    await post(`/api/sales-orders/${so.body.data.id}/submit`).expect(200);
    const dln = await post('/api/delivery-notes', {
      customerId, salesOrderId: so.body.data.id, warehouseId, deliveryDate: '2026-12-18',
      items: [{ itemId, soItemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    const dlnItemId = dln.body.data.items[0].id as string;
    await post(`/api/delivery-notes/${dln.body.data.id}/submit`).expect(200);
    const afterDelivery = await stockNow();

    const inv = await post('/api/sales-invoices', { warehouseId,
      customerId, deliveryNoteId: dln.body.data.id, postingDate: '2026-12-18',
      items: [{ itemId, dlnItemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    await post(`/api/sales-invoices/${inv.body.data.id}/submit`).expect(200);
    await worker.drain();
    const siItemId = inv.body.data.items[0].id as string;
    const note = (qty: number, goodsBackQty?: number) =>
      post('/api/credit-notes', {
        salesInvoiceId: inv.body.data.id, postingDate: '2026-12-18', reason: 'Goods back',
        items: [{ siItemId, qty, ...(goodsBackQty === undefined ? {} : { goodsBackQty }) }],
      });

    await note(2, 3).expect(400); // more goods back than the note quantity
    const plain = await note(1).expect(201); // money only: no stock
    await post(`/api/credit-notes/${plain.body.data.id}/submit`).expect(200);
    expect(await stockNow()).toBe(afterDelivery);

    const back = await note(4, 4).expect(201);
    expect(await stockNow()).toBe(afterDelivery); // nothing moves while it is a draft
    await post('/api/sales-returns', {
      deliveryNoteId: dln.body.data.id, returnDate: '2026-12-18', items: [{ dlnItemId, qty: 7 }],
    }).expect(400); // 10 delivered, 4 already covered by the draft note: only 6 left
    await post(`/api/credit-notes/${back.body.data.id}/submit`).expect(200);
    expect(await stockNow()).toBe(afterDelivery + 4);
    const line = (await get(`/api/delivery-notes/${dln.body.data.id}`).expect(200)).body.data.items[0];
    expect(Number(line.returnedQty)).toBe(4);

    await post(`/api/credit-notes/${back.body.data.id}/cancel`, { reason: 'Customer kept them' }).expect(200);
    expect(await stockNow()).toBe(afterDelivery);
    const line2 = (await get(`/api/delivery-notes/${dln.body.data.id}`).expect(200)).body.data.items[0];
    expect(Number(line2.returnedQty)).toBe(0);
  });

  it('goods can come back on a direct invoice (no delivery): they return to its own warehouse, cancelling the note takes them out again; an invoice that never took its goods cannot', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const inv = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-18', items: [{ itemId, uomId, qty: 4, rate: 400 }],
    }).expect(201);
    await post(`/api/sales-invoices/${inv.body.data.id}/submit`).expect(200);
    await worker.drain();
    const afterInvoice = await stockNow();
    const siItemId = inv.body.data.items[0].id;
    const note = (qty: number, back: number) =>
      post('/api/credit-notes', {
        salesInvoiceId: inv.body.data.id, postingDate: '2026-12-18',
        items: [{ siItemId, qty, goodsBackQty: back }],
      });
    const cn = await note(3, 3).expect(201);
    expect(await stockNow()).toBe(afterInvoice);
    await post(`/api/credit-notes/${cn.body.data.id}/submit`).expect(200);
    expect(await stockNow()).toBe(afterInvoice + 3);
    await post(`/api/credit-notes/${cn.body.data.id}/cancel`, { reason: 'Customer kept them' }).expect(200);
    expect(await stockNow()).toBe(afterInvoice);

    await db.stockLedgerEntry.deleteMany({ where: { voucherId: inv.body.data.id } });
    const res = await note(1, 1).expect(400);
    expect(res.body.error.message).toMatch(/never took its goods out of stock/);
  });

  it('counts an invoice on the delivery and on its sales order together, so the same goods cannot be invoiced twice', async () => {
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    const soId = so.body.data.id as string;
    const soItemId = so.body.data.items[0].id as string;
    await post(`/api/sales-orders/${soId}/submit`).expect(200);
    const dln = await post('/api/delivery-notes', {
      customerId, salesOrderId: soId, warehouseId, deliveryDate: '2026-12-16',
      items: [{ itemId, soItemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    const dlnItemId = dln.body.data.items[0].id as string;
    await post(`/api/delivery-notes/${dln.body.data.id}/submit`).expect(200);
    const invoice = (items: object[]) =>
      post('/api/sales-invoices', { warehouseId, customerId, postingDate: '2026-12-16', items });
    const remove = (id: string) =>
      http().delete(`/api/sales-invoices/${id}`).set('Authorization', auth);

    const viaDelivery = await invoice([{ itemId, dlnItemId, uomId, qty: 6, rate: 400 }]).expect(201);
    await invoice([{ itemId, soItemId, uomId, qty: 5, rate: 400 }]).expect(400);
    // the goods were already delivered: billing them straight from the order would count them twice
    await invoice([{ itemId, soItemId, uomId, qty: 4, rate: 400 }]).expect(400);
    const viaOrder = await invoice([{ itemId, dlnItemId, uomId, qty: 4, rate: 400 }]).expect(201);
    await invoice([{ itemId, dlnItemId, uomId, qty: 1, rate: 400 }]).expect(400);
    // an order with an invoice (even a draft) cannot be cancelled
    await post(`/api/sales-orders/${soId}/cancel`, { reason: 'Changed my mind' }).expect(409);

    await remove(viaDelivery.body.data.id).expect(200);
    await invoice([{ itemId, dlnItemId, uomId, qty: 6, rate: 400 }]).expect(201);
    await remove(viaOrder.body.data.id).expect(200);
  });

  it('does not invoice goods the customer already sent back (net of returns)', async () => {
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    const soId = so.body.data.id as string;
    const soItemId = so.body.data.items[0].id as string;
    await post(`/api/sales-orders/${soId}/submit`).expect(200);
    const dln = await post('/api/delivery-notes', {
      customerId, salesOrderId: soId, warehouseId, deliveryDate: '2026-12-16',
      items: [{ itemId, soItemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    const dlnItemId = dln.body.data.items[0].id as string;
    await post(`/api/delivery-notes/${dln.body.data.id}/submit`).expect(200);
    const sret = await post('/api/sales-returns', {
      deliveryNoteId: dln.body.data.id, returnDate: '2026-12-16', items: [{ dlnItemId, qty: 4 }],
    }).expect(201);
    await post(`/api/sales-returns/${sret.body.data.id}/submit`).expect(200);
    const invoice = (qty: number) =>
      post('/api/sales-invoices', { warehouseId,
        customerId, postingDate: '2026-12-16', items: [{ itemId, dlnItemId, uomId, qty, rate: 400 }],
      });
    // 10 delivered, 4 returned before invoicing: only 6 can be invoiced.
    await invoice(7).expect(400);
    await invoice(6).expect(201);
  });

  it('a credit note larger than what is still owed is kept as credit with the customer', async () => {
    const si = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 5, rate: 400 }],
    }).expect(201);
    const siId = si.body.data.id as string;
    const siItemId = si.body.data.items[0].id as string;
    await post(`/api/sales-invoices/${siId}/submit`).expect(200);
    await worker.drain();
    const total = Number((await get(`/api/sales-invoices/${siId}`).expect(200)).body.data.totalAmount);
    const rec = await post('/api/customer-payments', {
      customerId, postingDate: '2026-12-16', modeOfPayment: 'Cash', amount: total,
      allocations: [{ salesInvoiceId: siId, allocatedAmount: total }],
    }).expect(201);
    await post(`/api/customer-payments/${rec.body.data.id}/submit`).expect(200);
    await worker.drain();
    const cn = await post('/api/credit-notes', {
      salesInvoiceId: siId, postingDate: '2026-12-16', reason: 'Shade issue',
      items: [{ siItemId, qty: 2 }],
    }).expect(201);
    // 2 of 5 = 40% of the invoice, all of it more than the 0 still owed
    expect(cn.body.data.excessOverOwed).toBe(cn.body.data.totalAmount);
    await post(`/api/credit-notes/${cn.body.data.id}/submit`).expect(200);
    // not yet accepted by accounting: no credit to use
    expect(Number((await get(`/api/sales-invoices/${siId}`).expect(200)).body.data.creditAmount)).toBe(0);
    await worker.drain();
    const rep = (await get('/api/reports/party-outstanding').expect(200)).body.data;
    const mine = rep.customerCredits.find((c: { party: { id: string } }) => c.party.id === customerId);
    expect(mine.creditAmount).toBe(cn.body.data.totalAmount);
    expect(rep.totalCustomerCredit).toBeGreaterThanOrEqual(cn.body.data.totalAmount);
    // the credit can settle the next invoice without any money changing hands
    const next = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 5, rate: 400 }],
    }).expect(201);
    const nextId = next.body.data.id as string;
    await post(`/api/sales-invoices/${nextId}/submit`).expect(200);
    await worker.drain();
    const credit = Number(cn.body.data.totalAmount);
    const creditLeft = async () => Number((await get(`/api/sales-invoices/${siId}`).expect(200)).body.data.creditAmount);
    expect(await creditLeft()).toBe(Number(cn.body.data.totalAmount));
    const outstanding = async (id: string) =>
      Number((await get(`/api/sales-invoices/${id}`).expect(200)).body.data.outstandingAmount);
    const use = (amount: number) =>
      post('/api/customer-payments', {
        customerId, postingDate: '2026-12-16', modeOfPayment: 'Bank Transfer', amount: 0,
        allocations: [
          { salesInvoiceId: nextId, allocatedAmount: amount },
          { salesInvoiceId: siId, allocatedAmount: -amount },
        ],
      });
    await use(credit + 1).expect(400);
    const used = await use(credit).expect(201);
    await post(`/api/customer-payments/${used.body.data.id}/submit`).expect(200);
    await worker.drain();
    expect(await outstanding(siId)).toBe(0);
    expect(await outstanding(nextId)).toBe(total - credit);
    // the note cannot go while its credit is in use
    await post(`/api/credit-notes/${cn.body.data.id}/cancel`, { reason: 'Test' }).expect(409);
    await post(`/api/customer-payments/${used.body.data.id}/cancel`, { reason: 'Test' }).expect(200);
    await worker.drain();
    expect(await creditLeft()).toBe(credit);
    expect(await outstanding(siId)).toBe(0);
    expect(await outstanding(nextId)).toBe(total);
    // cancelling the note takes the credit away again
    await post(`/api/credit-notes/${cn.body.data.id}/cancel`, { reason: 'Raised by mistake' }).expect(200);
    const after = (await get('/api/reports/party-outstanding').expect(200)).body.data;
    expect(after.customerCredits.find((c: { party: { id: string } }) => c.party.id === customerId)).toBeUndefined();
  });

  it('keeps money beyond the bills as an advance and sets it against a later invoice', async () => {
    const rec = (body: object) =>
      post('/api/customer-payments', {
        customerId, postingDate: '2026-12-16', modeOfPayment: 'Cash', allocations: [], ...body,
      });
    const submit = async (id: string) => {
      await post(`/api/customer-payments/${id}/submit`).expect(200);
      await worker.drain();
    };
    const cancel = (id: string) =>
      post(`/api/customer-payments/${id}/cancel`, { reason: 'Test' });
    await rec({ amount: 0 }).expect(400); // nothing to record
    const adv = await rec({ amount: 500 }).expect(201);
    const advId = adv.body.data.id as string;
    expect(adv.body.data.advanceAmount).toBe(500);
    await submit(advId);

    const si = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 2, rate: 400 }],
    }).expect(201);
    const siId = si.body.data.id as string;
    await post(`/api/sales-invoices/${siId}/submit`).expect(200);
    await worker.drain();
    const invoice = async () => (await get(`/api/sales-invoices/${siId}`).expect(200)).body.data;
    const due = Number((await invoice()).outstandingAmount);

    const use = (amount: number) =>
      rec({ amount: 0, advanceUses: [{ advanceId: advId, salesInvoiceId: siId, amount }] });
    await use(501).expect(400); // more than is left
    const used = await use(300).expect(201);
    await submit(used.body.data.id);
    expect(Number((await invoice()).outstandingAmount)).toBe(due - 300);
    await use(100).expect(409); // already set against this invoice
    await cancel(advId).expect(409); // in use
    await cancel(used.body.data.id).expect(200);
    await worker.drain();
    expect(Number((await invoice()).outstandingAmount)).toBe(due);

    // the advance covers the bill and the customer kept TDS: nothing is received now
    const withTds = await rec({
      amount: 0,
      allocations: [{ salesInvoiceId: siId, allocatedAmount: 0, tdsAmount: 10 }],
      advanceUses: [{ advanceId: advId, salesInvoiceId: siId, amount: 300 }],
    }).expect(201);
    await submit(withTds.body.data.id);
    expect(Number((await invoice()).outstandingAmount)).toBe(due - 310);
    await cancel(withTds.body.data.id).expect(200);
    await worker.drain();
    expect(Number((await invoice()).outstandingAmount)).toBe(due);
    await cancel(advId).expect(200);
    await worker.drain();

    // from the old software: only an amount
    const old = await rec({ amount: 900, isOpening: true, modeOfPayment: 'Bank Transfer' }).expect(201);
    await submit(old.body.data.id);
    expect((await get(`/api/customer-payments/${old.body.data.id}`).expect(200)).body.data.syncStatus).toBe('SUCCESS');
    await cancel(old.body.data.id).expect(200);
    await worker.drain();

    // a service advance carries its GST, and can then be nothing but an advance
    await rec({
      amount: 1180, advanceGstRate: 18,
      advanceUses: [{ advanceId: advId, salesInvoiceId: siId, amount: 1 }],
    }).expect(400);
    const service = await rec({ amount: 1180, advanceGstRate: 18 }).expect(201);
    const before = calls.length;
    await submit(service.body.data.id);
    const sent = calls.slice(before).find((c) => c.path.startsWith('/customer-payments/'));
    expect((sent?.body as { advanceGst?: { rate: number } }).advanceGst?.rate).toBe(18);
    await cancel(service.body.data.id).expect(200);
    await worker.drain();
  });

  it('counts other draft invoices against the credit limit, and checks again on submit', async () => {
    // The mocked accounting side prices each invoice at about 20050, so use limits around that.
    const draft = () =>
      post('/api/sales-invoices', { warehouseId,
        customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 25, rate: 400 }],
      });
    const setLimit = (creditLimit: number) =>
      db.customer.update({ where: { id: customerId }, data: { creditLimit } });
    try {
      await setLimit(50000);
      const a = await draft().expect(201);
      await draft().expect(201);
      // two drafts of 20050 are 40100; a third (about 10500 here) would pass 50000
      const third = await draft().expect(409);
      expect(third.body.error.message).toMatch(
        /Credit limit of 50000 would be exceeded.*in other draft invoices/,
      );

      // the limit is cut after the drafts were saved: submitting is refused, not only saving
      await setLimit(30000);
      await post(`/api/sales-invoices/${a.body.data.id}/submit`).expect(409);
      await setLimit(50000);
      await post(`/api/sales-invoices/${a.body.data.id}/submit`).expect(200);
    } finally {
      await setLimit(25000);
    }
  });

  it('a receipt waits for its invoice to finish sending instead of failing, then goes through', async () => {
    const si = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 5, rate: 400 }],
    }).expect(201);
    const siId = si.body.data.id as string;
    await post(`/api/sales-invoices/${siId}/submit`).expect(200);
    await worker.drain();
    const total = Number((await get(`/api/sales-invoices/${siId}`).expect(200)).body.data.totalAmount);
    // the invoice is still being sent to accounting
    await db.salesInvoice.update({ where: { id: siId }, data: { syncStatus: 'PENDING' } });
    const rec = await post('/api/customer-payments', {
      customerId, postingDate: '2026-12-16', modeOfPayment: 'Cash', amount: total,
      allocations: [{ salesInvoiceId: siId, allocatedAmount: total }],
    }).expect(201);
    const recId = rec.body.data.id as string;
    await post(`/api/customer-payments/${recId}/submit`).expect(200);
    await worker.drain();
    const waiting = (await get(`/api/customer-payments/${recId}`).expect(200)).body.data;
    expect(waiting.syncStatus).not.toBe('SUCCESS');
    expect(waiting.syncError).toMatch(/Waiting for invoice ACC-SINV-SINV-\d+ to finish sending/);

    await db.salesInvoice.update({ where: { id: siId }, data: { syncStatus: 'SUCCESS' } });
    await post(`/api/customer-payments/${recId}/retry-sync`).expect(200);
    await worker.drain();
    expect((await get(`/api/customer-payments/${recId}`).expect(200)).body.data.syncStatus).toBe('SUCCESS');
  });

  it('refuses a delivery, return, credit note or receipt dated before the document it follows', async () => {
    const so = await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 5, rate: 400 }],
    }).expect(201);
    const soItemId = so.body.data.items[0].id as string;
    await post(`/api/sales-orders/${so.body.data.id}/submit`).expect(200);
    const early = await post('/api/delivery-notes', {
      customerId, salesOrderId: so.body.data.id, warehouseId, deliveryDate: '2026-12-10',
      items: [{ itemId, soItemId, uomId, qty: 5, rate: 400 }],
    }).expect(400);
    expect(early.body.error.message).toMatch(/Delivery date 2026-12-10 is before the date of sales order/);
    const dln = await post('/api/delivery-notes', {
      customerId, salesOrderId: so.body.data.id, warehouseId, deliveryDate: '2026-12-18',
      items: [{ itemId, soItemId, uomId, qty: 5, rate: 400 }],
    }).expect(201);
    const dlnItemId = dln.body.data.items[0].id as string;
    await post(`/api/delivery-notes/${dln.body.data.id}/submit`).expect(200);
    await post('/api/sales-returns', {
      deliveryNoteId: dln.body.data.id, returnDate: '2026-12-17', items: [{ dlnItemId, qty: 1 }],
    }).expect(400);

    const si = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-18', items: [{ itemId, dlnItemId, uomId, qty: 5, rate: 400 }],
    }).expect(201);
    await post(`/api/sales-invoices/${si.body.data.id}/submit`).expect(200);
    await worker.drain();
    await post('/api/credit-notes', {
      salesInvoiceId: si.body.data.id, postingDate: '2026-12-17', reason: 'x',
      items: [{ siItemId: si.body.data.items[0].id, qty: 1 }],
    }).expect(400);
    const rec = await post('/api/customer-payments', {
      customerId, postingDate: '2026-12-17', modeOfPayment: 'Cash', amount: 100,
      allocations: [{ salesInvoiceId: si.body.data.id, allocatedAmount: 100 }],
    }).expect(400);
    expect(rec.body.error.message).toMatch(/Receipt date 2026-12-17 is before the date of ACC-SINV-SINV-/);
  });

  it('pick-lists can ask for one customer only', async () => {
    await post('/api/sales-orders', {
      customerId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 1, rate: 400 }],
    }).expect(201);
    const mine = await get(`/api/sales-orders?partyId=${customerId}`).expect(200);
    expect(mine.body.data).toHaveLength(1);
    const other = await get('/api/sales-orders?partyId=3f2b6c1e-9d44-4c0e-8a55-0e2b1f6f7a10').expect(200);
    expect(other.body.data).toHaveLength(0);
    await get('/api/sales-orders?partyId=not-a-uuid').expect(400);
  });

  it('refuses a bank, cheque or UPI receipt without a reference number and date; cash needs none', async () => {
    const base = {
      customerId, postingDate: '2026-12-16', amount: 100,
      allocations: [{ salesInvoiceId: '3f2b6c1e-9d44-4c0e-8a55-0e2b1f6f7a10', allocatedAmount: 100 }],
    };
    const res = await post('/api/customer-payments', {
      ...base, modeOfPayment: 'Bank Transfer', bankAccountId,
    }).expect(400);
    expect(JSON.stringify(res.body.error)).toMatch(/needs a reference number/);
    await post('/api/customer-payments', {
      ...base, modeOfPayment: 'UPI', bankAccountId, referenceNo: '  ', referenceDate: '2026-12-16',
    }).expect(400);
  });

  it('lets a receipt that accounting refused be corrected (mode, bank, reference) and sent again', async () => {
    const si = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 10, rate: 400 }],
    }).expect(201);
    await post(`/api/sales-invoices/${si.body.data.id}/submit`).expect(200);
    await worker.drain();
    const rec = await post('/api/customer-payments', {
      customerId, postingDate: '2026-12-16', modeOfPayment: 'Bank Transfer', bankAccountId, amount: 1000,
      referenceNo: 'WRONG-1', referenceDate: '2026-12-16',
      allocations: [{ salesInvoiceId: si.body.data.id, allocatedAmount: 1000 }],
    }).expect(201);
    const id = rec.body.data.id;

    // Nothing to correct while it has not failed.
    await put(`/api/customer-payments/${id}/details`, { modeOfPayment: 'Cash' }).expect(409);

    rejectPayments = true;
    await post(`/api/customer-payments/${id}/submit`).expect(200);
    await worker.drain();
    expect((await get(`/api/customer-payments/${id}`).expect(200)).body.data.syncStatus).toBe('FAILED');

    // The correction needs the same things a new receipt needs.
    await put(`/api/customer-payments/${id}/details`, { modeOfPayment: 'UPI', bankAccountId }).expect(400);

    rejectPayments = false;
    await put(`/api/customer-payments/${id}/details`, {
      modeOfPayment: 'UPI', bankAccountId, referenceNo: 'UPI-778899', referenceDate: '2026-12-17',
    }).expect(200);
    await worker.drain();
    const after = (await get(`/api/customer-payments/${id}`).expect(200)).body.data;
    expect(after.syncStatus).toBe('SUCCESS');
    expect(after.modeOfPayment).toBe('UPI');
    expect(after.referenceNo).toBe('UPI-778899');
    // The amount and what it settles are untouched.
    expect(after.amount).toBe(1000);
    // Once accepted there is nothing left to correct.
    await put(`/api/customer-payments/${id}/details`, { modeOfPayment: 'Cash' }).expect(409);
  });

  it('cancels a receipt that accounting refused, instead of waiting behind the failed send', async () => {
    const si = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(201);
    await post(`/api/sales-invoices/${si.body.data.id}/submit`).expect(200);
    await worker.drain();
    const rec = await post('/api/customer-payments', {
      customerId, postingDate: '2026-12-16', modeOfPayment: 'Cash', amount: 50,
      allocations: [{ salesInvoiceId: si.body.data.id, allocatedAmount: 50 }],
    }).expect(201);
    const id = rec.body.data.id;
    const read = async () => (await get(`/api/customer-payments/${id}`).expect(200)).body.data;

    rejectPayments = true;
    await post(`/api/customer-payments/${id}/submit`).expect(200);
    await worker.drain();
    expect((await read()).syncStatus).toBe('FAILED');

    rejectPayments = false;
    calls.length = 0;
    await post(`/api/customer-payments/${id}/cancel`, { reason: 'entered by mistake' }).expect(200);
    await worker.drain();

    const after = await read();
    expect([after.status, after.syncStatus, after.erpName]).toEqual(['CANCELLED', 'SUCCESS', null]);
    // accounting is still asked, in case the first send arrived and only its reply was lost
    expect(calls.map((c) => c.body.status)).toEqual(['CANCELLED']);
    expect(await db.syncJob.count({ where: { entityId: id, status: { not: 'SUCCESS' } } })).toBe(0);
  });

  it('records TDS the customer told us about later, as a receipt with no money', async () => {
    const si = await post('/api/sales-invoices', { warehouseId,
      customerId, postingDate: '2026-12-16', items: [{ itemId, uomId, qty: 10, rate: 100 }],
    }).expect(201);
    await post(`/api/sales-invoices/${si.body.data.id}/submit`).expect(200);
    await worker.drain();
    const invoice = async () => (await get(`/api/sales-invoices/${si.body.data.id}`).expect(200)).body.data;
    const before = (await invoice()).outstandingAmount;

    const rec = await post('/api/customer-payments', {
      customerId, postingDate: '2026-12-16', modeOfPayment: 'Cash', amount: 0,
      allocations: [{ salesInvoiceId: si.body.data.id, allocatedAmount: 0, tdsAmount: 20 }],
    }).expect(201);
    await post(`/api/customer-payments/${rec.body.data.id}/submit`).expect(200);
    await worker.drain();
    expect((await invoice()).outstandingAmount).toBe(before - 20);

    await post(`/api/customer-payments/${rec.body.data.id}/cancel`, { reason: 'wrong invoice' }).expect(200);
    await worker.drain();
    expect((await invoice()).outstandingAmount).toBe(before);
  });

  // ---- kasar, cash discount, rate differences, number series, printing ----

  const invoiceOf = async (id: string) => (await get(`/api/sales-invoices/${id}`).expect(200)).body.data;
  const newInvoice = async (extra: object = {}) => {
    const si = await post('/api/sales-invoices', {
      warehouseId, customerId, postingDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 5, rate: 400 }], ...extra,
    }).expect(201);
    await post(`/api/sales-invoices/${si.body.data.id}/submit`).expect(200);
    await worker.drain();
    return invoiceOf(si.body.data.id as string);
  };
  const receipt = (amount: number, line: object) =>
    post('/api/customer-payments', {
      customerId, postingDate: '2026-12-16', modeOfPayment: 'Cash', amount, allocations: [line],
    });
  const lastSent = (start: string) => calls.filter((c) => c.path.startsWith(start)).at(-1)!.body;

  it('closes a bill with money plus kasar and cash discount, and gives it all back on cancel', async () => {
    const si = await newInvoice();
    const due = Number(si.outstandingAmount);
    const line = { salesInvoiceId: si.id, allocatedAmount: due - 250, kasarAmount: 50, discountAmount: 200 };
    await receipt(due - 250, { ...line, kasarAmount: 51 }).expect(400); // more than is due
    await receipt(due - 250, { ...line, kasarAmount: -1 }).expect(400);
    const rec = await receipt(due - 250, line).expect(201);
    expect(rec.body.data).toMatchObject({ amount: due - 250, kasarAmount: 50, discountAmount: 200, advanceAmount: 0 });
    await post(`/api/customer-payments/${rec.body.data.id}/submit`).expect(200);
    await worker.drain();
    expect(Number((await invoiceOf(si.id)).outstandingAmount)).toBe(0);
    expect((lastSent('/customer-payments/').allocations as object[])[0]).toMatchObject({
      allocatedAmount: due - 250, kasarAmount: 50, discountAmount: 200,
    });
    await post(`/api/customer-payments/${rec.body.data.id}/cancel`, { reason: 'Test' }).expect(200);
    await worker.drain();
    expect(Number((await invoiceOf(si.id)).outstandingAmount)).toBe(due);
  });

  it('writes off a small balance later with no money at all', async () => {
    const si = await newInvoice();
    const due = Number(si.outstandingAmount);
    const paid = await receipt(due - 30, { salesInvoiceId: si.id, allocatedAmount: due - 30 }).expect(201);
    await post(`/api/customer-payments/${paid.body.data.id}/submit`).expect(200);
    await worker.drain();
    const off = await receipt(0, { salesInvoiceId: si.id, allocatedAmount: 0, kasarAmount: 30 }).expect(201);
    await post(`/api/customer-payments/${off.body.data.id}/submit`).expect(200);
    await worker.drain();
    expect(Number((await invoiceOf(si.id)).outstandingAmount)).toBe(0);
    await receipt(0, { salesInvoiceId: si.id, allocatedAmount: 0 }).expect(400);
  });

  it('takes a rate difference off the money only: quantity and stock stay, and notes cannot pass the billed value', async () => {
    const si = await newInvoice();
    const siItemId = si.items[0].id as string;
    const note = (body: object) =>
      post('/api/credit-notes', { salesInvoiceId: si.id, postingDate: '2026-12-16', ...body });
    await note({ rateOnly: true, items: [{ siItemId, qty: 5 }] }).expect(400); // no difference given
    await note({ rateOnly: true, items: [{ siItemId, qty: 6, rate: 1 }] }).expect(400);
    await note({ rateOnly: true, items: [{ siItemId, qty: 5, rate: 10, goodsBackQty: 1 }] }).expect(400);
    await note({ rateOnly: true, items: [{ siItemId, qty: 5, rate: 401 }] }).expect(400);
    const cn = await note({ rateOnly: true, items: [{ siItemId, qty: 5, rate: 100 }] }).expect(201);
    expect(cn.body.data).toMatchObject({ rateOnly: true });
    expect(Number(cn.body.data.subtotal)).toBeGreaterThan(0);
    expect(lastSent('/credit-notes/')).toMatchObject({ rateOnly: true });
    expect(Number((await db.salesInvoiceItem.findUniqueOrThrow({ where: { id: siItemId } })).creditedQty)).toBe(0);
    // 500 of 2000 is taken by the rate note, so 4 of the 5 pieces (1600) no longer fit but 3 do
    await note({ items: [{ siItemId, qty: 4 }] }).expect(400);
    const back = await note({ items: [{ siItemId, qty: 3 }] }).expect(201);
    await note({ rateOnly: true, items: [{ siItemId, qty: 1, rate: 400 }] }).expect(400);
    await http().delete(`/api/credit-notes/${back.body.data.id}`).set('Authorization', auth).expect(200);
    await post(`/api/credit-notes/${cn.body.data.id}/submit`).expect(200);
    await worker.drain();
    await post(`/api/credit-notes/${cn.body.data.id}/cancel`, { reason: 'Test' }).expect(200);
    await worker.drain();
    expect(Number((await db.salesInvoiceItem.findUniqueOrThrow({ where: { id: siItemId } })).creditedQty)).toBe(0);
  });

  it('gives a deleted draft\'s number to the next one', async () => {
    const body = { warehouseId, customerId, postingDate: '2026-12-16' };
    const items = [{ itemId, uomId, qty: 1, rate: 10 }];
    const first = await post('/api/sales-invoices', { ...body, items }).expect(201);
    const number = first.body.data.code as string;
    await http()
      .delete(`/api/sales-invoices/${first.body.data.id}`)
      .set('Authorization', auth)
      .expect(200);

    reusedName = number;
    try {
      const second = await post('/api/sales-invoices', { ...body, items }).expect(201);
      expect(second.body.data.code).toBe(number);
    } finally {
      reusedName = undefined;
    }
  });

  it('numbers job work apart and prints only a submitted invoice', async () => {
    const draft = await post('/api/sales-invoices', {
      warehouseId, customerId, postingDate: '2026-12-16', series: 'JOBWORK',
      items: [{ itemId, uomId, qty: 1, rate: 400 }],
    }).expect(201);
    expect(lastSent('/sales-invoices/')).toMatchObject({ series: 'JOBWORK' });
    expect(draft.body.data.code).toBe(draft.body.data.erpName);
    await get(`/api/sales-invoices/${draft.body.data.id}/pdf`).expect(409);
    await post(`/api/sales-invoices/${draft.body.data.id}/submit`).expect(200);
    await worker.drain();
    const pdf = await get(`/api/sales-invoices/${draft.body.data.id}/pdf`).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain(`${draft.body.data.erpName}.pdf`);
  });
});
