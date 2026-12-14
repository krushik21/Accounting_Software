/**
 * Company setup through the Wrapper API (REQ-COM-001..007): service auth, tenant header,
 * validation, and the full flow against a fake ERPNext. Needs TEST_DATABASE_URL (Wrapper DB with
 * migrations applied); skipped without it.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { exportSPKI, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import request from 'supertest';
import { ErpNextClient } from '../src/erpnext/erpnext.client.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { FakeErpNext } from './support/fake-erpnext.js';

const DB = process.env.TEST_DATABASE_URL;
const BODY = {
  companyName: 'Shree Krishna Textiles',
  abbreviation: 'SKT',
  legalName: 'Shree Krishna Textiles Pvt Ltd',
  gstin: '24AAPFU0939F1ZV',
  pan: 'AAPFU0939F',
  stateCode: '24',
  addressLine1: 'Ring Road',
  city: 'Surat',
  pincode: '395003',
  booksStartDate: '2026-12-01',
};

describe.skipIf(!DB)('Companies (Wrapper e2e)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let key: CryptoKey;
  let erp: FakeErpNext;

  const token = (tid: string) =>
    new SignJWT({ tid })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('main-backend')
      .setAudience('erpnext-wrapper')
      .setIssuedAt()
      .setExpirationTime('2m')
      .setJti(crypto.randomUUID())
      .sign(key);

  async function call(
    method: 'post' | 'get' | 'put',
    path: string,
    tid: string,
    body?: object,
    status?: number,
  ) {
    const r = request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${await token(tid)}`)
      .set('X-Tenant-Id', tid);
    const sent = body ? r.send(body) : r;
    return status ? sent.expect(status) : sent;
  }

  beforeAll(async () => {
    const pair = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
    key = pair.privateKey;
    Object.assign(process.env, {
      WRAPPER_DATABASE_URL: DB,
      ERPNEXT_BASE_URL: 'http://erp.test',
      ERPNEXT_SITE_NAME: 'accounting.localhost',
      SERVICE_AUTH_ALLOWED_ISSUERS: 'main-backend',
      SERVICE_AUTH_PUBLIC_KEY_MAIN_BACKEND: await exportSPKI(pair.publicKey),
    });
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: DB! }) });
    erp = new FakeErpNext();
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ErpNextClient)
      .useValue(erp)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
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
    await db.tenant.deleteMany();
    erp.docs.clear();
    erp.writes = [];
    erp.failOn = undefined;
  });

  it('needs a service token', async () => {
    await request(app.getHttpServer()).post('/api/v1/companies').send(BODY).expect(401);
  });

  it('REQ-COM-001: creates the company and registers the tenant', async () => {
    const res = await call('post', '/companies', 'tenant-a', BODY, 201);
    expect(res.body.data).toEqual({
      companyRef: 'Shree Krishna Textiles',
      financialYear: '2026-2027',
      status: 'READY',
    });
    expect(await db.tenant.findUnique({ where: { tenantId: 'tenant-a' } })).toMatchObject({
      erpCompany: 'Shree Krishna Textiles',
      status: 'ACTIVE',
    });
    const cur = await call('get', '/companies/current', 'tenant-a', undefined, 200);
    expect(cur.body.data.companyRef).toBe('Shree Krishna Textiles');
  });

  it('validates the body', async () => {
    const res = await call(
      'post',
      '/companies',
      'tenant-a',
      {
        ...BODY,
        pincode: '12',
        abbreviation: 'lower',
      },
      400,
    );
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('REQ-COM-007: ERPNext down → error, nothing registered; retry succeeds once', async () => {
    erp.failOn = 'insert:Company';
    await call('post', '/companies', 'tenant-a', BODY, 502);
    expect(await db.tenant.count()).toBe(0);
    erp.failOn = undefined;
    await call('post', '/companies', 'tenant-a', BODY, 201);
    await call('post', '/companies', 'tenant-a', BODY, 201);
    expect(erp.writes.filter((w) => w.startsWith('insert:Company'))).toHaveLength(1);
  });

  it('REQ-COM-006: updates contact details; unknown tenant is 404', async () => {
    await call('post', '/companies', 'tenant-a', BODY);
    await call(
      'put',
      '/companies/current/contact',
      'tenant-a',
      {
        addressLine1: 'New Road',
        city: 'Surat',
        pincode: '395007',
      },
      200,
    );
    await call(
      'put',
      '/companies/current/contact',
      'tenant-x',
      {
        addressLine1: 'X',
        city: 'Y',
        pincode: '395007',
      },
      404,
    );
  });
});
