/**
 * Journal entries end-to-end against a real PostgreSQL. The Wrapper is replaced by a recorder;
 * the worker is driven with drain(). Needs TEST_DATABASE_URL.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { HttpStatus, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { AccountingEngineClient } from '../src/accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../src/common/error-codes.js';
import { createFirstAdmin } from '../src/cli/create-first-admin.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { SyncWorkerService } from '../src/sync/sync-worker.service.js';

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
  booksStartDate: '2026-04-01',
  connection: { baseUrl: 'http://erp.test', siteName: 'e2e.localhost', apiKey: 'e2e-key-1234', apiSecret: 'e2e-secret' },
};

const account = (name: string, rootType: string, accountType = '') => ({
  name, label: name, parent: 'x', isGroup: false, rootType, accountType, disabled: false,
});

describe.skipIf(!DB)('Journal entries (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  let refuse = false;
  const sent: Record<string, unknown>[] = [];

  const engine = {
    ready: async () => ({ status: 'ready', checks: {} }),
    request: async (method: string, path: string, _ctx: unknown, body: Record<string, unknown>) => {
      if (path === '/connection') return { baseUrl: 'http://erp.test', siteName: 'e2e.localhost', keyHint: '…1234' };
      if (path === '/companies') return { companyRef: body.companyName, status: 'READY' };
      if (path === '/accounts')
        return { accounts: [account('Salary', 'Expense'), account('Cash', 'Asset', 'Cash'), account('Debtors', 'Asset', 'Receivable')] };
      if (path.startsWith('/journal-entries/')) {
        if (refuse) throw new AppError(ErrorCode.ENGINE_VALIDATION_ERROR, 'Year is closed', HttpStatus.UNPROCESSABLE_ENTITY);
        sent.push({ method, ...body });
        return { erpName: `ACC-JV-${String(body.code)}` };
      }
      return { erpName: body?.name, sections: [] };
    },
  };

  const http = () => request(app.getHttpServer());
  const post = (url: string, body: object = {}) => http().post(url).set('Authorization', auth).send(body);
  const get = (url: string) => http().get(url).set('Authorization', auth);

  const entry = (clientRequestId: string, over: object = {}) => ({
    clientRequestId,
    postingDate: '2026-12-01',
    kind: 'JOURNAL',
    narration: 'December salary',
    lines: [{ account: 'Salary', debit: '40000.00' }, { account: 'Cash', credit: 40000 }],
    ...over,
  });
  const ID1 = '11111111-1111-4111-8111-111111111111';
  const ID2 = '22222222-2222-4222-8222-222222222222';

  async function cleanAll() {
    await db.syncJob.deleteMany();
    await db.documentCounter.deleteMany();
    await db.journalChange.deleteMany();
    await db.journalEntry.deleteMany({ where: { reversalOfId: { not: null } } });
    await db.journalEntry.deleteMany();
    await db.companySettings.deleteMany();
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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    worker = app.get(SyncWorkerService);
  });

  afterAll(async () => {
    await cleanAll();
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    sent.length = 0;
    refuse = false;
    await cleanAll();
    await createFirstAdmin(db, ADMIN);
    const res = await http().post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password });
    auth = `Bearer ${res.body.data.accessToken}`;
    await post('/api/companies', COMPANY).expect(201);
    await worker.drain();
  });

  it('saves a draft once, edits it with the right version only, and deletes it', async () => {
    const made = (await post('/api/journals', entry(ID1)).expect(201)).body.data;
    expect(made).toMatchObject({ code: 'JV-0001', version: 1 });
    const again = (await post('/api/journals', entry(ID1)).expect(201)).body.data;
    expect(again.id).toBe(made.id);

    const patch = (version: number) =>
      http().patch(`/api/journals/${made.id}`).set('Authorization', auth)
        .send({ ...entry(ID1), clientRequestId: undefined, narration: 'Salary', version });
    await patch(1).expect(200);
    await patch(1).expect(409);
    await http().delete(`/api/journals/${made.id}?version=2`).set('Authorization', auth).expect(200);
    await get(`/api/journals/${made.id}`).expect(404);
    expect((await get('/api/journals').expect(200)).body.data.total).toBe(0);
    expect(await db.journalChange.count()).toBe(3);
    expect(sent).toEqual([]);
  });

  it('refuses a wrong account, an unbalanced post and a date in the future', async () => {
    await post('/api/journals', entry(ID1, { lines: [{ account: 'Debtors', debit: 5 }, { account: 'Cash', credit: 5 }] })).expect(400);
    await post('/api/journals', entry(ID1, { postingDate: '2999-01-01' })).expect(400);
    const made = (await post('/api/journals', entry(ID1, { lines: [{ account: 'Salary', debit: 100 }, { account: 'Cash', credit: 90 }] })).expect(201)).body.data;
    const res = await post(`/api/journals/${made.id}/submit`, { version: 1 }).expect(400);
    expect(res.body.error.message).toContain('must be equal');
  });

  it('posts, reverses and cancels, keeping the history', async () => {
    const made = (await post('/api/journals', entry(ID1)).expect(201)).body.data;
    await post(`/api/journals/${made.id}/submit`, { version: 1 }).expect(200);
    await post(`/api/journals/${made.id}/cancel`, { version: 2, reason: 'x' }).expect(409); // still syncing
    await worker.drain();
    expect(sent[0]).toMatchObject({ status: 'SUBMITTED', code: 'JV-0001' });

    const back = (await post(`/api/journals/${made.id}/reverse`, { clientRequestId: ID2, date: '2026-12-02' }).expect(201)).body.data;
    const draft = (await get(`/api/journals/${back.id}`).expect(200)).body.data;
    expect(draft.lines[0]).toMatchObject({ account: 'Salary', debit: 0, credit: 40000 });
    await post(`/api/journals/${made.id}/cancel`, { version: 2, reason: 'wrong' }).expect(409); // reversed
    await http().delete(`/api/journals/${back.id}?version=1`).set('Authorization', auth).expect(200);
    await post(`/api/journals/${made.id}/cancel`, { version: 2, reason: 'wrong' }).expect(200);
    await worker.drain();
    expect(sent.at(-1)).toMatchObject({ status: 'CANCELLED', erpName: 'ACC-JV-JV-0001' });

    const seen = (await get(`/api/journals/${made.id}`).expect(200)).body.data;
    expect(seen).toMatchObject({ status: 'CANCELLED', syncStatus: 'SUCCESS' });
    expect(seen.history.map((h: { action: string }) => h.action)).toEqual(['CREATE', 'SUBMIT', 'CANCEL']);
  });

  it('shows why accounting refused it, and sends it again on retry', async () => {
    const made = (await post('/api/journals', entry(ID1)).expect(201)).body.data;
    refuse = true;
    await post(`/api/journals/${made.id}/submit`, { version: 1 }).expect(200);
    await worker.drain();
    expect((await get(`/api/journals/${made.id}`)).body.data).toMatchObject({ syncStatus: 'FAILED', syncError: expect.stringContaining('Year is closed') });
    refuse = false;
    await post(`/api/journals/${made.id}/retry-sync`).expect(200);
    await worker.drain();
    expect((await get(`/api/journals/${made.id}`)).body.data.syncStatus).toBe('SUCCESS');
  });
});
