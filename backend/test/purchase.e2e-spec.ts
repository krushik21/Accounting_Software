/**
 * Purchase end-to-end against a real PostgreSQL (REQ-PUR-001..007; ADR-017).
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

describe.skipIf(!DB)('Purchase (e2e, real database)', () => {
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
  let tdsId: string;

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
      if (path === '/tds-sections') {
        return {
          sections: [
            {
              name: '194C - Individual/HUF',
              categoryName: '194C - Individual/HUF',
              rates: [{ rate: 1, singleThreshold: 30000, cumulativeThreshold: 100000, fromDate: '2025-04-01', toDate: '2026-03-31' }],
            },
          ],
        };
      }
      if (path.startsWith('/tds-sections/') && path.endsWith('/account')) return { name: '194C', account: body.account };
      if (path.startsWith('/hsn-codes?')) {
        return { codes: [{ code: '520812', description: 'Plain weave, of cotton' }], next: null };
      }
      if (path.startsWith('/items/')) return { erpName: body.itemCode };
      if (path.startsWith('/suppliers/')) {
        const addresses = (body.addresses as { ref: string }[]) ?? [];
        const contacts = (body.contacts as { ref: string }[]) ?? [];
        return {
          erpName: body.name,
          addresses: addresses.map((a, i) => ({ ref: a.ref, erpName: `Addr-${i}` })),
          contacts: contacts.map((c, i) => ({ ref: c.ref, erpName: `Contact-${i}` })),
        };
      }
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
      if (path.startsWith('/supplier-payments/')) {
        return {
          erpName: `ACC-PAY-${body.code}`,
          ...(body.tdsCategory ? { tdsAmount: Number(body.amount) / 10 } : {}),
        };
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
    const ig = await post('/api/masters/lists/ITEM_GROUP', { name: 'Fabric' }).expect(201);
    const uom = await post('/api/masters/lists/UOM', { name: 'Metre', wholeNumberOnly: false }).expect(201);
    uomId = uom.body.data.id;
    const wh = await post('/api/masters/lists/WAREHOUSE', { name: 'Main Godown' }).expect(201);
    warehouseId = wh.body.data.id;
    await worker.drain();

    await put('/api/masters/settings', {
      supplierBillNoUnique: true,
      bankTransferAccountId: bankAccountId,
    }).expect(200);
    await worker.drain();

    await post('/api/tds-sections/import').expect(200);
    await put('/api/tds-sections/ledger', { tdsPayableLedger: 'TDS Payable - SKT' }).expect(200);
    const tdsList = await get('/api/tds-sections').expect(200);
    tdsId = tdsList.body.data.sections[0].id;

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
      tdsCategoryId: tdsId,
      addresses: [
        { addressType: 'BILLING', line1: '42 Ring Road', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true },
      ],
    }).expect(201);
    supplierId = sup.body.data.id;
    await worker.drain();
  });

  it('runs complete Purchase Flow: PO -> PR -> Purchase Return -> Stock -> PI -> Debit Note -> Payment (REQ-PUR-001..007)', async () => {
    // 1. Purchase Order
    const po = await post('/api/purchase-orders', {
      supplierId,
      orderDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    expect(po.body.data.code).toBe('PO-0001');
    const poId = po.body.data.id;
    const poItemId = po.body.data.items[0].id;
    await post(`/api/purchase-orders/${poId}/submit`).expect(200);

    // 2. Purchase Receipt (adds local stock)
    const pr = await post('/api/purchase-receipts', {
      supplierId,
      purchaseOrderId: poId,
      warehouseId,
      receiptDate: '2026-12-16',
      supplierChallanNo: 'CH-101',
      items: [{ itemId, poItemId, uomId, qty: 100, rate: 250, lotNumber: 'LOT-001' }],
    }).expect(201);
    expect(pr.body.data.code).toBe('PR-0001');
    const prId = pr.body.data.id;
    const prItemId = pr.body.data.items[0].id;
    await post(`/api/purchase-receipts/${prId}/submit`).expect(200);

    const poAfter = await get(`/api/purchase-orders/${poId}`).expect(200);
    expect(poAfter.body.data.status).toBe('RECEIVED');

    const stock1 = await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    expect(stock1.body.data[0].qty).toBe(100);

    // 3. Purchase Return (reduces local stock)
    const pret = await post('/api/purchase-returns', {
      purchaseReceiptId: prId,
      returnDate: '2026-12-16',
      reason: 'Shade variation',
      items: [{ prItemId, qty: 10 }],
    }).expect(201);
    expect(pret.body.data.code).toBe('PRET-0001');
    await post(`/api/purchase-returns/${pret.body.data.id}/submit`).expect(200);

    const stock2 = await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    expect(stock2.body.data[0].qty).toBe(90);

    // The ledger explains the balance: +100 receipt (lot) then -10 return, newest first
    const ledger = await get(`/api/stock/ledger?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200);
    expect(ledger.body.data.map((e: { voucherType: string; qtyDelta: number }) => [e.voucherType, e.qtyDelta])).toEqual([
      ['PURCHASE_RETURN', -10],
      ['PURCHASE_RECEIPT', 100],
    ]);
    expect(ledger.body.data[1].item.itemCode).toBeTruthy();
    await get('/api/stock/ledger?limit=1000').expect(400);

    // Over-return rejected
    await post('/api/purchase-returns', {
      purchaseReceiptId: prId,
      returnDate: '2026-12-16',
      items: [{ prItemId, qty: 95 }],
    }).expect(400);

    // 4. Purchase Invoice (GST + TDS + unique billNo + isUsed + ERPNext sync)
    const pi = await post('/api/purchase-invoices', { warehouseId,
      supplierId,
      purchaseOrderId: poId,
      purchaseReceiptId: prId,
      billNo: 'RT/2026/001',
      billDate: '2026-12-16',
      postingDate: '2026-12-16',
      applyTds: true,
      items: [{ itemId, poItemId, prItemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    expect(pi.body.data.code).toBe('PINV-0001');
    expect(pi.body.data.status).toBe('DRAFT');
    expect(pi.body.data.erpName).toBe('ACC-PINV-PINV-0001');
    expect(pi.body.data.syncStatus).toBe('SUCCESS');
    expect(pi.body.data.subtotal).toBe(25000);
    expect(pi.body.data.cgstAmount).toBe(625);
    expect(pi.body.data.sgstAmount).toBe(625);
    expect(pi.body.data.totalAmount).toBe(26250);
    const piId = pi.body.data.id;
    const piItemId = pi.body.data.items[0].id;

    // Duplicate supplier billNo rejected
    await post('/api/purchase-invoices', { warehouseId,
      supplierId,
      billNo: 'RT/2026/001',
      billDate: '2026-12-16',
      postingDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 10, rate: 250 }],
    }).expect(409);

    await post(`/api/purchase-invoices/${piId}/submit`).expect(200);
    await worker.drain();

    const piAfter = await get(`/api/purchase-invoices/${piId}`).expect(200);
    expect(piAfter.body.data.syncStatus).toBe('SUCCESS');
    expect(piAfter.body.data.erpName).toBe('ACC-PINV-PINV-0001');

    // Supplier & Item marked isUsed
    const supAfter = await get(`/api/suppliers/${supplierId}`).expect(200);
    expect(supAfter.body.data.isUsed).toBe(true);
    const itemAfter = await get(`/api/items/${itemId}`).expect(200);
    expect(itemAfter.body.data.isUsed).toBe(true);

    // 5. Debit Note (reduces PI outstanding & syncs)
    const dn = await post('/api/debit-notes', {
      purchaseInvoiceId: piId,
      postingDate: '2026-12-16',
      reason: 'Damaged cloth',
      items: [{ piItemId, qty: 10 }],
    }).expect(201);
    expect(dn.body.data.code).toBe('DN-0001');
    expect(dn.body.data.totalAmount).toBe(2625);
    // Notes together may not return more than was invoiced: 100 invoiced, 10 already on this note.
    await post('/api/debit-notes', {
      purchaseInvoiceId: piId, postingDate: '2026-12-16', reason: 'Too much',
      items: [{ piItemId, qty: 91 }],
    }).expect(400);
    await post(`/api/debit-notes/${dn.body.data.id}/submit`).expect(200);
    await worker.drain();

    const dnAfter = await get(`/api/debit-notes/${dn.body.data.id}`).expect(200);
    expect(dnAfter.body.data.syncStatus).toBe('SUCCESS');

    const piAfterDn = await get(`/api/purchase-invoices/${piId}`).expect(200);
    expect(piAfterDn.body.data.outstandingAmount).toBe(23625);

    // 6. Supplier Payment (settles remaining 23625 & syncs)
    const pay = await post('/api/supplier-payments', {
      supplierId,
      postingDate: '2026-12-16',
      modeOfPayment: 'Bank Transfer',
      bankAccountId,
      amount: 23625,
      referenceNo: 'UTR123456',
      referenceDate: '2026-12-16',
      allocations: [{ purchaseInvoiceId: piId, allocatedAmount: 23625 }],
    }).expect(201);
    expect(pay.body.data.code).toBe('PAY-0001');
    await post(`/api/supplier-payments/${pay.body.data.id}/submit`).expect(200);
    await worker.drain();

    const payAfter = await get(`/api/supplier-payments/${pay.body.data.id}`).expect(200);
    expect(payAfter.body.data.syncStatus).toBe('SUCCESS');

    const piSettled = await get(`/api/purchase-invoices/${piId}`).expect(200);
    expect(piSettled.body.data.paidAmount).toBe(23625);
    expect(piSettled.body.data.outstandingAmount).toBe(0);
  });

  it('receives against a purchase order in parts and refuses what does not fit', async () => {
    const po = await post('/api/purchase-orders', {
      supplierId,
      orderDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const poId = po.body.data.id as string;
    const poItemId = po.body.data.items[0].id as string;

    // Only submitted orders can be received; drafts do not show as open.
    await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-17',
      items: [{ itemId, uomId, qty: 10, rate: 250, poItemId }],
    }).expect(409);
    await post(`/api/purchase-orders/${poId}/submit`).expect(200);
    const open = await get(`/api/purchase-orders?supplierId=${supplierId}&open=true`).expect(200);
    expect(open.body.data).toHaveLength(1);

    const receipt = (qty: number, extra: object = {}) =>
      post('/api/purchase-receipts', {
        supplierId, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-17',
        items: [{ itemId, uomId, qty, rate: 250, poItemId }], ...extra,
      });

    // More than ordered is refused; a line not picked from the order is refused.
    await receipt(101).expect(400);
    await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-17',
      items: [{ itemId, uomId, qty: 5, rate: 250 }],
    }).expect(400);

    // A receipt for another supplier's order is refused.
    const sg = await post('/api/masters/lists/SUPPLIER_GROUP', { name: 'Traders' }).expect(201);
    const other = await post('/api/suppliers', {
      name: 'Other Traders', supplierType: 'COMPANY', supplierGroupId: sg.body.data.id,
      gstCategory: 'UNREGISTERED',
      addresses: [{ addressType: 'BILLING', line1: '1 Main Road', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true }],
    }).expect(201);
    await worker.drain();
    await post('/api/purchase-receipts', {
      supplierId: other.body.data.id, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-17',
      items: [{ itemId, uomId, qty: 5, rate: 250, poItemId }],
    }).expect(400);

    // Partial receipt: 60 now. Draft quantities count, so a second draft of 50 does not fit.
    const first = await receipt(60).expect(201);
    await receipt(50).expect(400);
    await post(`/api/purchase-receipts/${first.body.data.id}/submit`).expect(200);
    const afterFirst = await get(`/api/purchase-orders/${poId}`).expect(200);
    expect(afterFirst.body.data.status).toBe('PARTIALLY_RECEIVED');

    // The rest arrives later; the order closes as RECEIVED and leaves the open list.
    const second = await receipt(40).expect(201);
    await post(`/api/purchase-receipts/${second.body.data.id}/submit`).expect(200);
    const afterSecond = await get(`/api/purchase-orders/${poId}`).expect(200);
    expect(afterSecond.body.data.status).toBe('RECEIVED');
    const stillOpen = await get('/api/purchase-orders?open=true').expect(200);
    expect(stillOpen.body.data).toHaveLength(0);
    await receipt(1).expect(409);

    const byOrder = await get(`/api/purchase-receipts?purchaseOrderId=${poId}&submitted=true`).expect(200);
    expect(byOrder.body.data).toHaveLength(2);
  });

  it('allows a small over-delivery only within the receipt tolerance setting', async () => {
    await put('/api/masters/settings', { receiptQtyTolerancePercent: 2 }).expect(200);
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const poId = po.body.data.id as string;
    const poItemId = po.body.data.items[0].id as string;
    await post(`/api/purchase-orders/${poId}/submit`).expect(200);
    const receipt = (qty: number) =>
      post('/api/purchase-receipts', {
        supplierId, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-17',
        items: [{ itemId, uomId, qty, rate: 250, poItemId }],
      });
    await receipt(103).expect(400);
    const ok = await receipt(102).expect(201);
    await post(`/api/purchase-receipts/${ok.body.data.id}/submit`).expect(200);
  });

  it('lets only one of two payments submitted at once go through', async () => {
    // (two overlapping draft returns can no longer be saved at all: see the draft return test)
    const pi = await post('/api/purchase-invoices', { warehouseId,
      supplierId, billNo: 'RACE/1', billDate: '2026-12-17', postingDate: '2026-12-17', applyTds: false,
      items: [{ itemId, uomId, qty: 40, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-invoices/${pi.body.data.id}/submit`).expect(200);
    const total = pi.body.data.outstandingAmount as number;
    const pay = () =>
      post('/api/supplier-payments', {
        supplierId, postingDate: '2026-12-17', modeOfPayment: 'Bank Transfer', bankAccountId,
        amount: total, referenceNo: 'UTR1', referenceDate: '2026-12-17',
        allocations: [{ purchaseInvoiceId: pi.body.data.id, allocatedAmount: total }],
      }).expect(201);
    const [p1, p2] = [await pay(), await pay()];
    const pays = await Promise.all([
      post(`/api/supplier-payments/${p1.body.data.id}/submit`),
      post(`/api/supplier-payments/${p2.body.data.id}/submit`),
    ]);
    expect(pays.map((r) => r.status).sort()).toEqual([200, 409]);
    const after = await get(`/api/purchase-invoices/${pi.body.data.id}`).expect(200);
    expect(after.body.data.outstandingAmount).toBe(0);
  });

  it('an order shows how much of it was sent back, so billed = ordered less returned', async () => {
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 10, rate: 250 }],
    }).expect(201);
    const poItemId = po.body.data.items[0].id;
    await post(`/api/purchase-orders/${po.body.data.id}/submit`).expect(200);
    const pr = await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: po.body.data.id, warehouseId, receiptDate: '2026-12-18',
      items: [{ itemId, poItemId, uomId, qty: 10, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
    const ret = await post('/api/purchase-returns', {
      purchaseReceiptId: pr.body.data.id, returnDate: '2026-12-18',
      items: [{ prItemId: pr.body.data.items[0].id, qty: 3 }],
    }).expect(201);
    await post(`/api/purchase-returns/${ret.body.data.id}/submit`).expect(200);
    const one = await get(`/api/purchase-orders/${po.body.data.id}`).expect(200);
    expect(Number(one.body.data.items[0].returnedQty)).toBe(3);
    const page = await get('/api/purchase-orders/page?pageSize=50').expect(200);
    const row = page.body.data.docs.find((d: { id: string }) => d.id === po.body.data.id);
    expect(Number(row.items[0].returnedQty)).toBe(3);
  });

  it('goods are not counted twice: a receipt after a bill made straight from the order is refused, and so is that bill after a receipt', async () => {
    const order = async (qty: number) => {
      const po = await post('/api/purchase-orders', {
        supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty, rate: 100 }],
      }).expect(201);
      await post(`/api/purchase-orders/${po.body.data.id}/submit`).expect(200);
      const full = await get(`/api/purchase-orders/${po.body.data.id}`).expect(200);
      return { id: po.body.data.id as string, lineId: full.body.data.items[0].id as string };
    };
    const receipt = (o: { id: string; lineId: string }, qty: number) =>
      post('/api/purchase-receipts', {
        supplierId, purchaseOrderId: o.id, warehouseId, receiptDate: '2026-12-18',
        items: [{ itemId, poItemId: o.lineId, uomId, qty, rate: 100 }],
      });
    const bill = (o: { id: string; lineId: string }, qty: number, no: string) =>
      post('/api/purchase-invoices', {
        supplierId, billNo: no, billDate: '2026-12-18', postingDate: '2026-12-18', applyTds: false, warehouseId,
        purchaseOrderId: o.id,
        items: [{ itemId, uomId, qty, rate: 100, poItemId: o.lineId }],
      });

    // 1. billed straight from the order first: the order line can no longer be received
    const a = await order(10);
    await bill(a, 10, 'DB/1').expect(201);
    const res = await receipt(a, 10).expect(400);
    expect(res.body.error.message).toMatch(/through a bill made straight from the order/);
    const listed = (await get('/api/purchase-orders').expect(200)).body.data.find((o: { id: string }) => o.id === a.id);
    expect(Number(listed.items[0].directBilledQty)).toBe(10);

    // 2. part billed straight: only the rest can be received
    const b = await order(10);
    await bill(b, 4, 'DB/2').expect(201);
    await receipt(b, 7).expect(400);
    await receipt(b, 6).expect(201);

    // 3. received first: a bill straight from that order line is refused
    const c = await order(10);
    const r = await receipt(c, 10).expect(201);
    await post(`/api/purchase-receipts/${r.body.data.id}/submit`).expect(200);
    const res2 = await bill(c, 10, 'DB/3').expect(400);
    expect(res2.body.error.message).toMatch(/already received on a receipt/);

    // a cancelled direct bill frees the line again
    const d = await order(10);
    const pb = await bill(d, 10, 'DB/4').expect(201);
    await post(`/api/purchase-invoices/${pb.body.data.id}/cancel`, { reason: 'Wrong' }).expect(200);
    await receipt(d, 10).expect(201);
  });

  it('a draft order, receipt and return can be edited (same number); a submitted one cannot; a bad edit changes nothing', async () => {
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 10, rate: 250 }],
    }).expect(201);
    const edited = await put(`/api/purchase-orders/${po.body.data.id}`, {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 12, rate: 300 }],
    }).expect(200);
    expect(edited.body.data.code).toBe(po.body.data.code);
    expect(edited.body.data.totalAmount).toBe(3600);
    expect(edited.body.data.items).toHaveLength(1);
    await post(`/api/purchase-orders/${po.body.data.id}/submit`).expect(200);
    await put(`/api/purchase-orders/${po.body.data.id}`, {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 1 }],
    }).expect(409);

    // A draft receipt: editing it does not count its own old quantity twice; too much is refused and the draft stays as it was.
    const poItemId = (await get(`/api/purchase-orders/${po.body.data.id}`).expect(200)).body.data.items[0].id;
    const pr = await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: po.body.data.id, warehouseId, receiptDate: '2026-12-18',
      items: [{ itemId, poItemId, uomId, qty: 12, rate: 300 }],
    }).expect(201);
    const body = (qty: number) => ({
      supplierId, purchaseOrderId: po.body.data.id, warehouseId, receiptDate: '2026-12-18',
      items: [{ itemId, poItemId, uomId, qty, rate: 300 }],
    });
    await put(`/api/purchase-receipts/${pr.body.data.id}`, body(12)).expect(200);
    await put(`/api/purchase-receipts/${pr.body.data.id}`, body(40)).expect(400);
    const kept = await get(`/api/purchase-receipts/${pr.body.data.id}`).expect(200);
    expect(Number(kept.body.data.items[0].qty)).toBe(12);
    await put(`/api/purchase-receipts/${pr.body.data.id}`, body(8)).expect(200);
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
    await put(`/api/purchase-receipts/${pr.body.data.id}`, body(8)).expect(409);

    // A draft return can be edited too.
    const prItemId = (await get(`/api/purchase-receipts/${pr.body.data.id}`).expect(200)).body.data.items[0].id;
    const ret = await post('/api/purchase-returns', {
      purchaseReceiptId: pr.body.data.id, returnDate: '2026-12-18', items: [{ prItemId, qty: 3 }],
    }).expect(201);
    const ret2 = await put(`/api/purchase-returns/${ret.body.data.id}`, {
      purchaseReceiptId: pr.body.data.id, returnDate: '2026-12-18', reason: 'Torn', items: [{ prItemId, qty: 8 }],
    }).expect(200);
    expect(ret2.body.data.code).toBe(ret.body.data.code);
    expect(Number(ret2.body.data.items[0].qty)).toBe(8);
    await put(`/api/purchase-returns/${ret.body.data.id}`, {
      purchaseReceiptId: pr.body.data.id, returnDate: '2026-12-18', items: [{ prItemId, qty: 9 }],
    }).expect(400); // only 8 were received
  });

  it('a bill with no receipt puts the goods into stock itself: needs a warehouse, cancel takes them out, a bill from a receipt adds nothing', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const base = stockNow;
    const before = await base();
    const direct = (n: string, extra: Record<string, unknown> = {}) =>
      post('/api/purchase-invoices', {
        supplierId, billNo: n, billDate: '2026-12-18', postingDate: '2026-12-18', applyTds: false,
        items: [{ itemId, uomId, qty: 7, rate: 250 }], ...extra,
      });
    const noWh = await direct('DIR/0').expect(400);
    expect(noWh.body.error.message).toMatch(/Pick the warehouse/);

    const bill = await direct('DIR/1', { warehouseId }).expect(201);
    expect(await base()).toBe(before); // a draft moves nothing
    await post(`/api/purchase-invoices/${bill.body.data.id}/submit`).expect(200);
    expect(await base()).toBe(before + 7);
    const led = (await get(`/api/stock/ledger?itemId=${itemId}`).expect(200)).body.data;
    expect(JSON.stringify(led)).toContain('PURCHASE_INVOICE');

    await post(`/api/purchase-invoices/${bill.body.data.id}/cancel`, { reason: 'Wrong bill' }).expect(200);
    expect(await base()).toBe(before);

    // A bill made from a receipt adds nothing: the receipt already did.
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 5, rate: 250 }],
    }).expect(201);
    const poItemId = po.body.data.items[0].id;
    await post(`/api/purchase-orders/${po.body.data.id}/submit`).expect(200);
    const pr = await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: po.body.data.id, warehouseId, receiptDate: '2026-12-18',
      items: [{ itemId, poItemId, uomId, qty: 5, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
    const afterReceipt = await base();
    expect(afterReceipt).toBe(before + 5);
    const linked = await post('/api/purchase-invoices', {
      supplierId, purchaseReceiptId: pr.body.data.id, billNo: 'DIR/2', billDate: '2026-12-18',
      postingDate: '2026-12-18', applyTds: false,
      items: [{ itemId, poItemId, prItemId: pr.body.data.items[0].id, uomId, qty: 5, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-invoices/${linked.body.data.id}/submit`).expect(200);
    expect(await base()).toBe(afterReceipt);
  });

  it('an older bill with no stock entry is listed and can have its goods added to stock once', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const bill = await post('/api/purchase-invoices', {
      warehouseId, supplierId, billNo: 'OLD/1', billDate: '2026-12-18', postingDate: '2026-12-18', applyTds: false,
      items: [{ itemId, uomId, qty: 3, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-invoices/${bill.body.data.id}/submit`).expect(200);
    // make it look like a bill made before stock moved on direct bills
    await db.stockLedgerEntry.deleteMany({ where: { voucherId: bill.body.data.id } });
    await db.purchaseInvoice.update({ where: { id: bill.body.data.id }, data: { warehouseId: null } });
    const before = await stockNow();
    const list = (await get('/api/purchase-invoices/without-stock').expect(200)).body.data;
    expect(list.map((x: { id: string }) => x.id)).toContain(bill.body.data.id);
    await post(`/api/purchase-invoices/${bill.body.data.id}/add-stock`, {}).expect(400); // warehouse needed
    await post(`/api/purchase-invoices/${bill.body.data.id}/add-stock`, { warehouseId }).expect(200);
    expect(await stockNow()).toBe(before + 3);
    await post(`/api/purchase-invoices/${bill.body.data.id}/add-stock`, { warehouseId }).expect(409); // only once
    const after = (await get('/api/purchase-invoices/without-stock').expect(200)).body.data;
    expect(after.map((x: { id: string }) => x.id)).not.toContain(bill.body.data.id);
  });

  it('a debit note can say the goods went back: stock goes down once, a return cannot take the same goods, cancelling puts it back', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const poItemId = po.body.data.items[0].id;
    await post(`/api/purchase-orders/${po.body.data.id}/submit`).expect(200);
    const pr = await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: po.body.data.id, warehouseId, receiptDate: '2026-12-18',
      items: [{ itemId, poItemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const prItemId = pr.body.data.items[0].id;
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
    const afterReceipt = await stockNow();

    const bill = await post('/api/purchase-invoices', { warehouseId,
      supplierId, purchaseReceiptId: pr.body.data.id, billNo: 'GB/1', billDate: '2026-12-18',
      postingDate: '2026-12-18', applyTds: false,
      items: [{ itemId, poItemId, prItemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-invoices/${bill.body.data.id}/submit`).expect(200);
    await worker.drain();
    const piItemId = bill.body.data.items[0].id;
    const note = (qty: number, goodsBackQty?: number) =>
      post('/api/debit-notes', {
        purchaseInvoiceId: bill.body.data.id, postingDate: '2026-12-18', reason: 'Goods back',
        items: [{ piItemId, qty, ...(goodsBackQty === undefined ? {} : { goodsBackQty }) }],
      });

    // more goods back than the note quantity is refused
    await note(10, 11).expect(400);
    // a plain note (money only) moves no stock
    const plain = await note(5).expect(201);
    await post(`/api/debit-notes/${plain.body.data.id}/submit`).expect(200);
    expect(await stockNow()).toBe(afterReceipt);

    // the same note with goods back takes them out of stock when it is submitted, not when it is saved
    const back = await note(30, 30).expect(201);
    expect(await stockNow()).toBe(afterReceipt);
    // a draft return cannot claim goods the draft note already covers: 100 - 30 = 70 left to return
    await post('/api/purchase-returns', {
      purchaseReceiptId: pr.body.data.id, returnDate: '2026-12-18',
      items: [{ prItemId, qty: 71 }],
    }).expect(400);
    await post(`/api/debit-notes/${back.body.data.id}/submit`).expect(200);
    expect(await stockNow()).toBe(afterReceipt - 30);
    const line = (await get(`/api/purchase-receipts/${pr.body.data.id}`).expect(200)).body.data.items[0];
    expect(Number(line.returnedQty)).toBe(30);
    // a return and a note together cannot send back more than was received
    await post('/api/purchase-returns', {
      purchaseReceiptId: pr.body.data.id, returnDate: '2026-12-18', items: [{ prItemId, qty: 71 }],
    }).expect(400);
    // and a second note cannot either (100 received, 30 gone, 70 left)
    await note(70, 71).expect(400);

    // cancelling the note puts the goods back into stock and the receipt line
    await post(`/api/debit-notes/${back.body.data.id}/cancel`, { reason: 'Supplier refused' }).expect(200);
    expect(await stockNow()).toBe(afterReceipt);
    const line2 = (await get(`/api/purchase-receipts/${pr.body.data.id}`).expect(200)).body.data.items[0];
    expect(Number(line2.returnedQty)).toBe(0);
  });

  it('goods can go back on a direct bill (no receipt): stock leaves its own warehouse, cancelling the note puts it back; a bill that never put its goods in cannot', async () => {
    const stockNow = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data.reduce(
        (n: number, r: { qty: number }) => n + r.qty,
        0,
      );
    const bill = await post('/api/purchase-invoices', { warehouseId,
      supplierId, billNo: 'GB/2', billDate: '2026-12-18', postingDate: '2026-12-18', applyTds: false,
      items: [{ itemId, uomId, qty: 10, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-invoices/${bill.body.data.id}/submit`).expect(200);
    await worker.drain();
    const afterBill = await stockNow();
    const piItemId = bill.body.data.items[0].id;
    const note = (qty: number, back: number) =>
      post('/api/debit-notes', {
        purchaseInvoiceId: bill.body.data.id, postingDate: '2026-12-18', reason: 'Goods back',
        items: [{ piItemId, qty, goodsBackQty: back }],
      });
    await note(5, 6).expect(400); // more goods back than the note quantity
    const dn = await note(5, 5).expect(201);
    expect(await stockNow()).toBe(afterBill); // a draft moves nothing
    await post(`/api/debit-notes/${dn.body.data.id}/submit`).expect(200);
    expect(await stockNow()).toBe(afterBill - 5);
    await post(`/api/debit-notes/${dn.body.data.id}/cancel`, { reason: 'Kept them' }).expect(200);
    expect(await stockNow()).toBe(afterBill);

    // An older bill that never put its goods into stock: nothing to send back until its stock is recorded.
    await db.stockLedgerEntry.deleteMany({ where: { voucherId: bill.body.data.id } });
    const res = await note(2, 2).expect(400);
    expect(res.body.error.message).toMatch(/never put its goods into stock/);
  });

  it('gives every document its own number, even when saved at the same moment or after a delete', async () => {
    const order = () =>
      post('/api/purchase-orders', {
        supplierId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 1, rate: 100 }],
      });
    const results = await Promise.all([order(), order(), order(), order(), order(), order()]);
    for (const r of results) expect(r.status).toBe(201);
    const codes = results.map((r) => r.body.data.code as string).sort();
    expect(new Set(codes).size).toBe(6);
    expect(codes[0]).toBe('PO-0001');
    expect(codes[5]).toBe('PO-0006');

    // Deleting an earlier document must not make the next one reuse a number.
    const first = results.find((r) => r.body.data.code === 'PO-0001')!;
    await db.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: first.body.data.id } });
    await db.purchaseOrder.delete({ where: { id: first.body.data.id } });
    const next = await order().expect(201);
    expect(next.body.data.code).toBe('PO-0007');
  });

  it('cancels receipts and returns safely, keeps the order and stock right, and honours the books lock', async () => {
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const poId = po.body.data.id as string;
    const poItemId = po.body.data.items[0].id as string;
    await post(`/api/purchase-orders/${poId}/submit`).expect(200);
    const stock = async () =>
      (await get(`/api/stock/balance?itemId=${itemId}&warehouseId=${warehouseId}`).expect(200)).body.data[0]?.qty ?? 0;
    const receive = async (qty: number) => {
      const r = await post('/api/purchase-receipts', {
        supplierId, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-17',
        items: [{ itemId, uomId, qty, rate: 250, poItemId }],
      }).expect(201);
      await post(`/api/purchase-receipts/${r.body.data.id}/submit`).expect(200);
      return r.body.data as { id: string; items: { id: string }[] };
    };

    // A reason is required; a PO with a receipt cannot be cancelled.
    const r1 = await receive(60);
    await post(`/api/purchase-receipts/${r1.id}/cancel`, {}).expect(400);
    await post(`/api/purchase-orders/${poId}/cancel`, { reason: 'Changed my mind' }).expect(409);
    expect(await stock()).toBe(60);

    // A return blocks cancelling its receipt until the return is cancelled.
    const ret = await post('/api/purchase-returns', {
      purchaseReceiptId: r1.id, returnDate: '2026-12-17', reason: 'Damaged',
      items: [{ prItemId: r1.items[0].id, qty: 10 }],
    }).expect(201);
    await post(`/api/purchase-returns/${ret.body.data.id}/submit`).expect(200);
    expect(await stock()).toBe(50);
    await post(`/api/purchase-receipts/${r1.id}/cancel`, { reason: 'Wrong entry' }).expect(409);
    await post(`/api/purchase-returns/${ret.body.data.id}/cancel`, { reason: 'Return not needed' }).expect(200);
    expect(await stock()).toBe(60);

    // Cancelling the receipt takes the goods out again and re-opens the order.
    const cancelled = await post(`/api/purchase-receipts/${r1.id}/cancel`, { reason: 'Wrong entry' }).expect(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect(cancelled.body.data.cancelReason).toBe('Wrong entry');
    expect(await stock()).toBe(0);
    expect((await get(`/api/purchase-orders/${poId}`)).body.data.status).toBe('SUBMITTED');
    await post(`/api/purchase-receipts/${r1.id}/cancel`, { reason: 'Again' }).expect(409);

    // Quantity is free again, and a receipt that has been billed cannot be cancelled.
    const r2 = await receive(100);
    expect((await get(`/api/purchase-orders/${poId}`)).body.data.status).toBe('RECEIVED');
    await post('/api/purchase-invoices', { warehouseId,
      supplierId, purchaseReceiptId: r2.id, billNo: 'CX/1', billDate: '2026-12-17', postingDate: '2026-12-17',
      applyTds: false, items: [{ itemId, prItemId: r2.items[0].id, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-receipts/${r2.id}/cancel`, { reason: 'Wrong entry' }).expect(409);

    // Books lock: nothing dated on or before the lock date can be added or cancelled.
    await put('/api/masters/settings', { booksLockedUntil: '2026-12-19' }).expect(200);
    await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(409);
    await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-20', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(201);
    const draft = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-21', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(201);
    await put('/api/masters/settings', { booksLockedUntil: '2026-12-22' }).expect(200);
    // a draft saved before the lock must not slip into the locked period
    const late = await post(`/api/purchase-orders/${draft.body.data.id}/submit`).expect(409);
    expect(late.body.error.message).toMatch(/locked/i);
    await post(`/api/purchase-orders/${draft.body.data.id}/cancel`, { reason: 'Locked period' }).expect(409);
    await put('/api/masters/settings', { booksLockedUntil: null }).expect(200);
    await post(`/api/purchase-orders/${draft.body.data.id}/cancel`, { reason: 'Not needed' }).expect(200);
  });

  it('refuses the order, receipt and advance of an overseas supplier, as no bill can follow', async () => {
    const before = await db.supplier.findUniqueOrThrow({ where: { id: supplierId } });
    // an overseas supplier has no GSTIN
    await db.supplier.update({ where: { id: supplierId }, data: { gstCategory: 'OVERSEAS', gstin: null } });
    try {
      const order = await post('/api/purchase-orders', {
        supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 100 }],
      }).expect(400);
      expect(order.body.error.message).toMatch(/imports/);
      await post('/api/purchase-receipts', {
        supplierId, warehouseId, receiptDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 100 }],
      }).expect(400);
      await post('/api/supplier-payments', {
        supplierId, postingDate: '2026-12-18', modeOfPayment: 'Cash', amount: 500, allocations: [],
      }).expect(400);
    } finally {
      await db.supplier.update({ where: { id: supplierId }, data: { gstCategory: before.gstCategory, gstin: before.gstin } });
    }
  });

  it('closes a partly received order and opens it again', async () => {
    const po = (await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 10, rate: 100 }],
    }).expect(201)).body.data;
    await post(`/api/purchase-orders/${po.id}/submit`).expect(200);
    // an untouched order is cancelled, not closed
    await post(`/api/purchase-orders/${po.id}/close`).expect(409);
    const receipt = (qty: number) => post('/api/purchase-receipts', {
      supplierId, warehouseId, purchaseOrderId: po.id, receiptDate: '2026-12-18',
      items: [{ itemId, uomId, poItemId: po.items[0].id, qty, rate: 100 }],
    });
    const first = (await receipt(4).expect(201)).body.data;
    await post(`/api/purchase-receipts/${first.id}/submit`).expect(200);
    const closed = await post(`/api/purchase-orders/${po.id}/close`).expect(200);
    expect(closed.body.data.status).toBe('CLOSED');
    await receipt(1).expect(409);
    await post(`/api/purchase-orders/${po.id}/cancel`, { reason: 'No longer needed' }).expect(409);
    // taking the receipt back does not open the order by itself
    await post(`/api/purchase-receipts/${first.id}/cancel`, { reason: 'Wrong entry' }).expect(200);
    expect((await get(`/api/purchase-orders/${po.id}`)).body.data.status).toBe('CLOSED');
    const reopened = await post(`/api/purchase-orders/${po.id}/reopen`).expect(200);
    expect(reopened.body.data.status).toBe('SUBMITTED');
  });

  it('refuses a document dated in the future', async () => {
    const res = await post('/api/purchase-orders', {
      supplierId, orderDate: '2099-01-01', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(400);
    expect(res.body.error.message).toMatch(/in the future/);
    await post('/api/purchase-invoices', { warehouseId,
      supplierId, billNo: 'FUT/1', billDate: '2099-01-01', postingDate: '2026-12-18', applyTds: false,
      items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(400);
  });

  it('cancels invoices (same day only), debit notes and payments, and blocks a payment cancel once TDS is due', async () => {
    const bill = async (billNo: string, postingDate = '2026-12-16') => {
      const r = await post('/api/purchase-invoices', { warehouseId,
        supplierId, billNo, billDate: postingDate, postingDate, applyTds: false,
        items: [{ itemId, uomId, qty: 10, rate: 100 }],
      }).expect(201);
      await post(`/api/purchase-invoices/${r.body.data.id}/submit`).expect(200);
      await worker.drain();
      return r.body.data as { id: string; items: { id: string }[]; outstandingAmount: number; totalAmount: number };
    };
    const inv = (id: string) => get(`/api/purchase-invoices/${id}`).expect(200).then((r) => r.body.data);

    // Same-day, clean invoice: reason required, then cancelled and synced.
    const a = await bill('CX/A');
    await post(`/api/purchase-invoices/${a.id}/cancel`, {}).expect(400);
    const done = await post(`/api/purchase-invoices/${a.id}/cancel`, { reason: 'Wrong supplier bill' }).expect(200);
    expect(done.body.data.status).toBe('CANCELLED');
    expect(done.body.data.cancelReason).toBe('Wrong supplier bill');
    await worker.drain();
    expect((await inv(a.id)).syncStatus).toBe('SUCCESS');
    await post(`/api/purchase-invoices/${a.id}/cancel`, { reason: 'Again' }).expect(409);

    // A debit note blocks the invoice cancel; cancelling the note restores balance and quantity.
    const b = await bill('CX/B');
    const dn = await post('/api/debit-notes', {
      purchaseInvoiceId: b.id, postingDate: '2026-12-16', reason: 'Damaged',
      items: [{ piItemId: b.items[0].id, qty: 4 }],
    }).expect(201);
    await post(`/api/debit-notes/${dn.body.data.id}/submit`).expect(200);
    await worker.drain();
    const before = (await inv(b.id)).outstandingAmount as number;
    expect(before).toBeLessThan(b.outstandingAmount);
    await post(`/api/purchase-invoices/${b.id}/cancel`, { reason: 'Mistake' }).expect(409);
    await post(`/api/debit-notes/${dn.body.data.id}/cancel`, { reason: 'Not needed' }).expect(200);
    await worker.drain();
    expect((await inv(b.id)).outstandingAmount).toBe(b.outstandingAmount);
    // The quantity is free again: a full-quantity note is accepted.
    await post('/api/debit-notes', {
      purchaseInvoiceId: b.id, postingDate: '2026-12-16', reason: 'Full',
      items: [{ piItemId: b.items[0].id, qty: 10 }],
    }).expect(201);

    // A payment blocks the invoice cancel; cancelling the payment makes the invoice unpaid again.
    const c = await bill('CX/C', '2026-12-16');
    const pay = await post('/api/supplier-payments', {
      supplierId, postingDate: '2026-12-16', modeOfPayment: 'Bank Transfer', bankAccountId,
      amount: c.outstandingAmount, referenceNo: 'UTR9', referenceDate: '2026-12-16',
      allocations: [{ purchaseInvoiceId: c.id, allocatedAmount: c.outstandingAmount }],
    }).expect(201);
    await post(`/api/supplier-payments/${pay.body.data.id}/submit`).expect(200);
    await worker.drain();
    expect((await inv(c.id)).outstandingAmount).toBe(0);
    await post(`/api/purchase-invoices/${c.id}/cancel`, { reason: 'Mistake' }).expect(409);

    // TDS was cut on this bill and its deposit date (7th of next month) has passed: ask the CA.
    await db.purchaseInvoice.update({ where: { id: c.id }, data: { tdsAmount: 50, postingDate: new Date('2026-10-05') } });
    await post(`/api/supplier-payments/${pay.body.data.id}/cancel`, { reason: 'Wrong account' }).expect(409);
    await db.purchaseInvoice.update({ where: { id: c.id }, data: { tdsAmount: 0 } });
    const cp = await post(`/api/supplier-payments/${pay.body.data.id}/cancel`, { reason: 'Wrong account' }).expect(200);
    expect(cp.body.data.status).toBe('CANCELLED');
    expect((await inv(c.id)).outstandingAmount).toBe(c.outstandingAmount);
    expect((await inv(c.id)).paidAmount).toBe(0);

    // After the day it was made, an invoice can no longer be cancelled directly.
    await db.purchaseInvoice.update({ where: { id: c.id }, data: { createdAt: new Date(Date.now() - 2 * 86_400_000) } });
    await post(`/api/purchase-invoices/${c.id}/cancel`, { reason: 'Too late' }).expect(409);
  });

  it('cuts TDS on an advance and sets that advance against the next TDS bill', async () => {
    const pay = async (body: object) => {
      const r = await post('/api/supplier-payments', {
        supplierId, postingDate: '2026-12-16', modeOfPayment: 'Cash', allocations: [], ...body,
      });
      return r;
    };
    const made = await pay({ amount: 1000, advanceTds: true }).then((r) => {
      expect(r.status).toBe(201);
      return r.body.data.id as string;
    });
    await post(`/api/supplier-payments/${made}/submit`).expect(200);
    await worker.drain();
    const advance = () => get(`/api/supplier-payments/${made}`).expect(200).then((r) => r.body.data);
    expect((await advance()).tdsAmount).toBe(100);

    const bill = await post('/api/purchase-invoices', { warehouseId,
      supplierId, billNo: 'CX/ADV', billDate: '2026-12-16', postingDate: '2026-12-16', applyTds: true,
      items: [{ itemId, uomId, qty: 10, rate: 100 }],
    }).expect(201);
    const billId = bill.body.data.id as string;
    await worker.drain();
    // one with TDS cut is never set against a bill by hand
    expect((await pay({ amount: 0, advanceUses: [{ advanceId: made, purchaseInvoiceId: billId, amount: 1 }] })).status).toBe(400);
    const before = calls.length;
    await post(`/api/purchase-invoices/${billId}/submit`).expect(200);
    await worker.drain();
    const sent = calls.slice(before).find((c) => c.path.startsWith('/purchase-invoices/'));
    expect((sent?.body as { advances?: unknown }).advances).toEqual([
      { paymentErpName: expect.any(String), amount: 1000 },
    ]);
    const inv = () => get(`/api/purchase-invoices/${billId}`).expect(200).then((r) => r.body.data);
    expect((await inv()).paidAmount).toBe(1000);
    expect((await advance()).advanceUsed).toBe(1000);
    await post(`/api/supplier-payments/${made}/cancel`, { reason: 'Test' }).expect(409);

    // cancelling the bill gives the advance back
    await post(`/api/purchase-invoices/${billId}/cancel`, { reason: 'Test' }).expect(200);
    await worker.drain();
    expect((await advance()).advanceUsed).toBe(0);
    await post(`/api/supplier-payments/${made}/cancel`, { reason: 'Test' }).expect(200);
    await worker.drain();
  });

  it('one bill can cover goods from two receipts, and neither receipt can then be cancelled', async () => {
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const poId = po.body.data.id as string;
    const poItemId = po.body.data.items[0].id as string;
    await post(`/api/purchase-orders/${poId}/submit`).expect(200);
    const receive = async (qty: number) => {
      const r = await post('/api/purchase-receipts', {
        supplierId, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-17',
        items: [{ itemId, uomId, qty, rate: 250, poItemId }],
      }).expect(201);
      await post(`/api/purchase-receipts/${r.body.data.id}/submit`).expect(200);
      return { id: r.body.data.id as string, lineId: r.body.data.items[0].id as string };
    };
    const a = await receive(40);
    const b = await receive(60);
    const bill = await post('/api/purchase-invoices', { warehouseId,
      supplierId, billNo: 'MULTI-1', billDate: '2026-12-17', postingDate: '2026-12-17',
      items: [
        { itemId, uomId, qty: 40, rate: 250, prItemId: a.lineId, poItemId },
        { itemId, uomId, qty: 60, rate: 250, prItemId: b.lineId, poItemId },
      ],
    }).expect(201);
    await post(`/api/purchase-invoices/${bill.body.data.id}/submit`).expect(200);
    await post(`/api/purchase-receipts/${a.id}/cancel`, { reason: 'try' }).expect(409);
    await post(`/api/purchase-receipts/${b.id}/cancel`, { reason: 'try' }).expect(409);
    // billing the same goods again is refused
    await post('/api/purchase-invoices', { warehouseId,
      supplierId, billNo: 'MULTI-2', billDate: '2026-12-17', postingDate: '2026-12-17',
      items: [{ itemId, uomId, qty: 1, rate: 250, prItemId: a.lineId }],
    }).expect(400);
  });

  it('one receipt can take goods from two orders; both orders move to RECEIVED and cancel back', async () => {
    const mkOrder = async (qty: number) => {
      const po = await post('/api/purchase-orders', {
        supplierId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty, rate: 100 }],
      }).expect(201);
      await post(`/api/purchase-orders/${po.body.data.id}/submit`).expect(200);
      return { id: po.body.data.id as string, itemLine: po.body.data.items[0].id as string };
    };
    const a = await mkOrder(5);
    const b = await mkOrder(7);
    const pr = await post('/api/purchase-receipts', {
      supplierId, warehouseId, receiptDate: '2026-12-17',
      items: [
        { itemId, uomId, qty: 5, rate: 100, poItemId: a.itemLine },
        { itemId, uomId, qty: 7, rate: 100, poItemId: b.itemLine },
      ],
    }).expect(201);
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
    for (const o of [a, b]) {
      expect((await get(`/api/purchase-orders/${o.id}`).expect(200)).body.data.status).toBe('RECEIVED');
    }
    // an order that already has this receipt cannot be cancelled
    await post(`/api/purchase-orders/${a.id}/cancel`, { reason: 'Changed my mind' }).expect(409);
    await post(`/api/purchase-receipts/${pr.body.data.id}/cancel`, { reason: 'wrong' }).expect(200);
    for (const o of [a, b]) {
      expect((await get(`/api/purchase-orders/${o.id}`).expect(200)).body.data.status).toBe('SUBMITTED');
    }
    // another supplier's order line is refused
    const other = await post('/api/purchase-receipts', {
      supplierId: '00000000-0000-4000-8000-000000000000', warehouseId, receiptDate: '2026-12-17',
      items: [{ itemId, uomId, qty: 1, rate: 100, poItemId: a.itemLine }],
    });
    expect([400, 404, 409]).toContain(other.status);
  });

  it('deleting a draft purchase invoice keeps its bill number free for the real one', async () => {
    const body = {
      supplierId,
      billNo: 'DEL/2026/001',
      billDate: '2026-12-18',
      postingDate: '2026-12-18',
      warehouseId,
      items: [{ itemId, uomId, qty: 1, rate: 100 }],
    };
    const draft = await post('/api/purchase-invoices', body).expect(201);
    const id = draft.body.data.id as string;
    const res = await http().delete(`/api/purchase-invoices/${id}`).set('Authorization', auth).expect(200);
    expect(res.body.data.status).toBe('DELETED');
    expect(calls.some((c) => c.path === `/purchase-invoices/${id}/discard`)).toBe(true);
    const list = await http().get('/api/purchase-invoices').set('Authorization', auth).expect(200);
    expect(list.body.data.some((r: { id: string }) => r.id === id)).toBe(false);
    // The same supplier bill number can be entered again.
    await post('/api/purchase-invoices', body).expect(201);
  });

  it('deletes draft purchase orders and receipts (our system only)', async () => {
    const del = (url: string) => http().delete(url).set('Authorization', auth);
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 2, rate: 100 }],
    }).expect(201);
    expect((await del(`/api/purchase-orders/${po.body.data.id}`).expect(200)).body.data.status).toBe('DELETED');
    const list = await http().get('/api/purchase-orders').set('Authorization', auth).expect(200);
    expect(list.body.data.some((r: { id: string }) => r.id === po.body.data.id)).toBe(false);
    await del(`/api/purchase-orders/${po.body.data.id}`).expect(409);

    const live = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-18', items: [{ itemId, uomId, qty: 1, rate: 100 }],
    }).expect(201);
    await post(`/api/purchase-orders/${live.body.data.id}/submit`).expect(200);
    await del(`/api/purchase-orders/${live.body.data.id}`).expect(409);
  });

  it('counts a bill on the receipt and on its order together, so the same goods cannot be billed twice', async () => {
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const poId = po.body.data.id as string;
    const poItemId = po.body.data.items[0].id as string;
    await post(`/api/purchase-orders/${poId}/submit`).expect(200);
    const pr = await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: poId, warehouseId, receiptDate: '2026-12-16',
      items: [{ itemId, poItemId, uomId, qty: 100, rate: 250, lotNumber: 'LOT-X1' }],
    }).expect(201);
    const prItemId = pr.body.data.items[0].id as string;
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
    const bill = (items: object[], no: string) =>
      post('/api/purchase-invoices', { warehouseId,
        supplierId, billNo: no, billDate: '2026-12-16', postingDate: '2026-12-16', applyTds: false, items,
      });

    // Bill 60 from the receipt (the receipt line alone is named): the order line counts it too.
    const viaReceipt = await bill([{ itemId, prItemId, uomId, qty: 60, rate: 250 }], 'LNK/1').expect(201);
    // Billing the order directly for more than what is left (40) is refused.
    await bill([{ itemId, poItemId, uomId, qty: 50, rate: 250 }], 'LNK/2').expect(400);
    // Billing the remaining 40 straight from the order is refused too: the goods were received on a receipt, so that would count them twice.
    await bill([{ itemId, poItemId, uomId, qty: 40, rate: 250 }], 'LNK/3x').expect(400);
    // The remaining 40 pass when billed from the receipt (the order line counts them too) ...
    const viaOrder = await bill([{ itemId, prItemId, uomId, qty: 40, rate: 250 }], 'LNK/3').expect(201);
    // ... and now the receipt cannot be billed for more than what the order has left (nothing).
    await bill([{ itemId, prItemId, uomId, qty: 1, rate: 250 }], 'LNK/4').expect(400);

    // A billed order cannot be cancelled.
    await post(`/api/purchase-orders/${poId}/cancel`, { reason: 'Changed my mind' }).expect(409);

    // Removing the first draft gives the quantity back on both lines.
    await http().delete(`/api/purchase-invoices/${viaReceipt.body.data.id}`).set('Authorization', auth).expect(200);
    await bill([{ itemId, prItemId, uomId, qty: 60, rate: 250 }], 'LNK/5').expect(201);
    await http().delete(`/api/purchase-invoices/${viaOrder.body.data.id}`).set('Authorization', auth).expect(200);
  });

  it('refuses a second draft return that, with the other drafts, would return more than was received', async () => {
    const po = await post('/api/purchase-orders', {
      supplierId, orderDate: '2026-12-16', items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    const poItemId = po.body.data.items[0].id as string;
    await post(`/api/purchase-orders/${po.body.data.id}/submit`).expect(200);
    const pr = await post('/api/purchase-receipts', {
      supplierId, purchaseOrderId: po.body.data.id, warehouseId, receiptDate: '2026-12-16',
      items: [{ itemId, poItemId, uomId, qty: 100, rate: 250, lotNumber: 'LOT-D1' }],
    }).expect(201);
    const prItemId = pr.body.data.items[0].id as string;
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);
    const ret = (qty: number) =>
      post('/api/purchase-returns', {
        purchaseReceiptId: pr.body.data.id, returnDate: '2026-12-16', items: [{ prItemId, qty }],
      });
    await ret(60).expect(201);
    const second = await ret(60).expect(400);
    expect(second.body.error.message).toMatch(/other draft returns already cover 60/);
    await ret(40).expect(201);
    await ret(1).expect(400);
  });

  it('closes a bill with money, kasar and discount, and takes a rate-difference debit note without returning quantity', async () => {
    const bill = async () => {
      const pi = await post('/api/purchase-invoices', {
        supplierId, warehouseId, postingDate: '2026-12-16', billNo: `KASAR-${Math.random()}`, billDate: '2026-12-16',
        items: [{ itemId, uomId, qty: 10, rate: 2500 }],
      }).expect(201);
      await post(`/api/purchase-invoices/${pi.body.data.id}/submit`).expect(200);
      await worker.drain();
      return (await get(`/api/purchase-invoices/${pi.body.data.id}`).expect(200)).body.data;
    };
    const pi = await bill();
    const piItemId = pi.items[0].id as string;
    const dn = await post('/api/debit-notes', {
      purchaseInvoiceId: pi.id, postingDate: '2026-12-16', rateOnly: true,
      items: [{ piItemId, qty: 10, rate: 100 }],
    }).expect(201);
    expect(dn.body.data).toMatchObject({ rateOnly: true });
    expect(Number((await db.purchaseInvoiceItem.findUniqueOrThrow({ where: { id: piItemId } })).debitedQty)).toBe(0);
    await post(`/api/debit-notes/${dn.body.data.id}/submit`).expect(200);
    await worker.drain();
    expect(calls.filter((c) => c.path.startsWith('/debit-notes/')).at(-1)!.body).toMatchObject({ rateOnly: true });
    const due = Number((await get(`/api/purchase-invoices/${pi.id}`).expect(200)).body.data.outstandingAmount);
    expect(due).toBeLessThan(Number(pi.outstandingAmount));

    const pay = await post('/api/supplier-payments', {
      supplierId, postingDate: '2026-12-16', modeOfPayment: 'Cash', amount: due - 120,
      allocations: [{ purchaseInvoiceId: pi.id, allocatedAmount: due - 120, kasarAmount: 20, discountAmount: 100 }],
    }).expect(201);
    expect(pay.body.data).toMatchObject({ kasarAmount: 20, discountAmount: 100 });
    await post(`/api/supplier-payments/${pay.body.data.id}/submit`).expect(200);
    await worker.drain();
    const outstanding = async () =>
      Number((await get(`/api/purchase-invoices/${pi.id}`).expect(200)).body.data.outstandingAmount);
    expect(await outstanding()).toBe(0);
    await post(`/api/supplier-payments/${pay.body.data.id}/cancel`, { reason: 'Test' }).expect(200);
    await worker.drain();
    expect(await outstanding()).toBe(due);
  });
});
