/**
 * Default masters end-to-end against a real PostgreSQL (REQ-MST-001, 002, 004; ADR-007 outbox).
 * The Wrapper is replaced by a recorder; the worker is driven with drain(). Needs TEST_DATABASE_URL.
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
import { BankAccountUsage } from '../src/masters/bank-account-usage.js';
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
const HDFC = {
  bankName: 'HDFC Bank',
  accountName: 'HDFC Current',
  accountNumber: '50200012345678',
  ifsc: 'hdfc0001234',
  branch: 'Ring Road',
};

interface Call {
  method: string;
  path: string;
  ctx: CallContext;
  body: Record<string, unknown>;
}

describe.skipIf(!DB)('Default masters (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  let down = false;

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
      if (down)
        throw new AppError(
          ErrorCode.ACCOUNTING_ENGINE_ERROR,
          'unreachable',
          HttpStatus.BAD_GATEWAY,
          true,
        );
      if (path === '/companies') return { companyRef: body.companyName, status: 'READY' };
      if (path.startsWith('/masters/bank-accounts/'))
        return {
          erpLedger: `${String(body.accountName)} - SKT`,
          erpBankAccount: `${String(body.accountName)} - ${String(body.bankName)}`,
        };
      if (path.startsWith('/masters/payment-terms/')) return { erpName: body.name };
      if (path === '/masters/lists/defaults')
        return {
          CUSTOMER_GROUP: [{ name: 'Commercial' }, { name: 'Individual' }],
          TERRITORY: [{ name: 'India' }],
          UOM: [
            { name: 'Nos', wholeNumberOnly: true },
            { name: 'Meter', wholeNumberOnly: false },
          ],
        };
      if (path.startsWith('/masters/lists/')) return { erpName: body.name };
      if (path === '/masters/settings') return { applied: true };
      if (path === '/masters/readiness')
        return {
          items: [{ key: 'bank_account', label: 'Default company bank account', ok: true }],
        };
      return {};
    },
  };
  const http = () => request(app.getHttpServer());
  const post = (url: string, body: object) =>
    http().post(url).set('Authorization', auth).send(body);
  const patch = (url: string, body: object) =>
    http().patch(url).set('Authorization', auth).send(body);
  const get = (url: string) => http().get(url).set('Authorization', auth);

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
    // Leave no master rows behind: other e2e files delete companies, which these rows reference.
    await db?.syncJob.deleteMany();
    await db?.companySettings.deleteMany();
    await db?.companyBankAccount.deleteMany();
    await db?.paymentTermsTemplate.deleteMany();
    await db?.masterListEntry.deleteMany();
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    await db.syncJob.deleteMany();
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
    down = false;
    await post('/api/companies', COMPANY).expect(201);
    await worker.drain();
    calls.length = 0;
  });

  describe('REQ-MST-002 bank accounts', () => {
    it('needs a login and a ready company', async () => {
      await http().post('/api/masters/bank-accounts').send(HDFC).expect(401);
      await db.company.updateMany({ data: { accountingReadyAt: null } });
      const r = await post('/api/masters/bank-accounts', HDFC).expect(409);
      expect(r.body.error.code).toBe('CONFLICT_STATE');
    });

    it('saved at once (first one is default), synced in the background, ERPNext names stored', async () => {
      const r = await post('/api/masters/bank-accounts', HDFC).expect(201);
      expect(r.body.data).toMatchObject({
        ifsc: 'HDFC0001234',
        isDefault: true,
        syncStatus: 'PENDING',
      });
      await worker.drain();
      expect(calls[0]).toMatchObject({
        method: 'PUT',
        path: `/masters/bank-accounts/${r.body.data.id}`,
        body: { accountName: 'HDFC Current', isDefault: true, isActive: true },
      });
      const g = await get(`/api/masters/bank-accounts/${r.body.data.id}`).expect(200);
      expect(g.body.data).toMatchObject({
        syncStatus: 'SUCCESS',
        erpLedger: 'HDFC Current - SKT',
        erpBankAccount: 'HDFC Current - HDFC Bank',
      });
    });

    it('validates IFSC and account number; duplicates are refused', async () => {
      const bad = await post('/api/masters/bank-accounts', {
        ...HDFC,
        ifsc: 'HDFC1234',
        accountNumber: '12a',
      }).expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');
      await post('/api/masters/bank-accounts', HDFC).expect(201);
      const dup = await post('/api/masters/bank-accounts', {
        ...HDFC,
        accountName: 'Other',
      }).expect(409);
      expect(dup.body.error.code).toBe('DUPLICATE');
    });

    it('one default: a new default replaces the old (both resynced); default cannot be disabled', async () => {
      const a = (await post('/api/masters/bank-accounts', HDFC).expect(201)).body.data;
      const b = (
        await post('/api/masters/bank-accounts', {
          ...HDFC,
          bankName: 'SBI',
          accountName: 'SBI CC',
          accountNumber: '11112222333',
          ifsc: 'SBIN0001234',
          isDefault: true,
        }).expect(201)
      ).body.data;
      expect(b.isDefault).toBe(true);
      const list = (await get('/api/masters/bank-accounts').expect(200)).body.data;
      expect(list.map((x: { id: string; isDefault: boolean }) => [x.id, x.isDefault])).toEqual([
        [b.id, true],
        [a.id, false],
      ]);
      expect(
        (await patch(`/api/masters/bank-accounts/${b.id}`, { isActive: false }).expect(409)).body
          .error.code,
      ).toBe('CONFLICT_STATE');
      await patch(`/api/masters/bank-accounts/${a.id}`, { isActive: false }).expect(200);
      await worker.drain();
      const sent = calls.filter((c) => c.path === `/masters/bank-accounts/${a.id}`);
      expect(sent.at(-1)?.body).toMatchObject({ isDefault: false, isActive: false });
    });

    it('name fields and number can change while unused (sent with the old ERPNext names); locked once used', async () => {
      const a = (await post('/api/masters/bank-accounts', HDFC).expect(201)).body.data;
      await worker.drain();
      calls.length = 0;
      const r = await patch(`/api/masters/bank-accounts/${a.id}`, {
        accountName: 'HDFC Main',
        accountNumber: '50200099999999',
      }).expect(200);
      expect(r.body.data).toMatchObject({
        accountName: 'HDFC Main',
        accountNumber: '50200099999999',
      });
      await worker.drain();
      expect(calls[0].body).toMatchObject({
        accountName: 'HDFC Main',
        accountNumber: '50200099999999',
        erpLedger: 'HDFC Current - SKT',
        erpBankAccount: 'HDFC Current - HDFC Bank',
      });
      expect((await get(`/api/masters/bank-accounts/${a.id}`)).body.data).toMatchObject({
        erpLedger: 'HDFC Main - SKT',
        erpBankAccount: 'HDFC Main - HDFC Bank',
      });

      const usage = app.get(BankAccountUsage);
      const spy = vi.spyOn(usage, 'isInUse').mockResolvedValue(true);
      try {
        const locked = await patch(`/api/masters/bank-accounts/${a.id}`, {
          accountNumber: '11111111',
        }).expect(409);
        expect(locked.body.error.message).toContain('accountNumber cannot change');
        await patch(`/api/masters/bank-accounts/${a.id}`, {
          ifsc: 'HDFC0009999',
          branch: 'Adajan',
        }).expect(200);
      } finally {
        spy.mockRestore();
      }
    });

    it('accounting down → RETRY_REQUIRED, then retry-sync succeeds', async () => {
      const a = (await post('/api/masters/bank-accounts', HDFC).expect(201)).body.data;
      down = true;
      await worker.drain();
      expect((await get(`/api/masters/bank-accounts/${a.id}`)).body.data.syncStatus).toBe(
        'RETRY_REQUIRED',
      );
      down = false;
      await post(`/api/masters/bank-accounts/${a.id}/retry-sync`, {}).expect(200);
      await worker.drain();
      expect((await get(`/api/masters/bank-accounts/${a.id}`)).body.data.syncStatus).toBe(
        'SUCCESS',
      );
    });
  });

  describe('REQ-MST-004 payment terms', () => {
    it('creates, changes credit days, switches the default', async () => {
      const n30 = (
        await post('/api/masters/payment-terms', {
          name: 'Net 30 Days',
          creditDays: 30,
          isDefault: true,
        }).expect(201)
      ).body.data;
      const n45 = (
        await post('/api/masters/payment-terms', { name: 'Net 45 Days', creditDays: 45 }).expect(
          201,
        )
      ).body.data;
      await post('/api/masters/payment-terms', { name: 'Bad', creditDays: 400 }).expect(400);
      await post('/api/masters/payment-terms', { name: 'Net 30 Days', creditDays: 10 }).expect(409);
      await patch(`/api/masters/payment-terms/${n45.id}`, {
        isDefault: true,
        creditDays: 60,
      }).expect(200);
      await worker.drain();
      const list = (await get('/api/masters/payment-terms').expect(200)).body.data;
      expect(list[0]).toMatchObject({
        id: n45.id,
        isDefault: true,
        creditDays: 60,
        syncStatus: 'SUCCESS',
        erpName: 'Net 45 Days',
      });
      expect(list[1]).toMatchObject({ id: n30.id, isDefault: false });
      expect(calls.find((c) => c.path === `/masters/payment-terms/${n45.id}`)?.body).toMatchObject({
        creditDays: 60,
        isDefault: true,
      });
    });
  });

  describe('REQ-MST-001 readiness', () => {
    it('combines our sync state with what accounting reports', async () => {
      await post('/api/masters/bank-accounts', HDFC).expect(201);
      let r = (await get('/api/masters/readiness').expect(200)).body.data;
      expect(r.ready).toBe(false);
      expect(r.items.find((i: { key: string }) => i.key === 'sync').ok).toBe(false);
      await worker.drain();
      r = (await get('/api/masters/readiness').expect(200)).body.data;
      expect(r).toMatchObject({ ready: true });
      expect(r.items.map((i: { key: string }) => i.key)).toEqual([
        'company',
        'sync',
        'bank_account',
      ]);
    });
  });

  describe('REQ-MST-005 lists', () => {
    it('deletes only an entry that failed to reach accounting', async () => {
      const made = (await post('/api/masters/lists/CUSTOMER_GROUP', { name: 'Refused' })).body.data;
      const url = `/api/masters/lists/CUSTOMER_GROUP/${made.id}`;
      await db.masterListEntry.update({
        where: { id: made.id },
        data: { syncStatus: 'SUCCESS', erpName: 'Refused' },
      });
      await http().delete(url).set('Authorization', auth).expect(409);
      const patch = () => http().patch(url).set('Authorization', auth).send({ name: 'Renamed' });
      await patch().expect(409);
      await db.masterListEntry.update({
        where: { id: made.id },
        data: { syncStatus: 'FAILED', erpName: null },
      });
      expect((await patch().expect(200)).body.data.name).toBe('Renamed');
      await db.masterListEntry.update({
        where: { id: made.id },
        data: { syncStatus: 'FAILED', erpName: null },
      });
      await http().delete(url).set('Authorization', auth).expect(200);
      expect(await db.masterListEntry.findUnique({ where: { id: made.id } })).toBeNull();
    });

    it('imports accounting defaults once (safe to repeat) as already synced', async () => {
      const r = await post('/api/masters/lists/import-defaults', {}).expect(200);
      expect(r.body.data.imported).toMatchObject({ CUSTOMER_GROUP: 2, TERRITORY: 1, UOM: 2 });
      const again = await post('/api/masters/lists/import-defaults', {}).expect(200);
      expect(again.body.data.imported).toMatchObject({ CUSTOMER_GROUP: 0, UOM: 0 });
      const uoms = (await get('/api/masters/lists/UOM').expect(200)).body.data;
      expect(uoms.map((u: { name: string }) => u.name)).toEqual(['Meter', 'Nos']);
      expect(uoms[1]).toMatchObject({
        origin: 'ERPNEXT_DEFAULT',
        syncStatus: 'SUCCESS',
        wholeNumberOnly: true,
      });
    });

    it('adds a group under its root and a unit; synced in the background', async () => {
      const g = (await post('/api/masters/lists/CUSTOMER_GROUP', { name: 'Wholesale' }).expect(201))
        .body.data;
      expect(g).toMatchObject({ parentName: 'All Customer Groups', syncStatus: 'PENDING' });
      const roll = (
        await post('/api/masters/lists/UOM', { name: 'Roll', wholeNumberOnly: true }).expect(201)
      ).body.data;
      await worker.drain();
      expect(calls.map((c) => c.path)).toEqual([
        `/masters/lists/CUSTOMER_GROUP/${g.id}`,
        `/masters/lists/UOM/${roll.id}`,
      ]);
      expect(calls[1].body).toMatchObject({ listType: 'UOM', name: 'Roll', wholeNumberOnly: true });
      const list = (await get('/api/masters/lists/CUSTOMER_GROUP').expect(200)).body.data;
      expect(list[0]).toMatchObject({
        name: 'Wholesale',
        syncStatus: 'SUCCESS',
        erpName: 'Wholesale',
      });
    });

    it('warehouses stay in our app (no sync); bad input refused', async () => {
      const w = (await post('/api/masters/lists/WAREHOUSE', { name: 'Main Godown' }).expect(201))
        .body.data;
      expect(w.syncStatus).toBe('SUCCESS');
      await worker.drain();
      expect(calls).toHaveLength(0);
      await post('/api/masters/lists/WAREHOUSE', { name: 'Main Godown' }).expect(409);
      await post('/api/masters/lists/CUSTOMER_GROUP', { name: 'X', wholeNumberOnly: true }).expect(
        400,
      );
      await post('/api/masters/lists/TDS_CATEGORY', { name: '194Q' }).expect(400);
      await get('/api/masters/lists/nonsense').expect(400);
    });
  });

  describe('REQ-MST-003 payment modes + REQ-MST-005 sales defaults', () => {
    it('payment modes default to the default bank; sales defaults need synced entries; default cannot be disabled', async () => {
      expect((await get('/api/masters/settings').expect(200)).body.data.syncStatus).toBe('NOT_SET');
      const bank = (await post('/api/masters/bank-accounts', HDFC).expect(201)).body.data;
      // Not in accounting yet → cannot be used.
      expect(
        (await http().put('/api/masters/settings').set('Authorization', auth).send({}).expect(409))
          .body.error.code,
      ).toBe('CONFLICT_STATE');
      await worker.drain();
      await post('/api/masters/lists/import-defaults', {}).expect(200);
      const groups = (await get('/api/masters/lists/CUSTOMER_GROUP')).body.data;
      const india = (await get('/api/masters/lists/TERRITORY')).body.data[0];
      calls.length = 0;
      const s = (
        await http()
          .put('/api/masters/settings')
          .set('Authorization', auth)
          .send({ defaultCustomerGroupId: groups[0].id, defaultTerritoryId: india.id })
          .expect(200)
      ).body.data;
      expect(s).toMatchObject({
        bankTransferAccountId: bank.id,
        chequeAccountId: bank.id,
        upiAccountId: bank.id,
        defaultCustomerGroupId: groups[0].id,
        syncStatus: 'PENDING',
      });
      await worker.drain();
      expect(calls[0]).toMatchObject({
        path: '/masters/settings',
        body: {
          paymentModes: {
            bankTransfer: 'HDFC Current - SKT',
            cheque: 'HDFC Current - SKT',
            upi: 'HDFC Current - SKT',
          },
          salesDefaults: { customerGroup: 'Commercial', territory: 'India' },
        },
      });
      expect((await get('/api/masters/settings')).body.data.syncStatus).toBe('SUCCESS');
      await patch(`/api/masters/lists/TERRITORY/${india.id}`, { isActive: false }).expect(409);
      await http()
        .put('/api/masters/settings')
        .set('Authorization', auth)
        .send({ defaultTerritoryId: groups[1].id })
        .expect(400);
    });
  });
});
