/**
 * Company setup + background sync end-to-end against a real PostgreSQL (REQ-COM-001..007,
 * REQ-ARC-014). The accounting engine (Wrapper) is replaced by a scripted recorder; the sync
 * worker's timer is off and the test drives it with drain(). Needs TEST_DATABASE_URL.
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
import { PrismaClient } from '../src/generated/prisma/client.js';
import { createFirstAdmin } from '../src/cli/create-first-admin.js';
import { SyncWorkerService } from '../src/sync/sync-worker.service.js';

const DB = process.env.TEST_DATABASE_URL;
const ADMIN = { email: 'owner@example.com', fullName: 'Owner', password: 'owner-pass-1' };
const COMPANY = {
  name: 'Shree Krishna Textiles',
  abbreviation: 'skt',
  legalName: 'Shree Krishna Textiles Private Limited',
  gstin: '24aapfu0939f1z1',
  stateCode: '24',
  addressLine1: 'Plot 12, Ring Road',
  city: 'Surat',
  pincode: '395003',
  phone: '+91 98250 00000',
  email: 'Accounts@Example.com',
  booksStartDate: '2026-12-01',
  connection: {
    baseUrl: 'http://erp.test',
    siteName: 'skt.localhost',
    apiKey: 'key-ABCD1234',
    apiSecret: 'secret-XYZ-987',
  },
};

interface Call {
  method: string;
  path: string;
  ctx: CallContext;
  body: Record<string, unknown>;
}

describe.skipIf(!DB)('Company setup + background sync (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  /** Calls about the company's ERPNext connection (kept apart from setup calls). */
  const connectionCalls: Call[] = [];
  let connectionOk = true;
  /** What the engine does next: 'ok', 'down' (temporary) or 'reject' (permanent). */
  let mode: 'ok' | 'down' | 'reject' = 'ok';

  const engine = {
    ready: async () => ({ status: 'ready', checks: {} }),
    request: async (
      method: string,
      path: string,
      ctx: CallContext,
      body: Record<string, unknown>,
    ) => {
      if (path.startsWith('/connection')) {
        connectionCalls.push({ method, path, ctx, body });
        if (!connectionOk)
          throw new AppError(ErrorCode.VALIDATION_FAILED, 'Could not reach ERPNext at this address and site name', 400);
        if (path === '/connection/test') return { ok: true, checks: [] };
        return { baseUrl: 'http://erp.test', siteName: 'skt.localhost', keyHint: '…1234' };
      }
      calls.push({ method, path, ctx, body });
      if (mode === 'down')
        throw new AppError(
          ErrorCode.ACCOUNTING_ENGINE_ERROR,
          'Accounting service is unreachable',
          HttpStatus.BAD_GATEWAY,
          true,
        );
      if (mode === 'reject')
        throw new AppError(
          ErrorCode.ENGINE_VALIDATION_ERROR,
          'Accounting engine rejected the request',
          422,
        );
      return { companyRef: body.companyName, status: 'READY' };
    },
  };
  const http = () => request(app.getHttpServer());
  const company = () => db.company.findFirstOrThrow();
  const jobs = () => db.syncJob.findMany({ orderBy: { createdAt: 'asc' } });
  const dueNow = () =>
    db.syncJob.updateMany({
      where: { status: 'RETRY_REQUIRED' },
      data: { nextAttemptAt: new Date(Date.now() - 1000) },
    });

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
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    await db.syncJob.deleteMany();
    await db.paymentTermsTemplate.deleteMany();
    await db.companySettings.deleteMany();
    await db.masterListEntry.deleteMany();
    await db.company.deleteMany();
    await db.refreshSession.deleteMany();
    await db.user.deleteMany();
    await createFirstAdmin(db, ADMIN);
    const res = await http()
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password });
    auth = `Bearer ${res.body.data.accessToken}`;
    calls.length = 0;
    connectionCalls.length = 0;
    connectionOk = true;
    mode = 'ok';
  });

  const create = (body: object = COMPANY) =>
    http().post('/api/companies').set('Authorization', auth).send(body);
  const patch = (body: object) =>
    http().patch('/api/companies/current').set('Authorization', auth).send(body);

  describe('REQ-COM-001 + REQ-ARC-014: saved at once, set up in accounting in the background', () => {
    it('needs a login', async () => {
      await http().post('/api/companies').send(COMPANY).expect(401);
    });

    it('returns immediately with PENDING and one queued job; the worker makes it SUCCESS', async () => {
      const res = await create().expect(201);
      const c = res.body.data;
      expect(c).toMatchObject({
        name: 'Shree Krishna Textiles',
        abbreviation: 'SKT',
        gstin: '24AAPFU0939F1Z1',
        pan: 'AAPFU0939F',
        email: 'accounts@example.com',
        booksStartDate: '2026-12-01',
        currency: 'INR',
        syncStatus: 'PENDING',
        accountingReady: false,
      });
      expect(calls).toHaveLength(0); // nothing sent during the request
      const [job] = await jobs();
      expect(job).toMatchObject({
        entityType: 'COMPANY',
        entityId: c.id,
        tenantId: c.id,
        operation: 'COMPANY_SETUP',
        status: 'PENDING',
        idempotencyKey: `company-setup:${c.id}`,
      });

      expect(await worker.drain()).toBe(1);
      expect(calls[0]).toMatchObject({
        method: 'POST',
        path: '/companies',
        ctx: { tenantId: c.id, idempotencyKey: `company-setup:${c.id}` },
      });
      expect(calls[0].body).toMatchObject({
        companyName: 'Shree Krishna Textiles',
        abbreviation: 'SKT',
        pan: 'AAPFU0939F',
        booksStartDate: '2026-12-01',
      });
      const after = await http()
        .get('/api/companies/current')
        .set('Authorization', auth)
        .expect(200);
      expect(after.body.data).toMatchObject({
        syncStatus: 'SUCCESS',
        syncError: null,
        accountingReady: true,
      });
      expect((await jobs())[0]).toMatchObject({ status: 'SUCCESS', attempts: 1 });
    });
  });

  it('REQ-COM-002: more than one company can be set up, each with its own short code, name and GSTIN', async () => {
    const first = await create().expect(201);
    const second = { ...COMPANY, name: 'Another', abbreviation: 'ano', gstin: '24AAPFU0939F2Z0' };
    const made = await create(second).expect(201);
    expect(await db.company.count()).toBe(2);
    expect(await db.syncJob.count()).toBe(2);
    // the same short code, GSTIN or name is refused
    const sameCode = await create({
      ...second,
      name: 'Third',
      gstin: '24AAPFU0939F2Z0',
      abbreviation: 'SKT',
    }).expect(409);
    expect(sameCode.body.error.code).toBe('DUPLICATE');
    expect(sameCode.body.error.message).toMatch(/short code/);
    await create({ ...second, abbreviation: 'xyz' }).expect(409);
    const list = await http().get('/api/companies').set('Authorization', auth).expect(200);
    expect(list.body.data.map((c: { id: string }) => c.id)).toEqual([
      first.body.data.id,
      made.body.data.id,
    ]);
  });

  it('the company named in X-Company-Id is the one used; with several and none named it must be chosen', async () => {
    const first = await create().expect(201);
    const made = await create({
      ...COMPANY,
      name: 'Another',
      abbreviation: 'ano',
      gstin: '24AAPFU0939F2Z0',
    }).expect(201);
    const cur = (id?: string) => {
      const r = http().get('/api/companies/current').set('Authorization', auth);
      return id ? r.set('X-Company-Id', id) : r;
    };
    expect((await cur(made.body.data.id).expect(200)).body.data.name).toBe('Another');
    expect((await cur(first.body.data.id).expect(200)).body.data.name).toBe(
      'Shree Krishna Textiles',
    );
    await cur('00000000-0000-4000-8000-000000000000').expect(404);
    const none = await cur().expect(400);
    expect(none.body.error.message).toMatch(/Choose a company first/);
  });

  it('data stays inside its company: a list, a lookup by id and a name check never cross over', async () => {
    const first = (await create().expect(201)).body.data.id as string;
    const second = (
      await create({
        ...COMPANY,
        name: 'Another',
        abbreviation: 'ano',
        gstin: '24AAPFU0939F2Z0',
      }).expect(201)
    ).body.data.id as string;
    await db.company.updateMany({ data: { accountingReadyAt: new Date() } });
    const as = (id: string) => ({
      get: (url: string) => http().get(url).set('Authorization', auth).set('X-Company-Id', id),
      post: (url: string, body: object) =>
        http().post(url).set('Authorization', auth).set('X-Company-Id', id).send(body),
    });
    const a1 = as(first);
    const b1 = as(second);
    const net30 = (
      await a1
        .post('/api/masters/payment-terms', { name: 'Net 30 Days', creditDays: 30 })
        .expect(201)
    ).body.data;
    // the other company sees nothing, and may use the same name
    expect((await b1.get('/api/masters/payment-terms').expect(200)).body.data).toHaveLength(0);
    await b1
      .post('/api/masters/payment-terms', { name: 'Net 30 Days', creditDays: 30 })
      .expect(201);
    expect((await a1.get('/api/masters/payment-terms').expect(200)).body.data).toHaveLength(1);
    expect((await a1.get('/api/masters/payment-terms').expect(200)).body.data[0].id).toBe(net30.id);
  });

  describe('REQ-COM-003 GSTIN required and checked', () => {
    it('missing GSTIN is 400', async () => {
      const noGstin: Partial<typeof COMPANY> = { ...COMPANY };
      delete noGstin.gstin;
      await create(noGstin).expect(400);
    });
    it('wrong check digit or state mismatch is 400 with reasons; nothing saved or queued', async () => {
      const bad = await create({ ...COMPANY, gstin: '24AAPFU0939F1Z2' }).expect(400);
      expect(bad.body.error.details[0].issue).toMatch(/check digit/);
      const mismatch = await create({ ...COMPANY, stateCode: '27' }).expect(400);
      expect(mismatch.body.error.details.map((d: { issue: string }) => d.issue)).toContain(
        'first 2 digits of the GSTIN must match the state code',
      );
      expect(await db.company.count()).toBe(0);
      expect(await db.syncJob.count()).toBe(0);
    });
  });

  it('REQ-COM-005: the books start date is required, YYYY-MM-DD', async () => {
    const noDate: Partial<typeof COMPANY> = { ...COMPANY };
    delete noDate.booksStartDate;
    await create(noDate).expect(400);
    await create({ ...COMPANY, booksStartDate: '01-12-2026' }).expect(400);
  });

  describe('REQ-COM-006 only contact details change; saved at once, synced in the background', () => {
    it('saves immediately, queues one update, and sends it after setup', async () => {
      await create().expect(201);
      await worker.drain();
      calls.length = 0;
      const res = await patch({
        addressLine1: 'New Road',
        city: 'Surat',
        pincode: '395007',
        email: 'New@Example.com',
      }).expect(200);
      expect(res.body.data).toMatchObject({
        addressLine1: 'New Road',
        pincode: '395007',
        email: 'new@example.com',
        phone: null,
        syncStatus: 'PENDING',
        accountingReady: true,
      });
      expect(calls).toHaveLength(0);
      await worker.drain();
      expect(calls[0]).toMatchObject({ method: 'PUT', path: '/companies/current/contact' });
      expect(calls[0].body).toEqual({
        addressLine1: 'New Road',
        city: 'Surat',
        pincode: '395007',
        email: 'new@example.com',
      });
      expect((await company()).syncStatus).toBe('SUCCESS');
    });

    it('several quick edits are merged into one update with the latest values', async () => {
      await create().expect(201);
      await worker.drain();
      calls.length = 0;
      await patch({ addressLine1: 'A', city: 'Surat', pincode: '395007' }).expect(200);
      await patch({ addressLine1: 'B', city: 'Surat', pincode: '395008' }).expect(200);
      expect(await db.syncJob.count({ where: { operation: 'COMPANY_CONTACT_UPDATE' } })).toBe(1);
      await worker.drain();
      expect(calls).toHaveLength(1);
      expect(calls[0].body).toMatchObject({ addressLine1: 'B', pincode: '395008' });
    });

    it('locked fields cannot be sent', async () => {
      await create().expect(201);
      await patch({ addressLine1: 'X', city: 'Surat', pincode: '395007', name: 'Renamed' }).expect(
        400,
      );
      await patch({
        addressLine1: 'X',
        city: 'Surat',
        pincode: '395007',
        gstin: '27AAPFU0939F1ZV',
      }).expect(400);
      expect((await company()).name).toBe('Shree Krishna Textiles');
    });

    it('an edit made while setup is still waiting is sent only after setup succeeds (order kept)', async () => {
      mode = 'down';
      await create().expect(201);
      await worker.drain();
      await patch({ addressLine1: 'New Road', city: 'Surat', pincode: '395007' }).expect(200);
      expect((await company()).syncStatus).toBe('RETRY_REQUIRED');
      mode = 'ok';
      await dueNow();
      calls.length = 0;
      await worker.drain();
      expect(calls.map((c) => c.path)).toEqual(['/companies', '/companies/current/contact']);
      expect(await company()).toMatchObject({ syncStatus: 'SUCCESS' });
    });
  });

  describe('REQ-COM-007 + REQ-ARC-014: automatic retries, FAILED, admin retry', () => {
    it('temporary failure → RETRY_REQUIRED with a later next attempt; not picked early; succeeds when due', async () => {
      mode = 'down';
      await create().expect(201);
      await worker.drain();
      const [job] = await jobs();
      expect(job).toMatchObject({
        status: 'RETRY_REQUIRED',
        attempts: 1,
        lastError: 'ACCOUNTING_ENGINE_ERROR: Accounting service is unreachable',
      });
      expect(job.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
      expect(await company()).toMatchObject({
        syncStatus: 'RETRY_REQUIRED',
        syncError: 'ACCOUNTING_ENGINE_ERROR: Accounting service is unreachable',
      });
      mode = 'ok';
      expect(await worker.drain()).toBe(0); // not due yet
      await dueNow();
      expect(await worker.drain()).toBe(1);
      expect(await company()).toMatchObject({ syncStatus: 'SUCCESS', syncError: null });
      expect(new Set(calls.map((c) => c.ctx.idempotencyKey)).size).toBe(1); // same key on every attempt
    });

    it('gives up after max attempts → FAILED', async () => {
      mode = 'down';
      await create().expect(201);
      await db.syncJob.updateMany({ data: { maxAttempts: 2 } });
      await worker.drain();
      await dueNow();
      await worker.drain();
      expect((await jobs())[0]).toMatchObject({ status: 'FAILED', attempts: 2 });
      expect((await company()).syncStatus).toBe('FAILED');
    });

    it('permanent rejection → FAILED at once; admin retry (company endpoint) runs it again', async () => {
      mode = 'reject';
      await create().expect(201);
      await worker.drain();
      expect((await jobs())[0]).toMatchObject({ status: 'FAILED', attempts: 1 });
      mode = 'ok';
      const r = await http()
        .post('/api/companies/current/retry-sync')
        .set('Authorization', auth)
        .expect(200);
      expect(r.body.data.syncStatus).toBe('PENDING');
      await worker.drain();
      expect(await company()).toMatchObject({ syncStatus: 'SUCCESS' });
      await http().post('/api/companies/current/retry-sync').set('Authorization', auth).expect(409);
    });

    it('sync-jobs API lists jobs by status and retries one by id', async () => {
      mode = 'reject';
      await create().expect(201);
      await worker.drain();
      const list = await http()
        .get('/api/sync-jobs?status=FAILED')
        .set('Authorization', auth)
        .expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0].payload).toBeUndefined();
      await http().get('/api/sync-jobs?status=NOPE').set('Authorization', auth).expect(400);
      mode = 'ok';
      await http()
        .post(`/api/sync-jobs/${list.body.data[0].id}/retry`)
        .set('Authorization', auth)
        .expect(200);
      await worker.drain();
      await http()
        .post(`/api/sync-jobs/${list.body.data[0].id}/retry`)
        .set('Authorization', auth)
        .expect(409);
      await http()
        .post('/api/sync-jobs/00000000-0000-4000-8000-000000000000/retry')
        .set('Authorization', auth)
        .expect(404);
      await http().get('/api/sync-jobs').expect(401);
    });

    it('two workers at once never send the same job twice', async () => {
      await create().expect(201);
      const results = await Promise.all([
        worker.processNext(),
        worker.processNext(),
        worker.processNext(),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(calls).toHaveLength(1);
    });

    it('a job left PROCESSING by a crashed worker is picked up again', async () => {
      await create().expect(201);
      await db.syncJob.updateMany({
        data: {
          status: 'PROCESSING',
          lockedAt: new Date(Date.now() - 10 * 60_000),
          lockedBy: 'dead',
        },
      });
      await worker.drain();
      expect((await jobs())[0].status).toBe('SUCCESS');
    });
  });

  it('GET /companies/current is 404 before setup', async () => {
    await http().get('/api/companies/current').set('Authorization', auth).expect(404);
  });

  describe('REQ-COM-008..011: every company has its own ERPNext site', () => {
    it('saves the pasted key with the accounting service first, then creates the company; the key is stored nowhere here', async () => {
      const made = await create().expect(201);
      expect(connectionCalls.map((c) => `${c.method} ${c.path}`)).toEqual(['PUT /connection']);
      // the key was saved for the company's own id
      expect(connectionCalls[0].ctx.tenantId).toBe(made.body.data.id);
      expect(connectionCalls[0].body).toMatchObject({ apiKey: 'key-ABCD1234', apiSecret: 'secret-XYZ-987' });
      expect(made.body.data.connection).toMatchObject({
        own: true,
        baseUrl: 'http://erp.test',
        siteName: 'skt.localhost',
        keyHint: '…1234',
      });
      // neither the answer, the company row, the sync queue nor the setup request holds the key or secret
      const everywhere = JSON.stringify([
        made.body,
        await db.company.findMany(),
        await db.syncJob.findMany(),
        calls.map((c) => c.body),
      ]);
      expect(everywhere).not.toContain('key-ABCD1234');
      expect(everywhere).not.toContain('secret-XYZ-987');
    });

    it('creates nothing when the connection fails its checks', async () => {
      connectionOk = false;
      const r = await create().expect(400);
      expect(r.body.error.message).toMatch(/Could not reach ERPNext/);
      expect(await db.company.count()).toBe(0);
      expect(await db.syncJob.count()).toBe(0);
    });

    it('forgets the saved key when the company then cannot be created', async () => {
      await create().expect(201);
      connectionCalls.length = 0;
      // same GSTIN, different name and short code: refused when saving the company
      await create({ ...COMPANY, name: 'Other', abbreviation: 'oth' }).expect(409);
      expect(connectionCalls.map((c) => c.method)).toEqual(['PUT', 'DELETE']);
      expect(await db.company.count()).toBe(1);
    });

    it('a duplicate short code is refused before anything is sent to accounting', async () => {
      await create().expect(201);
      connectionCalls.length = 0;
      await create({ ...COMPANY, name: 'Other', gstin: '24AAPFU0939F2Z0' }).expect(409);
      expect(connectionCalls).toHaveLength(0);
    });

    it('tests a pasted connection without saving anything', async () => {
      const r = await http()
        .post('/api/companies/connection/test')
        .set('Authorization', auth)
        .send(COMPANY.connection)
        .expect(200);
      expect(r.body.data.ok).toBe(true);
      expect(connectionCalls.map((c) => c.path)).toEqual(['/connection/test']);
      expect(await db.company.count()).toBe(0);
    });

    it('changes the key of the same site, and retries what was waiting on the old key', async () => {
      const made = await create().expect(201);
      await worker.drain();
      await db.syncJob.updateMany({ data: { status: 'FAILED', lastError: 'ERPNext no longer accepts the key' } });
      connectionCalls.length = 0;
      const r = await http()
        .put('/api/companies/current/connection')
        .set('Authorization', auth)
        .send({ ...COMPANY.connection, apiKey: 'new-key-9999', apiSecret: 'new-secret' })
        .expect(200);
      expect(r.body.data.connection.keyHint).toBe('…1234');
      expect(connectionCalls.map((c) => c.method)).toEqual(['PUT']);
      expect((await db.syncJob.findMany()).every((j) => j.status !== 'FAILED')).toBe(true);
      expect(made.body.data.id).toBeTruthy();
    });

    it('does not move a company to a different site, and a company on the shared site cannot change its key here', async () => {
      await create().expect(201);
      const other = await http()
        .put('/api/companies/current/connection')
        .set('Authorization', auth)
        .send({ ...COMPANY.connection, siteName: 'another.localhost' })
        .expect(409);
      expect(other.body.error.message).toMatch(/Only the key can be changed/);
      await db.company.updateMany({ data: { erpBaseUrl: null, erpSiteName: null } });
      const shared = await http()
        .put('/api/companies/current/connection')
        .set('Authorization', auth)
        .send(COMPANY.connection)
        .expect(409);
      expect(shared.body.error.message).toMatch(/shared accounting site/);
    });
  });
});
