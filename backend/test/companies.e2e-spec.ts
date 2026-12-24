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
import { checkContract } from './support/contract.js';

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
  /** How far the engine says the creation of a company's site has got. */
  let siteState: 'creating' | 'connected' = 'creating';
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
      checkContract(method, path, body);
      if (path.startsWith('/connection')) {
        connectionCalls.push({ method, path, ctx, body });
        if (!connectionOk)
          throw new AppError(ErrorCode.VALIDATION_FAILED, 'Could not reach ERPNext at this address and site name', 400);
        if (path === '/connection/test') return { ok: true, checks: [] };
        if (path.startsWith('/connection/site'))
          return siteState === 'connected' && method === 'POST'
            ? {
                available: true,
                state: 'connected',
                connection: {
                  baseUrl: 'http://skt.localhost:8080',
                  siteName: 'skt.localhost',
                  keyHint: '…1234',
                },
              }
            : { available: true, state: 'creating' };
        return {
          baseUrl: (body?.baseUrl as string | undefined) ?? 'http://erp.test',
          siteName: (body?.siteName as string | undefined) ?? 'skt.localhost',
          keyHint: '…1234',
        };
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
    await db.itemAttribute.deleteMany();
    await db.documentCounter.deleteMany();
    await db.paymentTermsTemplate.deleteMany();
    await db.companySettings.deleteMany();
    await db.companyBankAccount.deleteMany();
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

  describe('REQ-COM-013: saved first, connected afterwards', () => {
    // The company details without the connection: a company is saved first and connected later.
    const WAITING = { ...COMPANY, connection: undefined, erpSiteName: 'skt.example.com' };
    const CONNECT = {
      baseUrl: 'http://erp.test',
      siteName: 'skt.example.com',
      apiKey: 'key-ABCD1234',
      apiSecret: 'secret-XYZ-987',
    };
    const connect = (body: object = CONNECT) =>
      http().put('/api/companies/current/connection').set('Authorization', auth).send(body);

    it('saves the company with only a site name: nothing is sent to accounting and no setup is queued', async () => {
      const res = await create(WAITING).expect(201);
      expect(res.body.data).toMatchObject({
        name: 'Shree Krishna Textiles',
        syncStatus: 'PENDING',
        accountingReady: false,
        awaitingConnection: true,
        connection: { own: false, baseUrl: null, siteName: 'skt.example.com', keyHint: null },
      });
      expect(calls).toHaveLength(0);
      expect(connectionCalls).toHaveLength(0);
      expect(await db.syncJob.count()).toBe(0);
      expect(await worker.drain()).toBe(0);
    });

    it('asks for the site name when there is no connection', async () => {
      const r = await create({ ...WAITING, erpSiteName: undefined }).expect(400);
      expect(JSON.stringify(r.body)).toMatch(/ERPNext site name/);
      await create({ ...WAITING, erpSiteName: 'not a site name!' }).expect(400);
      expect(await db.company.count()).toBe(0);
    });

    it('refuses a site name another company already has, whatever its letter case', async () => {
      await create(WAITING).expect(201);
      const r = await create({
        ...WAITING,
        name: 'Other Co',
        abbreviation: 'oth',
        gstin: '24AAPFU0939F2Z0',
        erpSiteName: 'SKT.Example.com',
      }).expect(409);
      expect(r.body.error.message).toMatch(/already used by "Shree Krishna Textiles"/);
      expect(await db.company.count()).toBe(1);
    });

    it('lists it as waiting, and has nothing to retry', async () => {
      await create(WAITING).expect(201);
      const list = await http().get('/api/companies').set('Authorization', auth).expect(200);
      expect(list.body.data[0]).toMatchObject({ awaitingConnection: true, accountingReady: false });
      await http()
        .post('/api/companies/current/retry-sync')
        .set('Authorization', auth)
        .expect(409);
    });

    it('address and phone can still be corrected while waiting; setup later sends the corrected ones', async () => {
      await create(WAITING).expect(201);
      await patch({ addressLine1: 'Plot 99, New Road', city: 'Surat', pincode: '395003' }).expect(200);
      expect(await db.syncJob.count()).toBe(0);
      await connect().expect(200);
      const [job] = await jobs();
      expect(job.payload).toMatchObject({ addressLine1: 'Plot 99, New Road' });
    });

    it('tests the pasted site for this company, so a site already its own is not reported as taken', async () => {
      const made = await create(WAITING).expect(201);
      const r = await http()
        .post('/api/companies/current/connection/test')
        .set('Authorization', auth)
        .send(CONNECT)
        .expect(200);
      expect(r.body.data.ok).toBe(true);
      expect(connectionCalls.map((c) => c.path)).toEqual(['/connection/test']);
      expect(connectionCalls[0].ctx.tenantId).toBe(made.body.data.id);
      expect(await db.syncJob.count()).toBe(0);
    });

    it('saving the key starts the setup once; the key is kept nowhere here', async () => {
      const made = await create(WAITING).expect(201);
      const id = made.body.data.id as string;
      const r = await connect().expect(200);
      expect(r.body.data).toMatchObject({
        awaitingConnection: false,
        syncStatus: 'PENDING',
        accountingReady: false,
        connection: { own: true, baseUrl: 'http://erp.test', siteName: 'skt.example.com', keyHint: '…1234' },
      });
      expect(connectionCalls.map((c) => `${c.method} ${c.path}`)).toEqual(['PUT /connection']);
      expect(connectionCalls[0].ctx.tenantId).toBe(id);
      const queued = await jobs();
      expect(queued).toHaveLength(1);
      expect(queued[0]).toMatchObject({
        operation: 'COMPANY_SETUP',
        tenantId: id,
        idempotencyKey: `company-setup:${id}`,
      });
      expect(calls).toHaveLength(0); // the worker sends it, not this request

      expect(await worker.drain()).toBe(1);
      expect(calls[0]).toMatchObject({ method: 'POST', path: '/companies', ctx: { tenantId: id } });
      const done = await http().get('/api/companies/current').set('Authorization', auth).expect(200);
      expect(done.body.data).toMatchObject({ syncStatus: 'SUCCESS', accountingReady: true });

      const everywhere = JSON.stringify([
        r.body,
        await db.company.findMany(),
        await db.syncJob.findMany(),
        calls.map((c) => c.body),
      ]);
      expect(everywhere).not.toContain('key-ABCD1234');
      expect(everywhere).not.toContain('secret-XYZ-987');
    });

    it('a second save does not queue a second setup', async () => {
      await create(WAITING).expect(201);
      await connect().expect(200);
      await connect({ ...CONNECT, apiKey: 'another-key', apiSecret: 'another-secret' }).expect(200);
      expect(await db.syncJob.count()).toBe(1);
    });

    it('stays waiting when the connection fails its checks', async () => {
      await create(WAITING).expect(201);
      connectionOk = false;
      const r = await connect().expect(400);
      expect(r.body.error.message).toMatch(/Could not reach ERPNext/);
      const now = await company();
      expect(now.erpBaseUrl).toBeNull();
      expect(await db.syncJob.count()).toBe(0);
      connectionOk = true;
      await connect().expect(200);
      expect(await db.syncJob.count()).toBe(1);
    });

    it('the site name can be corrected when the key is saved, but not to one that belongs to another company', async () => {
      const made = await create(WAITING).expect(201);
      const connectHere = (body: object) =>
        connect(body).set('X-Company-Id', made.body.data.id as string);
      await db.company.create({
        data: {
          name: 'Other Co',
          abbreviation: 'OTH',
          legalName: 'Other Co',
          gstin: '24AAPFU0939F2Z0',
          pan: 'AAPFU0939F',
          stateCode: '24',
          addressLine1: 'x',
          city: 'Surat',
          pincode: '395003',
          booksStartDate: new Date('2026-12-01T00:00:00Z'),
          erpSiteName: 'taken.example.com',
          erpBaseUrl: 'http://erp.test',
        },
      });
      const taken = await connectHere({ ...CONNECT, siteName: 'Taken.Example.com' }).expect(409);
      expect(taken.body.error.message).toMatch(/already used by "Other Co"/);
      expect(connectionCalls).toHaveLength(0);
      const fixed = await connectHere({ ...CONNECT, siteName: 'skt2.example.com' }).expect(200);
      expect(fixed.body.data.connection.siteName).toBe('skt2.example.com');
    });

    it('a company made the old way (key given at once) is not waiting', async () => {
      const r = await create().expect(201);
      expect(r.body.data.awaitingConnection).toBe(false);
    });

    it('a company on the shared site (no address, no site name) is not waiting either', async () => {
      await create().expect(201);
      await db.company.updateMany({ data: { erpBaseUrl: null, erpSiteName: null } });
      const r = await http().get('/api/companies/current').set('Authorization', auth).expect(200);
      expect(r.body.data.awaitingConnection).toBe(false);
    });
  });

  describe('REQ-COM-017: create the ERPNext site from the app', () => {
    const WAITING = { ...COMPANY, connection: undefined, erpSiteName: 'SKT.localhost' };
    const site = () => http().post('/api/companies/current/site').set('Authorization', auth);

    beforeEach(() => {
      siteState = 'creating';
    });

    it("asks for the company's own site, in lower case, and waits while it is made", async () => {
      await create(WAITING).expect(201);
      const res = await site().expect(200);
      expect(res.body.data).toEqual({ available: true, state: 'creating' });
      const call = connectionCalls.at(-1)!;
      expect(call).toMatchObject({ method: 'POST', path: '/connection/site' });
      expect(call.body).toEqual({ siteName: 'skt.localhost' });
      expect(call.ctx.tenantId).toBe((await company()).id);
      expect(await db.syncJob.count()).toBe(0);

      const status = await http()
        .get('/api/companies/current/site')
        .set('Authorization', auth)
        .expect(200);
      expect(status.body.data).toEqual({ available: true, state: 'creating' });
    });

    it('starts setup once the key is kept, without the key ever passing through here', async () => {
      await create(WAITING).expect(201);
      siteState = 'connected';
      const res = await site().expect(200);
      expect(res.body.data).toEqual({ available: true, state: 'connected' });
      expect(await company()).toMatchObject({
        erpBaseUrl: 'http://skt.localhost:8080',
        erpSiteName: 'skt.localhost',
        erpKeyHint: '…1234',
      });
      expect((await jobs()).map((j) => j.operation)).toEqual(['COMPANY_SETUP']);
      // Connected now: there is nothing left to create.
      await site().expect(409);
      expect(await db.syncJob.count()).toBe(1);
    });
  });

  describe('REQ-COM-014: delete a company that has nothing saved in it', () => {
    // The company details without the connection: a company is saved first and connected later.
    const WAITING = { ...COMPANY, connection: undefined, erpSiteName: 'skt.example.com' };
    const remove = (confirmName: string, companyId?: string) => {
      const r = http().delete('/api/companies/current').set('Authorization', auth);
      return (companyId ? r.set('X-Company-Id', companyId) : r).send({ confirmName });
    };

    it('needs a login', async () => {
      await http().delete('/api/companies/current').send({ confirmName: 'x' }).expect(401);
    });

    it('wants the name typed again, and deletes nothing when it does not match', async () => {
      await create(WAITING).expect(201);
      const r = await remove('Some Other Company').expect(400);
      expect(r.body.error.message).toMatch(/not the name of this company/);
      await remove('').expect(400);
      expect(await db.company.count()).toBe(1);
    });

    it('deletes a company that was never connected, whatever the letter case of the name', async () => {
      const made = await create(WAITING).expect(201);
      const r = await remove('  shree krishna TEXTILES ').expect(200);
      expect(r.body.data).toEqual({ deleted: true, name: 'Shree Krishna Textiles' });
      expect(await db.company.count()).toBe(0);
      // the accounting service is told to forget it, so its site can be used again
      expect(connectionCalls.map((c) => `${c.method} ${c.path}`)).toEqual([
        'DELETE /connection/forget',
      ]);
      expect(connectionCalls[0].ctx.tenantId).toBe(made.body.data.id);
      await http().get('/api/companies/current').set('Authorization', auth).expect(404);
    });

    it('deletes a set-up company with its setup rows and sync jobs, and frees its names for a new one', async () => {
      const made = await create().expect(201);
      const id = made.body.data.id as string;
      await worker.drain();
      const bank = await db.companyBankAccount.create({
        data: {
          companyId: id,
          bankName: 'HDFC Bank',
          accountName: 'HDFC Current',
          accountNumber: '50200012345678',
          ifsc: 'HDFC0001234',
          isDefault: true,
        },
      });
      await db.companySettings.create({ data: { companyId: id, bankTransferAccountId: bank.id } });
      await db.documentCounter.create({ data: { companyId: id, prefix: 'INV', lastNumber: 0 } });
      await remove('Shree Krishna Textiles').expect(200);
      expect(await db.company.count()).toBe(0);
      expect(await db.companyBankAccount.count()).toBe(0);
      expect(await db.companySettings.count()).toBe(0);
      expect(await db.documentCounter.count()).toBe(0);
      expect(await db.syncJob.count()).toBe(0);
      // the same name, GSTIN, short code and site can be used again
      await create({ ...WAITING }).expect(201);
    });

    it('refuses a company that already has records, and says what is in it', async () => {
      const made = await create(WAITING).expect(201);
      await db.itemAttribute.createMany({
        data: [
          { companyId: made.body.data.id, name: 'Colour' },
          { companyId: made.body.data.id, name: 'Width' },
        ],
      });
      const r = await remove('Shree Krishna Textiles').expect(409);
      expect(r.body.error.message).toMatch(/already has saved records \(2 item attributes\)/);
      expect(r.body.error.message).toMatch(/Books have to be kept/);
      expect(await db.company.count()).toBe(1);
      expect(connectionCalls).toHaveLength(0);
    });

    it('refuses while its setup is being sent to ERPNext right now', async () => {
      await create().expect(201);
      await db.syncJob.updateMany({ data: { status: 'PROCESSING', lockedAt: new Date(), lockedBy: 'w' } });
      const r = await remove('Shree Krishna Textiles').expect(409);
      expect(r.body.error.message).toMatch(/being sent to ERPNext right now/);
      expect(await db.company.count()).toBe(1);
    });

    it('deletes only the company asked for when there are several', async () => {
      const first = await create(WAITING).expect(201);
      const second = await create({
        ...WAITING,
        name: 'Other Co',
        abbreviation: 'oth',
        gstin: '24AAPFU0939F2Z0',
        erpSiteName: 'other.example.com',
      }).expect(201);
      await remove('Other Co', second.body.data.id).expect(200);
      const left = await db.company.findMany();
      expect(left.map((c) => c.id)).toEqual([first.body.data.id]);
    });

    it('still deletes when the accounting service cannot be told', async () => {
      await create(WAITING).expect(201);
      connectionOk = false; // the accounting service refuses every connection call
      await remove('Shree Krishna Textiles').expect(200);
      expect(await db.company.count()).toBe(0);
    });
  });
});
