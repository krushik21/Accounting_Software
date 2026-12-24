/**
 * Customers end-to-end against a real PostgreSQL (REQ-CUS-001..008; ADR-007 outbox).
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

describe.skipIf(!DB)('Customers (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  let downOn: string | undefined;
  let customerGroupId: string;
  let territoryId: string;
  let paymentTermsId: string;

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
  const patch = (url: string, body: object) =>
    http().patch(url).set('Authorization', auth).send(body);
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
    const pt = await post('/api/masters/payment-terms', { name: 'Net 30 Days', creditDays: 30 }).expect(201);
    paymentTermsId = pt.body.data.id;
    await worker.drain();

    await put('/api/masters/settings', {
      defaultCustomerGroupId: customerGroupId,
      defaultTerritoryId: territoryId,
    }).expect(200);
    await worker.drain();
  });

  it('creates registered customer using default group/territory, credit limit, addresses, contacts, bank account, and syncs (REQ-CUS-001..005, 008)', async () => {
    const created = await post('/api/customers', {
      name: 'Meera Garments Pvt Ltd',
      customerType: 'COMPANY',
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAACR5055K1ZD',
      paymentTermsId,
      creditLimit: 500000,
      addresses: [
        {
          addressType: 'BILLING',
          line1: '18 Textile Tower',
          city: 'Surat',
          stateCode: '24',
          pincode: '395002',
          isPrimary: true,
        },
        {
          addressType: 'SHIPPING',
          line1: 'Warehouse 3, Sachin',
          city: 'Surat',
          stateCode: '24',
          pincode: '394230',
          isPrimary: true,
        },
      ],
      contacts: [
        {
          firstName: 'Meera',
          lastName: 'Shah',
          email: 'meera@garments.in',
          mobile: '9876543210',
          isPrimary: true,
        },
      ],
    }).expect(201);

    const cust = created.body.data;
    expect(cust.code).toBe('CUST-0001');
    expect(cust.pan).toBe('AAACR5055K');
    expect(cust.creditLimit).toBe(500000);
    expect(cust.customerGroup.id).toBe(customerGroupId);
    expect(cust.territory.id).toBe(territoryId);
    await worker.drain();

    await post(`/api/customers/${cust.id}/bank-accounts`, {
      bankName: 'HDFC Bank',
      accountHolderName: 'Meera Garments Pvt Ltd',
      accountNumber: '50200098765432',
      ifsc: 'HDFC0001234',
      isDefault: true,
    }).expect(201);
    await worker.drain();

    const after = await get(`/api/customers/${cust.id}`).expect(200);
    expect(after.body.data.syncStatus).toBe('SUCCESS');
    expect(after.body.data.erpName).toBe('Meera Garments Pvt Ltd');
    expect(after.body.data.addresses[0].erpName).toBeTruthy();
    expect(after.body.data.contacts[0].erpName).toBeTruthy();
    expect(after.body.data.bankAccounts[0].syncStatus).toBe('SUCCESS');
  });

  it('validates GSTIN/PAN, duplicate name, and primary billing address (REQ-CUS-001, 002)', async () => {
    const baseAddr = [{ addressType: 'BILLING', line1: '10 Main Rd', city: 'Surat', stateCode: '24', pincode: '395001', isPrimary: true }];

    await post('/api/customers', {
      name: 'No Gstin Co',
      customerType: 'COMPANY',
      gstCategory: 'REGISTERED_REGULAR',
      addresses: baseAddr,
    }).expect(400);

    await post('/api/customers', {
      name: 'Unreg With Gstin',
      customerType: 'INDIVIDUAL',
      gstCategory: 'UNREGISTERED',
      gstin: '24AAACR5055K1ZD',
      addresses: baseAddr,
    }).expect(400);

    const unreg = await post('/api/customers', {
      name: 'Retail Buyer',
      customerType: 'INDIVIDUAL',
      gstCategory: 'UNREGISTERED',
      pan: 'ABCPK1234F',
      addresses: baseAddr,
    }).expect(201);
    expect(unreg.body.data.code).toBe('CUST-0001');
    expect(unreg.body.data.pan).toBe('ABCPK1234F');

    await post('/api/customers', {
      name: 'Retail Buyer',
      customerType: 'INDIVIDUAL',
      gstCategory: 'UNREGISTERED',
      addresses: baseAddr,
    }).expect(409);

    await post('/api/customers', {
      name: 'No Billing Addr',
      customerType: 'INDIVIDUAL',
      gstCategory: 'UNREGISTERED',
      addresses: [{ addressType: 'SHIPPING', line1: 'Plot 1', city: 'Surat', stateCode: '24', pincode: '395001', isPrimary: true }],
    }).expect(400);
  });

  it('stores TCS and customer-TDS settings and rejects half-filled ones (party-level tax flags)', async () => {
    const baseAddr = [{ addressType: 'BILLING', line1: '10 Main Rd', city: 'Surat', stateCode: '24', pincode: '395001', isPrimary: true }];
    const base = { customerType: 'INDIVIDUAL', gstCategory: 'UNREGISTERED', pan: 'ABCPK1234F', addresses: baseAddr };

    // TCS flagged without section/rate -> 400, naming both fields
    const bad = await post('/api/customers', { ...base, name: 'Scrap Buyer', tcsApplicable: true }).expect(400);
    expect(JSON.stringify(bad.body)).toContain('tcsSection');
    // section given while TCS is off -> 400
    await post('/api/customers', { ...base, name: 'Scrap Buyer', tcsSection: '206C(1)', tcsRate: 1 }).expect(400);
    // customer deducts TDS without a section -> 400
    await post('/api/customers', { ...base, name: 'Big Buyer', deductsTds: true }).expect(400);

    const ok = await post('/api/customers', {
      ...base,
      name: 'Scrap Buyer',
      tcsApplicable: true,
      tcsSection: '206C(1)',
      tcsRate: 1,
      deductsTds: true,
      deductsTdsSection: '194Q',
    }).expect(201);
    expect(ok.body.data).toMatchObject({
      tcsApplicable: true,
      tcsSection: '206C(1)',
      tcsRate: 1,
      deductsTds: true,
      deductsTdsSection: '194Q',
    });

    // switching TCS off clears section and rate
    const off = await patch(`/api/customers/${ok.body.data.id}`, { tcsApplicable: false }).expect(400);
    expect(JSON.stringify(off.body)).toContain('tcsSection');
    const cleared = await patch(`/api/customers/${ok.body.data.id}`, {
      tcsApplicable: false,
      tcsSection: null,
      tcsRate: null,
    }).expect(200);
    expect(cleared.body.data).toMatchObject({ tcsApplicable: false, tcsSection: null, tcsRate: null });
  });

  it('manages bank accounts default switch, search filters, disable/enable, lock rule, and retry-sync (REQ-CUS-004, 006..008)', async () => {
    const res = await post('/api/customers', {
      name: 'Beta Apparels',
      customerType: 'COMPANY',
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAPFU0939F1Z1',
      addresses: [{ addressType: 'BILLING', line1: 'Plot 5', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true }],
    }).expect(201);
    const custId = res.body.data.id;
    await worker.drain();

    const b1 = await post(`/api/customers/${custId}/bank-accounts`, {
      bankName: 'HDFC Bank',
      accountHolderName: 'Beta Apparels',
      accountNumber: '111122223333',
      ifsc: 'HDFC0001234',
      isDefault: true,
    }).expect(201);
    const b2 = await post(`/api/customers/${custId}/bank-accounts`, {
      bankName: 'ICICI Bank',
      accountHolderName: 'Beta Apparels',
      accountNumber: '444455556666',
      ifsc: 'ICIC0001234',
      isDefault: true,
    }).expect(201);
    await post(`/api/customers/${custId}/bank-accounts`, {
      bankName: 'ICICI Bank',
      accountHolderName: 'Beta Apparels',
      accountNumber: '444455556666',
      ifsc: 'ICIC0001234',
    }).expect(409);

    const banks = await get(`/api/customers/${custId}/bank-accounts`).expect(200);
    expect(banks.body.data.find((b: { id: string }) => b.id === b1.body.data.id).isDefault).toBe(false);
    expect(banks.body.data.find((b: { id: string }) => b.id === b2.body.data.id).isDefault).toBe(true);

    const list = await get('/api/customers?search=Beta&gstCategory=REGISTERED_REGULAR').expect(200);
    expect(list.body.data.total).toBe(1);

    const dis = await post(`/api/customers/${custId}/disable`).expect(200);
    expect(dis.body.data.isActive).toBe(false);
    const en = await post(`/api/customers/${custId}/enable`).expect(200);
    expect(en.body.data.isActive).toBe(true);

    await db.customer.update({ where: { id: custId }, data: { isUsed: true } });
    await patch(`/api/customers/${custId}`, { gstin: '24AAACR5055K1ZD' }).expect(409);
    const renamed = await patch(`/api/customers/${custId}`, { name: 'Beta Apparels LLP', creditLimit: 250000 }).expect(200);
    expect(renamed.body.data.name).toBe('Beta Apparels LLP');
    expect(renamed.body.data.creditLimit).toBe(250000);
    await worker.drain();

    downOn = '/customers/';
    await patch(`/api/customers/${custId}`, { creditLimit: 300000 }).expect(200);
    await worker.drain();
    const failed = await get(`/api/customers/${custId}`).expect(200);
    expect(['FAILED', 'RETRY_REQUIRED']).toContain(failed.body.data.syncStatus);

    downOn = undefined;
    await post(`/api/customers/${custId}/retry-sync`).expect(200);
    await worker.drain();
    const recovered = await get(`/api/customers/${custId}`).expect(200);
    expect(recovered.body.data.syncStatus).toBe('SUCCESS');
  });
});
