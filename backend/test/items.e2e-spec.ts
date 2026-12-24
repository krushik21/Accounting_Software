/**
 * Items end-to-end against a real PostgreSQL (REQ-ITM-001..010; ADR-007 outbox, ADR-017 non-stock).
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
const GARMENT_RATES = [
  { validFrom: '2025-09-22', minNetRate: 0, maxNetRate: 2500, gstRate: 5, gstTreatment: 'TAXABLE' },
  { validFrom: '2025-09-22', minNetRate: 2500.01, gstRate: 18, gstTreatment: 'TAXABLE' },
];

interface Call {
  method: string;
  path: string;
  ctx: CallContext;
  body: Record<string, unknown>;
}

describe.skipIf(!DB)('Items (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  let downOn: string | undefined;
  const ids: Record<string, string> = {};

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
      if (downOn && path.startsWith(downOn))
        throw new AppError(
          ErrorCode.ACCOUNTING_ENGINE_ERROR,
          'unreachable',
          HttpStatus.BAD_GATEWAY,
          true,
        );
      if (path === '/companies') return { companyRef: body.companyName, status: 'READY' };
      if (path.startsWith('/masters/lists/')) return { erpName: body.name };
      if (path.startsWith('/item-attributes/'))
        return { erpName: body.isNumeric || (body.values as unknown[]).length ? body.name : null };
      if (path.startsWith('/items/')) return { erpName: body.itemCode };
      if (path.startsWith('/hsn-codes?'))
        return path.includes('start=0&')
          ? {
              codes: [
                { code: '52', description: 'Cotton' },
                { code: '520812', description: 'Plain weave, of cotton' },
                { code: '620520', description: 'Of cotton' },
              ],
              next: 500,
            }
          : {
              codes: [
                { code: '620530', description: 'Of synthetic fibres' },
                { code: '996511', description: 'Road transport services of goods' },
              ],
              next: null,
            };
      return {};
    },
  };
  const http = () => request(app.getHttpServer());
  const post = (url: string, body: object = {}) =>
    http().post(url).set('Authorization', auth).send(body);
  const patch = (url: string, body: object) =>
    http().patch(url).set('Authorization', auth).send(body);
  const get = (url: string) => http().get(url).set('Authorization', auth);
  const itemCalls = () => calls.filter((c) => c.path.startsWith('/items/'));

  async function cleanItems() {
    await db.syncJob.deleteMany();
    await db.itemAttributeLink.deleteMany();
    await db.itemUnit.deleteMany();
    await db.item.updateMany({ data: { variantOfId: null } });
    await db.item.deleteMany();
    await db.itemAttributeValue.deleteMany();
    await db.itemAttribute.deleteMany();
    await db.hsnTaxRate.deleteMany();
    await db.hsnCode.deleteMany();
    await db.hsnCatalogEntry.deleteMany();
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
    // Leave no rows behind: other e2e files delete companies and list entries, which these rows reference.
    await cleanItems();
    await db?.companySettings.deleteMany();
    await db?.masterListEntry.deleteMany();
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    await cleanItems();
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
    for (const [type, name, whole] of [
      ['ITEM_GROUP', 'Fabric', false],
      ['ITEM_GROUP', 'Garments', false],
      ['ITEM_GROUP', 'Services', false],
      ['UOM', 'Meter', false],
      ['UOM', 'Piece', true],
      ['UOM', 'Roll', true],
      ['UOM', 'Box', true],
      ['UOM', 'Nos', true],
    ] as const) {
      const r = await post(
        `/api/masters/lists/${type}`,
        type === 'UOM' ? { name, wholeNumberOnly: whole } : { name },
      ).expect(201);
      ids[name] = r.body.data.id;
    }
    ids.fabricHsn = (
      await post('/api/hsn-codes', {
        code: '520812',
        description: 'Woven fabrics of cotton, plain weave',
        rates: [{ validFrom: '2025-09-22', gstRate: 5, gstTreatment: 'TAXABLE' }],
      }).expect(201)
    ).body.data.id;
    ids.shirtHsn = (
      await post('/api/hsn-codes', {
        code: '620520',
        description: 'Shirts of cotton',
        rates: GARMENT_RATES,
      }).expect(201)
    ).body.data.id;
    ids.freightSac = (
      await post('/api/hsn-codes', {
        code: '996511',
        description: 'Road transport of goods',
        rates: [{ validFrom: '2025-09-22', gstRate: 18, gstTreatment: 'TAXABLE' }],
      }).expect(201)
    ).body.data.id;
    await worker.drain();
    calls.length = 0;
  });

  const poplin = () => ({
    itemCode: 'poplin-58',
    itemName: 'Cotton Poplin 58in',
    itemType: 'GOODS',
    itemGroupId: ids.Fabric,
    stockUomId: ids.Meter,
    hsnCodeId: ids.fabricHsn,
    units: [{ uomId: ids.Roll, isVariable: true }],
    standardSellingRate: 120,
    standardBuyingRate: 85.5,
    trackLots: true,
  });

  async function mainShirt() {
    await post('/api/item-attributes/defaults').expect(200);
    const attrs = (await get('/api/item-attributes').expect(200)).body.data as {
      id: string;
      name: string;
    }[];
    const colour = attrs.find((a) => a.name === 'Colour')!.id;
    const size = attrs.find((a) => a.name === 'Size')!.id;
    await patch(`/api/item-attributes/${colour}`, {
      addValues: [
        { value: 'Red', abbreviation: 'red' },
        { value: 'Blue', abbreviation: 'BLU' },
      ],
    }).expect(200);
    await patch(`/api/item-attributes/${size}`, {
      addValues: [
        { value: 'M', abbreviation: 'M' },
        { value: 'L', abbreviation: 'L' },
      ],
    }).expect(200);
    const main = await post('/api/items', {
      itemCode: 'SHIRT-CTN',
      itemName: 'Cotton Shirt',
      itemType: 'GOODS',
      itemGroupId: ids.Garments,
      stockUomId: ids.Piece,
      hsnCodeId: ids.shirtHsn,
      attributeIds: [colour, size],
      units: [{ uomId: ids.Box, conversionFactor: 10 }],
      standardSellingRate: 899,
    }).expect(201);
    return { colour, size, main: main.body.data };
  }

  describe('REQ-ITM-003 options', () => {
    it('Colour, Size, Design ready to use (safe to repeat); options without values wait for values', async () => {
      const first = await post('/api/item-attributes/defaults').expect(200);
      expect(first.body.data.map((a: { name: string }) => a.name)).toEqual([
        'Colour',
        'Design',
        'Size',
      ]);
      await post('/api/item-attributes/defaults').expect(200);
      expect(await db.itemAttribute.count()).toBe(3);
      await worker.drain();
      const colour = (await get('/api/item-attributes').expect(200)).body.data[0];
      expect(colour).toMatchObject({ syncStatus: 'SUCCESS', erpName: null });
    });

    it('values with short forms, numeric ranges, duplicates and rename rules', async () => {
      const bad = await post('/api/item-attributes', {
        name: 'Colour',
        values: [
          { value: 'Red', abbreviation: 'R' },
          { value: 'Rose', abbreviation: 'R' },
        ],
      }).expect(400);
      expect(bad.body.error.details[0].issue).toContain('short form "R" appears twice');
      const width = await post('/api/item-attributes', {
        name: 'Width',
        isNumeric: true,
        fromRange: 44,
        toRange: 60,
        increment: 2,
      }).expect(201);
      expect(width.body.data).toMatchObject({ isNumeric: true, syncStatus: 'PENDING' });
      await post('/api/item-attributes', {
        name: 'Width',
        isNumeric: true,
        fromRange: 1,
        toRange: 2,
        increment: 1,
      }).expect(409);
      await post('/api/item-attributes', { name: 'GSM', isNumeric: true, fromRange: 100 }).expect(
        400,
      );
      await worker.drain();
      expect(
        calls.find((c) => c.path === `/item-attributes/${width.body.data.id}`)?.body,
      ).toMatchObject({
        name: 'Width',
        isNumeric: true,
        fromRange: 44,
        toRange: 60,
        increment: 2,
      });
    });
  });

  describe('REQ-ITM-006 HSN / SAC codes', () => {
    it('6 or 8 digits; SAC is a service code; overlapping bands refused; rates today', async () => {
      await post('/api/hsn-codes', { code: '5208', description: 'Short' }).expect(400);
      const h = (await get(`/api/hsn-codes/${ids.shirtHsn}`).expect(200)).body.data;
      expect(h).toMatchObject({ kind: 'GOODS', itemCount: 0 });
      expect(h.ratesToday.map((r: { gstRate: number }) => r.gstRate)).toEqual([5, 18]);
      expect((await get(`/api/hsn-codes/${ids.freightSac}`).expect(200)).body.data.kind).toBe(
        'SERVICE',
      );
      const overlap = await post(`/api/hsn-codes/${ids.shirtHsn}/rates`, {
        validFrom: '2025-09-22',
        minNetRate: 2000,
        maxNetRate: 3000,
        gstRate: 18,
        gstTreatment: 'TAXABLE',
      }).expect(400);
      expect(overlap.body.error.details[0].issue).toContain('overlaps');
      await post(`/api/hsn-codes/${ids.shirtHsn}/rates`, {
        validFrom: '2026-04-01',
        gstRate: 0,
        gstTreatment: 'TAXABLE',
      }).expect(400);
    });

    it('REQ-ITM-011: shared list imported from accounting in pages (safe to repeat), searched, used when adding a code', async () => {
      const r = await post('/api/hsn-catalog/import').expect(200);
      expect(r.body.data).toEqual({ total: 5, added: 5, updated: 0 });
      expect(calls.map((c) => c.path)).toEqual([
        '/hsn-codes?start=0&limit=500',
        '/hsn-codes?start=500&limit=500',
      ]);
      expect((await post('/api/hsn-catalog/import').expect(200)).body.data).toEqual({
        total: 5,
        added: 0,
        updated: 0,
      });
      const byDigits = (await get('/api/hsn-catalog?search=6205').expect(200)).body.data;
      expect(byDigits.codes.map((c: { code: string }) => c.code)).toEqual(['620520', '620530']);
      const byWords = (await get('/api/hsn-catalog?search=COTTON').expect(200)).body.data;
      expect(byWords.codes).toEqual([
        { code: '52', description: 'Cotton', kind: 'GOODS', usableOnItems: false },
        {
          code: '520812',
          description: 'Plain weave, of cotton',
          kind: 'GOODS',
          usableOnItems: true,
        },
        { code: '620520', description: 'Of cotton', kind: 'GOODS', usableOnItems: true },
      ]);
      expect((await get('/api/hsn-catalog?kind=SERVICE').expect(200)).body.data.total).toBe(1);
      const h = await post('/api/hsn-codes', {
        code: '620530',
        rates: [{ validFrom: '2025-09-22', gstRate: 5, gstTreatment: 'TAXABLE' }],
      }).expect(201);
      expect(h.body.data.description).toBe('Of synthetic fibres');
      const missing = await post('/api/hsn-codes', { code: '620599', description: 'Typed' }).expect(
        400,
      );
      expect(missing.body.error.details[0].issue).toContain('not in the official HSN/SAC list');
    });

    it('before the shared list is imported, a typed code needs a description', async () => {
      const r = await post('/api/hsn-codes', { code: '540233' }).expect(400);
      expect(r.body.error.details[0].field).toBe('description');
    });

    it('a new rate row sends every item with the code again, with all its rows', async () => {
      const { main } = await mainShirt();
      await worker.drain();
      calls.length = 0;
      await post(`/api/hsn-codes/${ids.shirtHsn}/rates`, {
        validFrom: '2027-04-01',
        maxNetRate: 2500,
        gstRate: 5,
        gstTreatment: 'TAXABLE',
      }).expect(201);
      await worker.drain();
      const sent = itemCalls().find((c) => c.path === `/items/${main.id}`)!;
      expect(sent.body.taxes).toHaveLength(3);
      expect((sent.body.taxes as { validFrom: string }[]).at(-1)!.validFrom).toBe('2027-04-01');
    });
  });

  describe('REQ-ITM-001, 005, 007, 008, 010 goods items', () => {
    it('saved at once, sent as a non-stock item with HSN and GST rows; units, prices and lots stay here', async () => {
      const r = await post('/api/items', poplin()).expect(201);
      expect(r.body.data).toMatchObject({
        itemCode: 'POPLIN-58',
        kind: 'PLAIN',
        stockUom: { name: 'Meter' },
        units: [{ name: 'Roll', isVariable: true, conversionFactor: null }],
        standardSellingRate: 120,
        standardBuyingRate: 85.5,
        trackLots: true,
        syncStatus: 'PENDING',
        gstToday: [{ gstRate: 5 }],
      });
      await worker.drain();
      const call = itemCalls()[0];
      expect(call).toMatchObject({ method: 'PUT', path: `/items/${r.body.data.id}` });
      expect(call.body).toMatchObject({
        itemCode: 'POPLIN-58',
        itemGroup: 'Fabric',
        stockUom: 'Meter',
        hsnCode: '520812',
        itemType: 'GOODS',
        hasVariants: false,
        variantOf: null,
        taxes: [
          {
            validFrom: '2025-09-22',
            minNetRate: 0,
            maxNetRate: null,
            gstRate: 5,
            gstTreatment: 'TAXABLE',
          },
        ],
      });
      expect(call.body).not.toHaveProperty('standardSellingRate');
      expect(call.body).not.toHaveProperty('units');
      const g = await get(`/api/items/${r.body.data.id}`).expect(200);
      expect(g.body.data).toMatchObject({ syncStatus: 'SUCCESS', erpName: 'POPLIN-58' });
    });

    it('validation: code format, duplicates, goods need a unit and an HSN code, units', async () => {
      await post('/api/items', { ...poplin(), itemCode: 'BAD CODE' }).expect(400);
      await post('/api/items', poplin()).expect(201);
      const dup = await post('/api/items', poplin()).expect(409);
      expect(dup.body.error.code).toBe('DUPLICATE');
      const noUnit = await post('/api/items', {
        ...poplin(),
        itemCode: 'X1',
        stockUomId: undefined,
      }).expect(400);
      expect(noUnit.body.error.details[0].field).toBe('stockUomId');
      const sac = await post('/api/items', {
        ...poplin(),
        itemCode: 'X2',
        hsnCodeId: ids.freightSac,
      }).expect(400);
      expect(sac.body.error.details[0].issue).toContain('goods need an HSN code');
      await post('/api/items', {
        ...poplin(),
        itemCode: 'X3',
        units: [{ uomId: ids.Roll }],
      }).expect(400);
      await post('/api/items', {
        ...poplin(),
        itemCode: 'X4',
        units: [{ uomId: ids.Meter, conversionFactor: 1 }],
      }).expect(400);
    });

    it('REQ-ITM-009: key fields lock once used; name, prices and HSN stay editable; disable/enable', async () => {
      const id = (await post('/api/items', poplin()).expect(201)).body.data.id;
      await patch(`/api/items/${id}`, { stockUomId: ids.Piece, units: [] }).expect(200);
      await db.item.update({ where: { id }, data: { isUsed: true } });
      const locked = await patch(`/api/items/${id}`, { stockUomId: ids.Meter }).expect(409);
      expect(locked.body.error.message).toContain('stockUomId cannot change');
      await patch(`/api/items/${id}`, { trackLots: false }).expect(409);
      const ok = await patch(`/api/items/${id}`, {
        itemName: 'Poplin 58"',
        standardSellingRate: 125,
      }).expect(400);
      expect(ok.body.error.code).toBe('VALIDATION_FAILED'); // " is not allowed in names
      await patch(`/api/items/${id}`, {
        itemName: 'Poplin 58 inch',
        standardSellingRate: 125,
      }).expect(200);
      const d = await post(`/api/items/${id}/disable`).expect(200);
      expect(d.body.data.isActive).toBe(false);
      await post(`/api/items/${id}/enable`).expect(200);
    });

    it('accounting down → RETRY_REQUIRED, then retry-sync succeeds', async () => {
      downOn = '/items/';
      const id = (await post('/api/items', poplin()).expect(201)).body.data.id;
      await worker.drain();
      expect((await get(`/api/items/${id}`).expect(200)).body.data.syncStatus).toBe(
        'RETRY_REQUIRED',
      );
      downOn = undefined;
      await post(`/api/items/${id}/retry-sync`).expect(200);
      await worker.drain();
      expect((await get(`/api/items/${id}`).expect(200)).body.data.syncStatus).toBe('SUCCESS');
      await post(`/api/items/${id}/retry-sync`).expect(409);
    });
  });

  describe('REQ-ITM-002 service items', () => {
    it('SAC code, unit defaults to Nos, no variants or lots', async () => {
      const r = await post('/api/items', {
        itemCode: 'FREIGHT',
        itemName: 'Freight',
        itemType: 'SERVICE',
        itemGroupId: ids.Services,
        hsnCodeId: ids.freightSac,
      }).expect(201);
      expect(r.body.data).toMatchObject({
        itemType: 'SERVICE',
        stockUom: { name: 'Nos' },
        gstToday: [{ gstRate: 18 }],
      });
      const lots = await post('/api/items', {
        itemCode: 'PACKING',
        itemName: 'Packing',
        itemType: 'SERVICE',
        itemGroupId: ids.Services,
        hsnCodeId: ids.freightSac,
        trackLots: true,
      }).expect(400);
      expect(lots.body.error.details[0].field).toBe('trackLots');
      await post('/api/items', {
        itemCode: 'CARTAGE',
        itemName: 'Cartage',
        itemType: 'SERVICE',
        itemGroupId: ids.Services,
        hsnCodeId: ids.fabricHsn,
      }).expect(400);
    });
  });

  describe('REQ-ITM-004 main items and variants', () => {
    it('all combinations become variants with generated codes; repeats are skipped; main item goes first', async () => {
      const { colour, size, main } = await mainShirt();
      expect(main).toMatchObject({ kind: 'MAIN', hasVariants: true });
      const r = await post(`/api/items/${main.id}/variants`, {
        options: [
          { attributeId: colour, values: ['Red', 'Blue'] },
          { attributeId: size, values: ['M', 'L'] },
        ],
      }).expect(201);
      expect(r.body.data.created.map((v: { itemCode: string }) => v.itemCode)).toEqual([
        'SHIRT-CTN-BLU-L',
        'SHIRT-CTN-BLU-M',
        'SHIRT-CTN-RED-L',
        'SHIRT-CTN-RED-M',
      ]);
      const redM = r.body.data.created.find(
        (v: { itemCode: string }) => v.itemCode === 'SHIRT-CTN-RED-M',
      );
      expect(redM).toMatchObject({
        itemName: 'Cotton Shirt - Red - M',
        kind: 'VARIANT',
        standardSellingRate: 899,
        units: [{ name: 'Box', conversionFactor: 10 }],
        variantOf: { itemCode: 'SHIRT-CTN' },
      });
      const again = await post(`/api/items/${main.id}/variants`, {
        options: [
          { attributeId: colour, values: ['Red'] },
          { attributeId: size, values: ['M'] },
        ],
      }).expect(201);
      expect(again.body.data).toMatchObject({ created: [], skipped: ['SHIRT-CTN-RED-M'] });
      await post(`/api/items/${main.id}/variants`, {
        options: [{ attributeId: colour, values: ['Red'] }],
      }).expect(400);
      await post(`/api/items/${main.id}/variants`, {
        options: [
          { attributeId: colour, values: ['Green'] },
          { attributeId: size, values: ['M'] },
        ],
      }).expect(400);

      await worker.drain();
      const paths = calls.map((c) => c.path);
      const mainAt = paths.indexOf(`/items/${main.id}`);
      expect(mainAt).toBeGreaterThan(paths.indexOf(`/item-attributes/${colour}`));
      expect(paths.indexOf(`/items/${redM.id}`)).toBeGreaterThan(mainAt);
      const sent = calls.find((c) => c.path === `/items/${redM.id}`)!.body;
      expect(sent).toMatchObject({
        variantOf: 'SHIRT-CTN',
        attributes: [
          { attribute: 'Colour', value: 'Red' },
          { attribute: 'Size', value: 'M' },
        ],
      });
      expect(calls.find((c) => c.path === `/items/${main.id}`)!.body).toMatchObject({
        hasVariants: true,
        attributes: [
          { attribute: 'Colour', value: null },
          { attribute: 'Size', value: null },
        ],
      });
    });

    it('variants wait while the main item is not in accounting', async () => {
      const { colour, size, main } = await mainShirt();
      downOn = `/items/${main.id}`;
      const r = await post(`/api/items/${main.id}/variants`, {
        options: [
          { attributeId: colour, values: ['Red'] },
          { attributeId: size, values: ['M'] },
        ],
      }).expect(201);
      await worker.drain();
      const v = (await get(`/api/items/${r.body.data.created[0].id}`).expect(200)).body.data;
      expect(v.syncStatus).toBe('RETRY_REQUIRED');
      expect(v.syncError).toContain('Waiting for main item SHIRT-CTN');
    });

    it('variants change only prices; main item changes go to its variants; disabling the main disables them', async () => {
      const { colour, size, main } = await mainShirt();
      const r = await post(`/api/items/${main.id}/variants`, {
        options: [
          { attributeId: colour, values: ['Red'] },
          { attributeId: size, values: ['M', 'L'] },
        ],
      }).expect(201);
      const v = r.body.data.created[0];
      const own = await patch(`/api/items/${v.id}`, { itemGroupId: ids.Fabric }).expect(409);
      expect(own.body.error.message).toContain('from its main item SHIRT-CTN');
      await patch(`/api/items/${v.id}`, { standardSellingRate: 950 }).expect(200);
      await patch(`/api/items/${main.id}`, { attributeIds: [colour] }).expect(409);
      await worker.drain();
      calls.length = 0;
      await patch(`/api/items/${main.id}`, {
        itemName: 'Cotton Shirt FS',
        description: 'Full sleeve',
      }).expect(200);
      const after = (await get(`/api/items/${v.id}`).expect(200)).body.data;
      expect(after).toMatchObject({
        itemName: 'Cotton Shirt FS - Red - L',
        description: 'Full sleeve',
        standardSellingRate: 950,
      });
      await worker.drain();
      expect(itemCalls()).toHaveLength(3);
      await post(`/api/items/${main.id}/disable`).expect(200);
      const list = (await get(`/api/items?variantOfId=${main.id}&active=false`).expect(200)).body
        .data;
      expect(list.total).toBe(2);
      const en = await post(`/api/items/${v.id}/enable`).expect(409);
      expect(en.body.error.message).toContain('main item SHIRT-CTN is disabled');
    });

    it('lists and searches items, paged', async () => {
      await post('/api/items', poplin()).expect(201);
      await mainShirt();
      const all = (await get('/api/items?pageSize=1').expect(200)).body.data;
      expect(all).toMatchObject({ total: 2, page: 1, pageSize: 1 });
      expect((await get('/api/items?search=poplin').expect(200)).body.data.items[0].itemCode).toBe(
        'POPLIN-58',
      );
      expect((await get('/api/items?kind=MAIN').expect(200)).body.data.total).toBe(1);
      await get('/api/items?kind=OTHER').expect(400);
    });
  });
});
