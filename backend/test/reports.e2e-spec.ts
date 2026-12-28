/**
 * Accounting & GST Reports end-to-end against real PostgreSQL (REQ-RPT-001..003, REQ-GST-001..002).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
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

describe.skipIf(!DB)('Reports & GST (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  let supplierId: string;
  let customerId: string;
  let itemId: string;
  let uomId: string;
  let warehouseId: string;

  // the books' TDS lines, built from the test's own rows the way ERPNext would hold them
  const booksTds = async () => {
    const bills = await db.purchaseInvoice.findMany({ where: { tdsAmount: { gt: 0 } } });
    const cuts = await db.customerPaymentAllocation.findMany({
      where: { tdsAmount: { gt: 0 }, customerPayment: { companyId: booksOf } },
      include: { customerPayment: true },
    });
    return {
      deducted: bills
        .filter((b) => b.companyId === booksOf)
        .map((b) => ({
          ref: b.erpName ?? b.code,
          postingDate: b.postingDate.toISOString().slice(0, 10),
          partyName: 'Books name',
          pan: null,
          section: 'Contractors',
          supplierBillNo: b.billNo,
          taxableValue: Number(b.subtotal),
          tdsAmount: Number(b.tdsAmount),
        })),
      journals: voucherTds,
      receivable: cuts.map((c) => ({
        ref: c.customerPayment.erpName ?? c.customerPayment.code,
        postingDate: c.customerPayment.postingDate.toISOString().slice(0, 10),
        tdsAmount: Number(c.tdsAmount),
      })),
    };
  };
  /** Whose books the stand-in is answering from: set from the call's tenant. */
  let booksOf = '';
  let voucherTds: { ref: string; postingDate: string; tdsAmount: number }[] = [];

  const engine = {
    ready: async () => ({ status: 'ready', checks: {} }),
    request: async (
      _method: string,
      path: string,
      ctx: CallContext,
      body: Record<string, unknown>,
    ) => {
      checkContract(_method, path, body);
      if (path.startsWith('/reports/accounting/tds?')) booksOf = ctx.tenantId!;
      if (path === '/connection')
        return { baseUrl: 'http://erp.test', siteName: 'e2e.localhost', keyHint: '…1234' };
      if (path === '/companies') return { companyRef: body.companyName, status: 'READY' };
      if (path.startsWith('/masters/lists/')) return { erpName: body.name };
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
      if (path.startsWith('/purchase-invoices/')) {
        return {
          erpName: `ACC-PINV-${body.code}`,
          subtotal: 25000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          tdsAmount: 0,
          totalAmount: 25000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0),
        };
      }
      if (path.startsWith('/sales-invoices/')) {
        return {
          erpName: `ACC-SINV-${body.code}`,
          subtotal: 20000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          totalAmount: 20000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0),
        };
      }
      if (path.startsWith('/credit-notes/')) {
        return {
          erpName: `ACC-CN-${body.code}`,
          subtotal: 2000,
          cgstAmount: Number(body.cgstAmount ?? 0),
          sgstAmount: Number(body.sgstAmount ?? 0),
          igstAmount: Number(body.igstAmount ?? 0),
          totalAmount: 2000 + Number(body.cgstAmount ?? 0) + Number(body.sgstAmount ?? 0),
        };
      }
      if (path.startsWith('/reports/accounting/tds?')) return booksTds();
      if (path.startsWith('/reports/accounting/')) {
        return { columns: [{ label: 'Account', fieldname: 'account', fieldtype: 'Link' }], result: [{ account: 'Sales - SKT', credit: 20000 }], documentColumn: null };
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
    await cleanAll();
    await createFirstAdmin(db, ADMIN);
    const res = await http()
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password });
    auth = `Bearer ${res.body.data.accessToken}`;

    await post('/api/companies', COMPANY).expect(201);
    await worker.drain();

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
      addresses: [
        { addressType: 'BILLING', line1: '18 Textile Tower', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true },
      ],
    }).expect(201);
    customerId = cust.body.data.id;
    await worker.drain();

    // Seed stock + PI + SI + CN
    const pr = await post('/api/purchase-receipts', {
      supplierId,
      warehouseId,
      receiptDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-receipts/${pr.body.data.id}/submit`).expect(200);

    const pi = await post('/api/purchase-invoices', { warehouseId,
      supplierId,
      billNo: 'RT/001',
      billDate: '2026-12-16',
      postingDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 100, rate: 250 }],
    }).expect(201);
    await post(`/api/purchase-invoices/${pi.body.data.id}/submit`).expect(200);

    const si = await post('/api/sales-invoices', { warehouseId,
      customerId,
      postingDate: '2026-12-16',
      items: [{ itemId, uomId, qty: 50, rate: 400 }],
    }).expect(201);
    await post(`/api/sales-invoices/${si.body.data.id}/submit`).expect(200);

    const cn = await post('/api/credit-notes', {
      salesInvoiceId: si.body.data.id,
      postingDate: '2026-12-16',
      reason: 'Shade issue',
      items: [{ siItemId: si.body.data.items[0].id, qty: 5 }],
    }).expect(201);
    await post(`/api/credit-notes/${cn.body.data.id}/submit`).expect(200);
    await worker.drain();
  });

  it('returns Purchase/Sales Registers, Party Outstanding, Stock Summary, GSTR-1, GSTR-3B, HSN Summary, and ERPNext Financial Reports', async () => {
    const pReg = await get('/api/reports/purchase-register').expect(200);
    expect(pReg.body.data.summary.grossPurchases).toBe(26250);

    const sReg = await get('/api/reports/sales-register').expect(200);
    expect(sReg.body.data.summary.grossSales).toBe(21000);
    expect(sReg.body.data.summary.creditNotesTotal).toBe(2100);
    expect(sReg.body.data.summary.netSales).toBe(18900);

    const out = await get('/api/reports/party-outstanding').expect(200);
    expect(out.body.data.totalReceivable).toBe(18900);
    expect(out.body.data.totalPayable).toBe(26250);

    // Paging: the cards are added up over every row; a page beyond the last is empty, not an error.
    const first = await get('/api/reports/sales-register?page=1&pageSize=1').expect(200);
    expect(first.body.data.invoices).toHaveLength(1);
    expect(first.body.data.invoicesTotal).toBe(1);
    expect(first.body.data.summary.grossSales).toBe(21000);
    const beyond = await get('/api/reports/sales-register?page=2&pageSize=1').expect(200);
    expect(beyond.body.data.invoices).toHaveLength(0);
    expect(beyond.body.data.invoicesTotal).toBe(1);
    expect(beyond.body.data.summary.netSales).toBe(18900);
    const beyondDue = await get('/api/reports/party-outstanding?page=2&pageSize=1').expect(200);
    expect(beyondDue.body.data.receivables).toHaveLength(0);
    expect(beyondDue.body.data.receivablesCount).toBe(1);
    expect(beyondDue.body.data.totalReceivable).toBe(18900);
    await get('/api/reports/sales-register?pageSize=500').expect(400);

    // everything was invoiced today, so all of it is in the first age bucket
    const ageing = await get('/api/reports/ageing').expect(200);
    expect(ageing.body.data.receivables.totals).toMatchObject({ current: 18900, over90: 0, total: 18900 });
    expect(ageing.body.data.payables.totals).toMatchObject({ current: 26250, over90: 0, total: 26250 });
    // seen from a date 100 days on, the same amounts are over 90 days old
    const later = new Date(Date.now() + 100 * 86_400_000).toISOString().slice(0, 10);
    const old = await get(`/api/reports/ageing?asOn=${later}&partyType=CUSTOMER`).expect(200);
    expect(old.body.data.receivables.totals.over90).toBe(18900);
    expect(old.body.data.payables.rows).toHaveLength(0);

    const tds = await get('/api/reports/tds').expect(200);
    expect(tds.body.data.summary).toEqual({ tdsToDeposit: 0, tdsClaimable: 0 });
    // once a bill carries TDS, it appears with its deposit due date
    const bill = await db.purchaseInvoice.findFirstOrThrow({ where: { status: 'SUBMITTED' } });
    await db.purchaseInvoice.update({ where: { id: bill.id }, data: { tdsAmount: 250, postingDate: new Date('2026-12-16') } });
    const tds2 = await get('/api/reports/tds?fromDate=2026-12-01&toDate=2026-12-31').expect(200);
    expect(tds2.body.data.summary.tdsToDeposit).toBe(250);
    expect(tds2.body.data.deducted[0]).toMatchObject({ tdsAmount: 250, depositDueDate: '2027-01-07' });
    expect(tds2.body.data.bySection[0]).toMatchObject({ bills: 1, tdsAmount: 250 });
    await db.purchaseInvoice.update({ where: { id: bill.id }, data: { tdsAmount: 0 } });
    // TDS a journal voucher put into the payable account has to be deposited too
    voucherTds = [{ ref: 'ACC-JV-9', postingDate: '2026-12-20', tdsAmount: 600 }];
    const tds3 = await get('/api/reports/tds?fromDate=2026-12-01&toDate=2026-12-31').expect(200);
    expect(tds3.body.data.summary.tdsToDeposit).toBe(600);
    expect(tds3.body.data.deducted[0]).toMatchObject({ section: 'Journal voucher', tdsAmount: 600 });
    voucherTds = [];

    const stock = await get('/api/reports/stock-summary').expect(200);
    // 100 received by the receipt, plus the goods of a direct bill (no receipt) that put themselves into stock
    expect(stock.body.data[0].qty).toBe(150);

    const hsn = await get('/api/reports/gst/hsn-summary').expect(200);
    // 50 sold less the 5 on the credit note
    expect(hsn.body.data.outward[0]).toMatchObject({ totalQty: 45, taxableValue: 18000 });
    expect(hsn.body.data.inward[0].taxableValue).toBe(25000);

    const tb = await get('/api/reports/trial-balance').expect(200);
    expect(tb.body.data.result).toHaveLength(1);
    await get('/api/reports/profit-and-loss').expect(200);
    await get('/api/reports/balance-sheet').expect(200);
    await get('/api/reports/general-ledger').expect(200);
  });

  it('general ledger can be limited to one customer by id', async () => {
    await get(`/api/reports/general-ledger?partyType=Customer&partyId=${customerId}`).expect(200);
    await get(`/api/reports/general-ledger?partyType=Supplier&partyId=${supplierId}`).expect(200);
    await get(`/api/reports/general-ledger?partyId=${customerId}`).expect(400);
    await get('/api/reports/general-ledger?partyType=Customer&partyId=00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('builds GSTR-1 from the books, with this app\u2019s numbers', async () => {
    const note = await db.creditNote.findFirstOrThrow({
      where: { status: 'SUBMITTED' },
      include: { salesInvoice: true },
    });
    await db.creditNote.update({ where: { id: note.id }, data: { erpName: 'CN-26-00001' } });
    const doc = (ref: string, over: object = {}) => ({
      ref,
      postingDate: '2026-12-01',
      customerName: 'Meera Garments',
      customerGstin: '24AAACR5055K1ZD',
      isReturn: false,
      isDebitNote: false,
      taxableValue: 2000,
      cgst: 50,
      sgst: 50,
      igst: 0,
      total: 2100,
      ...over,
    });
    vi.spyOn(engine, 'request').mockResolvedValueOnce({
      documents: [
        doc('SINV-26-00001'),
        doc('SINV-26-00002', { customerGstin: null, section: 'B2C (Others)' }),
        doc('CN-26-00001', { isReturn: true, taxableValue: 1000, total: 1050 }),
      ],
      hsnSummary: [{ hsnCode: '5208', uom: 'MTR', totalQty: 20, taxableValue: 2000 }],
      // the stand-in's type is that of its other answers
    } as never);
    const data = (await get('/api/reports/gst/gstr-1').expect(200)).body.data;
    expect(data.b2b).toEqual([expect.objectContaining({ taxableValue: 2000, invoiceValue: 2100 })]);
    expect(data.b2c).toEqual([expect.objectContaining({ section: 'B2C (Others)' })]);
    expect(data.cdnr).toEqual([
      expect.objectContaining({
        code: note.code,
        againstInvoice: note.salesInvoice.code,
        taxableValue: 1000,
        noteValue: 1050,
      }),
    ]);
    expect(data.hsnSummary).toEqual([expect.objectContaining({ totalQty: 20, taxableValue: 2000 })]);
  });

  it('takes GSTR-3B for one month from the books and works out what is left to pay', async () => {
    const request = vi.spyOn(engine, 'request').mockResolvedValueOnce({
      outwardSupplies: { taxableValue: 18000, cgst: 450, sgst: 450, igst: 0 },
      eligibleItc: { cgst: 625, sgst: 625, igst: 0 },
      blockedItc: { cgst: 0, sgst: 0, igst: 0 },
      inwardReverseCharge: { taxableValue: 1000, cgst: 25, sgst: 25, igst: 0 },
      // the stand-in's type is that of its other answers
    } as never);
    const res = await get('/api/reports/gst/gstr-3b?fromDate=2026-12-01&toDate=2026-12-31').expect(
      200,
    );
    expect(request.mock.calls.at(-1)?.[1]).toBe('/reports/accounting/gstr-3b?month=2026-12');
    expect(res.body.data.netTaxPayable.total).toBe(-350);
    expect(res.body.data.reverseChargePayableInCash).toBe(50);
    await get('/api/reports/gst/gstr-3b?fromDate=2026-04-01&toDate=2027-03-31').expect(400);
  });

  it('HSN and TDS show only the selected company\u2019s lines', async () => {
    const first = await db.company.findFirstOrThrow();
    const invoice = await db.salesInvoice.findFirstOrThrow({ where: { status: 'SUBMITTED' } });
    const pay = await post('/api/customer-payments', {
      customerId,
      postingDate: '2026-12-16',
      modeOfPayment: 'Cash',
      amount: 1000,
      allocations: [{ salesInvoiceId: invoice.id, allocatedAmount: 1000 }],
    }).expect(201);
    await post(`/api/customer-payments/${pay.body.data.id}/submit`).expect(200);
    await db.customerPaymentAllocation.updateMany({ data: { tdsAmount: 10 } });
    const other = await post('/api/companies', {
      ...COMPANY,
      name: 'Another',
      abbreviation: 'ANO',
      gstin: '24AAPFU0939F2Z0',
    }).expect(201);

    const as = (id: string, url: string) => get(url).set('X-Company-Id', id).expect(200);
    const mine = (await as(first.id, '/api/reports/tds')).body.data;
    expect(mine.byCustomers).toHaveLength(1);

    const theirs = other.body.data.id as string;
    await db.company.update({ where: { id: theirs }, data: { accountingReadyAt: new Date() } });
    const hsn = (await as(theirs, '/api/reports/gst/hsn-summary')).body.data;
    expect(hsn).toEqual({ outward: [], inward: [] });
    expect((await as(theirs, '/api/reports/tds')).body.data.byCustomers).toEqual([]);
  });

  it('lists the documents the books do not have, only for the selected company', async () => {
    const clean = (await get('/api/reports/unsynced').expect(200)).body.data;
    expect(clean).toMatchObject({ total: 0, documents: [] });

    const bill = await db.purchaseInvoice.findFirstOrThrow({ where: { status: 'SUBMITTED' } });
    await db.purchaseInvoice.update({ where: { id: bill.id }, data: { syncStatus: 'FAILED' } });
    const invoice = await db.salesInvoice.findFirstOrThrow({ where: { status: 'SUBMITTED' } });
    await db.salesInvoice.update({ where: { id: invoice.id }, data: { syncStatus: 'PENDING' } });
    const two = (await get('/api/reports/unsynced').expect(200)).body.data;
    expect(two).toMatchObject({ total: 2, failed: 1, waiting: 1 });
    expect(two.documents[0]).toEqual({
      type: 'Purchase bill',
      side: 'purchase',
      code: bill.code,
      failed: true,
    });

    const other = await post('/api/companies', {
      ...COMPANY,
      name: 'Another',
      abbreviation: 'ANO',
      gstin: '24AAPFU0939F2Z0',
    }).expect(201);
    const theirs = await get('/api/reports/unsynced')
      .set('X-Company-Id', other.body.data.id as string)
      .expect(200);
    expect(theirs.body.data.total).toBe(0);
  });

  it('puts this app\u2019s document number beside the one the books use', async () => {
    const bill = await db.purchaseInvoice.findFirstOrThrow({ where: { status: 'SUBMITTED' } });
    await db.purchaseInvoice.update({ where: { id: bill.id }, data: { erpName: 'PINV-26-00014' } });
    vi.spyOn(engine, 'request').mockResolvedValueOnce({
      columns: [
        { fieldname: 'voucher_no', label: 'Voucher', fieldtype: 'Data' },
        { fieldname: 'amount', label: 'Amount', fieldtype: 'Currency' },
      ],
      result: [{ voucher_no: 'PINV-26-00014', amount: 26250 }, { voucher_no: 'Total', amount: 26250 }],
      documentColumn: 'voucher_no',
      // the stand-in's type is that of its other answers
    } as never);
    const data = (await get('/api/reports/erp/purchase-register').expect(200)).body.data;
    expect(data.columns.map((c: { fieldname: string }) => c.fieldname)).toEqual([
      'voucher_no',
      'app_code',
      'amount',
    ]);
    expect(data.result[0]).toMatchObject({ app_code: bill.code });
    expect(data.result[1]).toEqual({ voucher_no: 'Total', amount: 26250, app_code: '' });
    expect(data.documentColumn).toBeUndefined();
  });
});
