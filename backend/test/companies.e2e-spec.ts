/**
 * Company setup end-to-end against a real PostgreSQL (REQ-COM-001..007), with the accounting
 * engine (Wrapper) replaced by a recorder. Needs TEST_DATABASE_URL; skipped without it.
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
};

interface Call {
  method: string;
  path: string;
  ctx: CallContext;
  body: Record<string, unknown>;
}

describe.skipIf(!DB)('Company setup (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let auth: string;
  const calls: Call[] = [];
  let engineDown = false;

  const engine = {
    ready: async () => ({ status: 'ready', checks: {} }),
    request: async (
      method: string,
      path: string,
      ctx: CallContext,
      body: Record<string, unknown>,
    ) => {
      calls.push({ method, path, ctx, body });
      if (engineDown)
        throw new AppError(
          ErrorCode.ACCOUNTING_ENGINE_ERROR,
          'Accounting service is unreachable',
          HttpStatus.BAD_GATEWAY,
          true,
        );
      return { companyRef: body.companyName, status: 'READY' };
    },
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: DB,
      ACCOUNTING_ENGINE_URL: 'http://wrapper.test/api/v1',
      AUTH_JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-1234',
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
  });

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    await db.company.deleteMany();
    await db.refreshSession.deleteMany();
    await db.user.deleteMany();
    await createFirstAdmin(db, ADMIN);
    const res = await http()
      .post('/api/auth/login')
      .send({ email: ADMIN.email, password: ADMIN.password });
    auth = `Bearer ${res.body.data.accessToken}`;
    calls.length = 0;
    engineDown = false;
  });

  const create = (body: object = COMPANY) =>
    http().post('/api/companies').set('Authorization', auth).send(body);

  describe('REQ-COM-001 admin creates the company; accounting is set up automatically', () => {
    it('needs a login', async () => {
      await http().post('/api/companies').send(COMPANY).expect(401);
    });

    it('saves the company and calls the accounting engine with the company as tenant', async () => {
      const res = await create().expect(201);
      const c = res.body.data;
      expect(c).toMatchObject({
        name: 'Shree Krishna Textiles',
        abbreviation: 'SKT',
        gstin: '24AAPFU0939F1Z1',
        pan: 'AAPFU0939F',
        stateCode: '24',
        email: 'accounts@example.com',
        booksStartDate: '2026-12-01',
        currency: 'INR',
        setupStatus: 'READY',
        setupError: null,
      });
      expect(calls).toHaveLength(1);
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
      const me = await db.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
      expect((await db.company.findFirstOrThrow()).createdById).toBe(me.id);
      await http().get('/api/companies/current').set('Authorization', auth).expect(200);
    });
  });

  it('REQ-COM-002: a second company is refused', async () => {
    await create().expect(201);
    const res = await create({ ...COMPANY, name: 'Another', gstin: '24AAPFU0939F2Z0' }).expect(409);
    expect(res.body.error.code).toBe('CONFLICT_STATE');
    expect(await db.company.count()).toBe(1);
  });

  describe('REQ-COM-003 GSTIN required and checked', () => {
    it('missing GSTIN is 400', async () => {
      const noGstin: Partial<typeof COMPANY> = { ...COMPANY };
      delete noGstin.gstin;
      await create(noGstin).expect(400);
    });
    it('wrong check digit or state mismatch is 400 with reasons; nothing saved', async () => {
      const bad = await create({ ...COMPANY, gstin: '24AAPFU0939F1Z2' }).expect(400);
      expect(bad.body.error.details[0].issue).toMatch(/check digit/);
      const mismatch = await create({ ...COMPANY, stateCode: '27' }).expect(400);
      expect(mismatch.body.error.details.map((d: { issue: string }) => d.issue)).toContain(
        'first 2 digits of the GSTIN must match the state code',
      );
      expect(await db.company.count()).toBe(0);
      expect(calls).toHaveLength(0);
    });
  });

  it('REQ-COM-005: the books start date is required and stored as a date', async () => {
    const noDate: Partial<typeof COMPANY> = { ...COMPANY };
    delete noDate.booksStartDate;
    await create(noDate).expect(400);
    await create({ ...COMPANY, booksStartDate: '01-12-2026' }).expect(400);
  });

  describe('REQ-COM-006 only contact details change', () => {
    it('updates address/phone/email in accounting first, then here', async () => {
      await create().expect(201);
      calls.length = 0;
      const res = await http()
        .patch('/api/companies/current')
        .set('Authorization', auth)
        .send({
          addressLine1: 'New Road',
          city: 'Surat',
          pincode: '395007',
          email: 'New@Example.com',
        })
        .expect(200);
      expect(res.body.data).toMatchObject({
        addressLine1: 'New Road',
        pincode: '395007',
        email: 'new@example.com',
        phone: null,
        name: 'Shree Krishna Textiles',
      });
      expect(calls[0]).toMatchObject({ method: 'PUT', path: '/companies/current/contact' });
    });

    it('locked fields cannot be sent', async () => {
      await create().expect(201);
      await http()
        .patch('/api/companies/current')
        .set('Authorization', auth)
        .send({ addressLine1: 'X', city: 'Surat', pincode: '395007', name: 'Renamed' })
        .expect(400);
      await http()
        .patch('/api/companies/current')
        .set('Authorization', auth)
        .send({ addressLine1: 'X', city: 'Surat', pincode: '395007', gstin: '27AAPFU0939F1ZV' })
        .expect(400);
      expect((await db.company.findFirstOrThrow()).name).toBe('Shree Krishna Textiles');
    });

    it('if accounting refuses the change, nothing changes here', async () => {
      await create().expect(201);
      engineDown = true;
      await http()
        .patch('/api/companies/current')
        .set('Authorization', auth)
        .send({ addressLine1: 'New Road', city: 'Surat', pincode: '395007' })
        .expect(502);
      expect((await db.company.findFirstOrThrow()).addressLine1).toBe('Plot 12, Ring Road');
    });
  });

  describe('REQ-COM-007 failure is saved and can be retried', () => {
    it('engine down → FAILED with reason; retry → READY with the same idempotency key', async () => {
      engineDown = true;
      const res = await create().expect(201);
      expect(res.body.data).toMatchObject({
        setupStatus: 'FAILED',
        setupError: 'ACCOUNTING_ENGINE_ERROR: Accounting service is unreachable',
      });
      engineDown = false;
      const retry = await http()
        .post('/api/companies/current/retry-setup')
        .set('Authorization', auth)
        .expect(200);
      expect(retry.body.data).toMatchObject({ setupStatus: 'READY', setupError: null });
      expect(calls[0].ctx.idempotencyKey).toBe(calls[1].ctx.idempotencyKey);
      await http()
        .post('/api/companies/current/retry-setup')
        .set('Authorization', auth)
        .expect(409);
    });

    it('contact changes while FAILED are saved here and sent with the retry', async () => {
      engineDown = true;
      await create().expect(201);
      calls.length = 0;
      await http()
        .patch('/api/companies/current')
        .set('Authorization', auth)
        .send({ addressLine1: 'New Road', city: 'Surat', pincode: '395007' })
        .expect(200);
      expect(calls).toHaveLength(0);
      engineDown = false;
      await http()
        .post('/api/companies/current/retry-setup')
        .set('Authorization', auth)
        .expect(200);
      expect(calls[0].body.addressLine1).toBe('New Road');
    });
  });

  it('GET /companies/current is 404 before setup', async () => {
    await http().get('/api/companies/current').set('Authorization', auth).expect(404);
  });
});
