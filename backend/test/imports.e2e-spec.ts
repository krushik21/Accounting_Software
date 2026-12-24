/**
 * Bulk import from a spreadsheet, against a real PostgreSQL.
 * The Wrapper is replaced by a recorder; the worker is driven with drain(). Needs TEST_DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { HttpStatus, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import ExcelJS from 'exceljs';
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

describe.skipIf(!DB)('Bulk import (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  let downOn: string | undefined;
  let customerGroupId: string;
  let territoryId: string;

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
      if (downOn && path.startsWith(downOn)) {
        throw new AppError(
          ErrorCode.ACCOUNTING_ENGINE_ERROR,
          'unreachable',
          HttpStatus.BAD_GATEWAY,
          true,
        );
      }
      if (path === '/companies') return { companyRef: body.companyName, status: 'READY' };
      if (path.startsWith('/masters/lists/')) return { erpName: body.name };
      if (path.startsWith('/masters/payment-terms/')) return { erpName: body.name };
      if (path === '/masters/settings') return { applied: true };
      if (path.includes('/bank-accounts/')) {
        return { erpBankAccount: `${body.accountHolderName} - ${body.bankName}` };
      }
      if (path.startsWith('/customers/')) {
        const addresses = (body.addresses as { ref: string; addressType: string }[]) ?? [];
        const contacts = (body.contacts as { ref: string; firstName: string; lastName?: string }[]) ?? [];
        return {
          erpName: body.name,
          addresses: addresses.map((a, idx) => ({
            ref: a.ref,
            erpName: `${body.name}-${a.addressType === 'BILLING' ? 'Billing' : 'Shipping'}-${idx}`,
          })),
          contacts: contacts.map((c) => ({
            ref: c.ref,
            erpName: `${c.firstName}${c.lastName ? ' ' + c.lastName : ''}-${body.name}`,
          })),
        };
      }
      return {};
    },
  };

  const http = () => request(app.getHttpServer());
  const post = (url: string, body: object = {}) =>
    http().post(url).set('Authorization', auth).send(body);
  const put = (url: string, body: object) =>
    http().put(url).set('Authorization', auth).send(body);
  const get = (url: string) => http().get(url).set('Authorization', auth);

  async function cleanCustomers() {
    await db.syncJob.deleteMany();
    await db.customerBankAccount.deleteMany();
    await db.customerContact.deleteMany();
    await db.customerAddress.deleteMany();
    await db.customer.deleteMany();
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
    await cleanCustomers();
    await db?.companySettings.deleteMany();
    await db?.paymentTermsTemplate.deleteMany();
    await db?.masterListEntry.deleteMany();
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    calls.length = 0;
    await cleanCustomers();
    await db.companySettings.deleteMany();
    await db.companyBankAccount.deleteMany();
    await db.paymentTermsTemplate.deleteMany();
    await db.masterListEntry.deleteMany();
    await db.company.deleteMany();
    await db.refreshSession.deleteMany();
    await db.user.deleteMany();
    await createFirstAdmin(db, ADMIN);
    const res = await http()
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password });
    auth = `Bearer ${res.body.data.accessToken}`;
    downOn = undefined;

    await post('/api/companies', COMPANY).expect(201);
    await worker.drain();

    const cg = await post('/api/masters/lists/CUSTOMER_GROUP', { name: 'Wholesale' }).expect(201);
    customerGroupId = cg.body.data.id;
    const tr = await post('/api/masters/lists/TERRITORY', { name: 'Gujarat' }).expect(201);
    territoryId = tr.body.data.id;
    await worker.drain();

    await put('/api/masters/settings', {
      defaultCustomerGroupId: customerGroupId,
      defaultTerritoryId: territoryId,
    }).expect(200);
    await worker.drain();
  });

  const HEAD = 'Name *,GSTIN,Address line 1 *,City *,State *,PIN code *,Contact name,Mobile';
  const good = 'Meera Garments,24AAACR5055K1ZD,18 Textile Tower,Surat,Gujarat,395002,Ramesh Shah,9876543210';
  const bad = 'Kavya Fashions,,12 Ring Road,Surat,Narnia,39,,';
  const upload = (kind: string, save: boolean, rows: string[]) =>
    http()
      .post(`/api/imports/${kind}?save=${save}`)
      .set('Authorization', auth)
      .attach('file', Buffer.from([HEAD, ...rows].join('\n')), 'customers.csv');

  it('checks every row without keeping anything', async () => {
    const res = await upload('customers', false, [good, bad, good]).expect(201);
    expect(res.body.data).toMatchObject({ saved: false, total: 3, ok: 1, failed: 2 });
    expect(res.body.data.rows[1].errors.join(' ')).toContain('Narnia');
    expect(res.body.data.rows[2].errors[0]).toContain('earlier row');
    expect(await db.customer.count()).toBe(0);
    expect(await db.syncJob.count({ where: { entityType: { contains: 'ustomer' } } })).toBe(0);
  });

  it('saves the good rows, sends them to accounting, and refuses them a second time', async () => {
    const res = await upload('customers', true, [good, bad]).expect(201);
    expect(res.body.data).toMatchObject({ saved: true, ok: 1, failed: 1 });
    const saved = await db.customer.findMany({ include: { addresses: true, contacts: true } });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: 'Meera Garments',
      code: 'CUST-0001',
      gstCategory: 'REGISTERED_REGULAR',
      pan: 'AAACR5055K',
      customerGroupId,
      territoryId,
    });
    expect(saved[0]!.addresses[0]).toMatchObject({ stateCode: '24', gstin: '24AAACR5055K1ZD' });
    expect(saved[0]!.contacts[0]).toMatchObject({ firstName: 'Ramesh', lastName: 'Shah' });
    await worker.drain();
    expect(calls.some((c) => c.path.startsWith('/customers/'))).toBe(true);

    const again = await upload('customers', true, [good]).expect(201);
    expect(again.body.data).toMatchObject({ ok: 0, failed: 1 });
    expect(again.body.data.rows[0].errors[0]).toContain('already exists');
  });

  it('gives a sample Excel file that can be filled and read back', async () => {
    const res = await get('/api/imports/customers/template')
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body);
    expect(book.worksheets.map((w) => w.name)).toEqual(['Data', 'Help', 'Allowed values']);
    const sheet = book.getWorksheet('Data')!;
    const headers = (sheet.getRow(1).values as string[]).slice(1);
    const row: Record<string, string> = {
      'Name *': 'Neel Fabrics',
      'Address line 1 *': '5 Market Road',
      'City *': 'Surat',
      'State *': '24',
      'PIN code *': '395003',
    };
    sheet.addRow(headers.map((h) => row[h] ?? ''));
    const filled = Buffer.from(await book.xlsx.writeBuffer());
    const read = await http()
      .post('/api/imports/customers?save=false')
      .set('Authorization', auth)
      .attach('file', filled, 'customers.xlsx')
      .expect(201);
    expect(read.body.data).toMatchObject({ total: 1, ok: 1 });
  });

  it('checks suppliers and items by their own rules, and refuses a file without the columns', async () => {
    const noColumn = await upload('suppliers', false, [good]).expect(400);
    expect(noColumn.body.error.message).toContain('Missing column: Supplier group');
    const sup = await http()
      .post('/api/imports/suppliers?save=false')
      .set('Authorization', auth)
      .attach(
        'file',
        Buffer.from(`${HEAD},Supplier group\n${good},Nobody`),
        'suppliers.csv',
      )
      .expect(201);
    expect(sup.body.data.rows[0].errors.join(' ')).toContain('"Nobody" is not in your list');
    const items = await upload('items', false, [good]).expect(400);
    expect(items.body.error.message).toContain('Missing column');
  });

  it('imports items with their unit, group and HSN code, once', async () => {
    const group = await db.masterListEntry.create({
      data: { companyId: (await db.company.findFirstOrThrow()).id, listType: 'ITEM_GROUP', name: 'Fabric', erpName: 'Fabric', syncStatus: 'SUCCESS' },
    });
    await db.masterListEntry.create({
      data: { companyId: group.companyId, listType: 'UOM', name: 'Meter', erpName: 'Meter', syncStatus: 'SUCCESS' },
    });
    const hsn = await db.hsnCode.create({
      data: { code: '520899', description: 'Cotton fabric', kind: 'GOODS', rates: { create: { gstRate: 5, gstTreatment: 'TAXABLE', validFrom: new Date('2026-04-01') } } },
    });
    const file = Buffer.from(
      'Item name,Item group,Unit,HSN code,Selling rate\nGrey cloth,Fabric,Meter,520899,120\nBlue cloth,Fabric,Meter,999999,',
    );
    const send = () =>
      http()
        .post('/api/imports/items?save=true')
        .set('Authorization', auth)
        .attach('file', file, 'items.csv')
        .expect(201);
    const first = await send();
    expect(first.body.data).toMatchObject({ ok: 1, failed: 1 });
    expect(first.body.data.rows[1].errors[0]).toContain('HSN code "999999"');
    expect(await db.item.count()).toBe(1);
    expect((await send()).body.data.rows[0].errors[0]).toContain('already exists');
    await db.syncJob.deleteMany();
    await db.item.deleteMany();
    await db.hsnCode.delete({ where: { id: hsn.id } });
  });

  it('brings over unpaid bills, stock and opening balances, once, and keeps them out of the registers', async () => {
    await upload('customers', true, [good]).expect(201);
    await db.customer.updateMany({ data: { erpName: 'Meera Garments', syncStatus: 'SUCCESS' } });
    const file = Buffer.from(
      'Customer,Bill number,Bill date,Due date,Unpaid amount\nMeera Garments,OLD-1,10-02-2026,12-03-2026,"40,000"\nNobody,OLD-2,10-02-2026,,5\nMeera Garments,OLD-3,31-02-2026,,5',
    );
    const send = (save: boolean) =>
      http()
        .post(`/api/imports/opening-receivables?save=${save}`)
        .set('Authorization', auth)
        .attach('file', file, 'bills.csv')
        .expect(201);
    const checked = await send(false);
    expect(checked.body.data).toMatchObject({ ok: 1, failed: 2 });
    expect(checked.body.data.rows[1].errors[0]).toContain('not added yet');
    expect(checked.body.data.rows[2].errors[0]).toContain('not a date');
    expect(await db.salesInvoice.count()).toBe(0);

    expect((await send(true)).body.data).toMatchObject({ ok: 1 });
    expect((await send(true)).body.data.rows[0].errors[0]).toContain('already entered');
    await worker.drain();
    const sent = calls.find((c) => c.path.startsWith('/sales-invoices/'));
    expect(sent?.body).toMatchObject({
      postingDate: '2026-02-10',
      items: [],
      opening: { amount: 40000, dueDate: '2026-03-12', reference: 'OLD-1' },
    });

    await post('/api/opening/cash-bank', { amount: 20000, asOnDate: '2026-04-01' }).expect(201);
    await post('/api/opening/cash-bank', { amount: 5, asOnDate: '2026-04-01' }).expect(409);
    await post('/api/opening/cash-bank', { amount: -5, asOnDate: '2026-04-01' }).expect(400);
    await worker.drain();
    expect(calls.some((c) => c.path.startsWith('/opening-balances/'))).toBe(true);

    const all = (await get('/api/opening').expect(200)).body.data;
    expect(all.receivables).toEqual([expect.objectContaining({ billNo: 'OLD-1', outstanding: 40000 })]);
    expect(all.cashBank).toEqual([expect.objectContaining({ account: 'Cash', amount: 20000 })]);
    await post(`/api/opening/cash-bank/${all.cashBank[0].id}/cancel`, {}).expect(200);
    expect((await get('/api/opening').expect(200)).body.data.cashBank).toEqual([]);

    const register = await get('/api/reports/sales-register').expect(200);
    expect(register.body.data.summary.invoiceCount).toBe(0);

    // a wrong opening bill can still be cancelled on a later day
    await db.salesInvoice.updateMany({ data: { createdAt: new Date('2026-01-01') } });
    await post(`/api/sales-invoices/${all.receivables[0].id}/cancel`, { reason: 'Wrong amount' }).expect((r) => {
      if (r.status >= 300) throw new Error(JSON.stringify(r.body));
    });
    expect((await get('/api/opening').expect(200)).body.data.receivables).toEqual([]);


    // stock: the quantity stays here, only the value goes to accounting
    const item = await db.item.findFirst({ where: { itemType: 'GOODS', trackLots: false } });
    const warehouse = await db.masterListEntry.findFirst({ where: { listType: 'WAREHOUSE' } });
    const hsn = await db.hsnCode.upsert({
      where: { code: '520898' },
      update: {},
      create: { code: '520898', description: 'Cotton fabric', kind: 'GOODS' },
    });
    const { id: companyId } = await db.company.findFirstOrThrow();
    const list = async (listType: 'ITEM_GROUP' | 'UOM' | 'WAREHOUSE', name: string) =>
      db.masterListEntry.create({ data: { companyId, listType, name } });
    const made =
      item ??
      (await db.item.create({
        data: {
          companyId,
          itemCode: 'OS-ITEM',
          itemName: 'Opening cloth',
          itemType: 'GOODS',
          itemGroupId: (await list('ITEM_GROUP', 'OS group')).id,
          stockUomId: (await list('UOM', 'OS unit')).id,
          hsnCodeId: hsn.id,
        },
      }));
    const place = warehouse ?? (await list('WAREHOUSE', 'OS godown'));
    const line = { itemId: made.id, warehouseId: place.id, qty: 500, rate: 100, asOnDate: '2026-04-01' };
    await post('/api/opening/stock', line).expect(201);
    await post('/api/opening/stock', line).expect(409);
    await worker.drain();
    expect(calls.filter((c) => c.path.startsWith('/opening-balances/')).at(-1)?.body).toMatchObject({
      stock: true,
      amount: 50000,
    });
    const inStock = async () =>
      Number((await db.stockLedgerEntry.aggregate({ where: { itemId: made.id }, _sum: { qtyDelta: true } }))._sum.qtyDelta);
    expect(await inStock()).toBe(500);
    const [entry] = (await get('/api/opening').expect(200)).body.data.stock;
    await post(`/api/opening/stock/${entry.id}/cancel`, {}).expect(200);
    expect(await inStock()).toBe(0);
    await db.syncJob.deleteMany();
    await db.openingBalance.deleteMany();
    await db.salesInvoice.deleteMany();
    await db.openingStock.deleteMany();
    await db.stockLedgerEntry.deleteMany();
    await db.item.deleteMany();
  });
});
