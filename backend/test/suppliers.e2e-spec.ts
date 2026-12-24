/**
 * Suppliers end-to-end against a real PostgreSQL (REQ-SUP-001..011; ADR-007 outbox).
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

describe.skipIf(!DB)('Suppliers (e2e, real database)', () => {
  let app: INestApplication;
  let db: PrismaClient;
  let worker: SyncWorkerService;
  let auth: string;
  const calls: Call[] = [];
  let downOn: string | undefined;
  let supplierGroupId: string;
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
      if (path === '/tds-sections') {
        return {
          payableAccount: 'TDS Payable - SKT',
          sections: [
            {
              name: '194C - Individual/HUF',
              categoryName: '194C - Individual/HUF',
              rates: [
                {
                  rate: 1,
                  singleThreshold: 30000,
                  cumulativeThreshold: 100000,
                  fromDate: '2025-04-01',
                  toDate: '2026-03-31',
                },
              ],
            },
            {
              name: '194J - Professional',
              categoryName: '194J - Professional',
              rates: [
                {
                  rate: 10,
                  singleThreshold: 30000,
                  cumulativeThreshold: 30000,
                  fromDate: '2025-04-01',
                  toDate: '2026-03-31',
                },
              ],
            },
          ],
        };
      }
      if (path.startsWith('/tds-sections/') && path.endsWith('/account')) {
        return { name: decodeURIComponent(path.split('/')[2]), account: body.account };
      }
      if (path.includes('/bank-accounts/')) {
        return { erpBankAccount: `${body.accountNumber} - ${body.bankName}` };
      }
      if (path.startsWith('/suppliers/')) {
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

  async function cleanSuppliers() {
    await db.syncJob.deleteMany();
    await db.supplierBankAccount.deleteMany();
    await db.supplierContact.deleteMany();
    await db.supplierAddress.deleteMany();
    await db.supplier.deleteMany();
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
    await cleanSuppliers();
    await db?.companySettings.deleteMany();
    await db?.paymentTermsTemplate.deleteMany();
    await db?.masterListEntry.deleteMany();
    await app?.close();
    await db?.$disconnect();
  });

  beforeEach(async () => {
    calls.length = 0;
    await cleanSuppliers();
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

    const sg = await post('/api/masters/lists/SUPPLIER_GROUP', { name: 'Fabric Mills' }).expect(201);
    supplierGroupId = sg.body.data.id;
    const pt = await post('/api/masters/payment-terms', {
      name: 'Net 30 Days',
      creditDays: 30,
    }).expect(201);
    paymentTermsId = pt.body.data.id;
    await worker.drain();
  });

  it('imports TDS sections idempotently and sets TDS Payable ledger (REQ-SUP-001)', async () => {
    const first = await post('/api/tds-sections/import').expect(200);
    expect(first.body.data).toEqual({ total: 2, imported: 2 });

    const second = await post('/api/tds-sections/import').expect(200);
    expect(second.body.data).toEqual({ total: 2, imported: 0 });

    await put('/api/tds-sections/ledger', { tdsPayableLedger: 'TDS Payable - SKT' }).expect(200);
    const list = await get('/api/tds-sections').expect(200);
    expect(list.body.data.tdsPayableLedger).toBe('TDS Payable - SKT');
    expect(list.body.data.sections).toHaveLength(2);
    expect(list.body.data.sections[0].rates).toHaveLength(1);
  });

  it('loads TDS sections and the TDS Payable ledger by itself on first use', async () => {
    const list = await get('/api/tds-sections').expect(200);
    expect(list.body.data.tdsPayableLedger).toBe('TDS Payable - SKT');
    expect(list.body.data.sections.length).toBeGreaterThanOrEqual(2);
    // A ledger the company chose is not replaced.
    await put('/api/tds-sections/ledger', { tdsPayableLedger: 'My TDS - SKT' }).expect(200);
    expect((await get('/api/tds-sections').expect(200)).body.data.tdsPayableLedger).toBe(
      'My TDS - SKT',
    );
  });

  it('stores a lower-deduction certificate (s.197) and rejects incomplete or section-less ones', async () => {
    await post('/api/tds-sections/import').expect(200);
    await put('/api/tds-sections/ledger', { tdsPayableLedger: 'TDS Payable - SKT' }).expect(200);
    const tdsId = (await get('/api/tds-sections').expect(200)).body.data.sections[0].id;
    const addr = [{ addressType: 'BILLING', line1: '1 Mill Rd', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true }];
    const base = { supplierType: 'COMPANY', supplierGroupId, gstCategory: 'REGISTERED_REGULAR', gstin: '24AAACR5055K1ZD', addresses: addr };
    const cert = { tdsLowerCertNo: 'LDC-2026/77', tdsLowerRate: 0.5, tdsLowerValidFrom: '2026-04-01', tdsLowerValidTo: '2027-03-31' };

    // certificate without a TDS section -> 400
    await post('/api/suppliers', { ...base, name: 'Cert No Section', ...cert }).expect(400);
    // partial certificate -> 400
    await post('/api/suppliers', { ...base, name: 'Cert Partial', tdsCategoryId: tdsId, tdsLowerCertNo: 'LDC-1' }).expect(400);
    // dates backwards -> 400
    await post('/api/suppliers', { ...base, name: 'Cert Backwards', tdsCategoryId: tdsId, ...cert, tdsLowerValidTo: '2026-01-01' }).expect(400);

    const ok = await post('/api/suppliers', { ...base, name: 'Cert Supplier', tdsCategoryId: tdsId, ...cert }).expect(201);
    expect(ok.body.data).toMatchObject({ tdsLowerCertNo: 'LDC-2026/77', tdsLowerRate: 0.5 });
    expect(ok.body.data.tdsLowerValidTo.slice(0, 10)).toBe('2027-03-31');

    // removing the TDS section while the certificate stays -> 400
    await patch(`/api/suppliers/${ok.body.data.id}`, { tdsCategoryId: null }).expect(400);
    // clearing the whole certificate is fine
    const cleared = await patch(`/api/suppliers/${ok.body.data.id}`, {
      tdsLowerCertNo: null, tdsLowerRate: null, tdsLowerValidFrom: null, tdsLowerValidTo: null,
    }).expect(200);
    expect(cleared.body.data.tdsLowerCertNo).toBeNull();
  });

  it('creates registered supplier with auto-code, PAN extraction, addresses, contacts, bank account, and syncs (REQ-SUP-002..007)', async () => {
    await post('/api/tds-sections/import').expect(200);
    await put('/api/tds-sections/ledger', { tdsPayableLedger: 'TDS Payable - SKT' }).expect(200);
    const tdsList = await get('/api/tds-sections').expect(200);
    const tdsId = tdsList.body.data.sections[0].id;

    const created = await post('/api/suppliers', {
      name: 'Ramesh Textiles Pvt Ltd',
      supplierType: 'COMPANY',
      supplierGroupId,
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAACR5055K1ZD',
      paymentTermsId,
      tdsCategoryId: tdsId,
      msmeType: 'SMALL',
      udyamNo: 'UDYAM-GJ-22-0012345',
      addresses: [
        {
          addressType: 'BILLING',
          line1: '42 Textile Market',
          city: 'Surat',
          stateCode: '24',
          pincode: '395002',
          isPrimary: true,
        },
        {
          addressType: 'SHIPPING',
          line1: 'Plot 8 GIDC',
          city: 'Surat',
          stateCode: '24',
          pincode: '395003',
          isPrimary: true,
        },
      ],
      contacts: [
        {
          firstName: 'Ramesh',
          lastName: 'Patel',
          email: 'ramesh@textiles.in',
          mobile: '9876543210',
          isPrimary: true,
        },
      ],
    }).expect(201);

    const sup = created.body.data;
    expect(sup.code).toBe('SUPP-0001');
    expect(sup.pan).toBe('AAACR5055K');
    expect(sup.addresses).toHaveLength(2);
    expect(sup.contacts).toHaveLength(1);

    await worker.drain();

    await post(`/api/suppliers/${sup.id}/bank-accounts`, {
      bankName: 'HDFC Bank',
      accountHolderName: 'Ramesh Textiles Pvt Ltd',
      accountNumber: '50200012345678',
      ifsc: 'HDFC0001234',
      branch: 'Ring Road',
      isDefault: true,
    }).expect(201);

    await worker.drain();
    const after = await get(`/api/suppliers/${sup.id}`).expect(200);
    expect(after.body.data.syncStatus).toBe('SUCCESS');
    expect(after.body.data.erpName).toBe('Ramesh Textiles Pvt Ltd');
    expect(after.body.data.addresses[0].erpName).toBeTruthy();
    expect(after.body.data.contacts[0].erpName).toBeTruthy();
    expect(after.body.data.bankAccounts[0].syncStatus).toBe('SUCCESS');
    expect(after.body.data.bankAccounts[0].erpBankAccount).toBe('50200012345678 - HDFC Bank');
  });

  it('validates GSTIN/PAN rules, duplicate GSTIN, and primary billing address (REQ-SUP-004, REQ-SUP-005)', async () => {
    const baseAddr = [{ addressType: 'BILLING', line1: '10 Main Rd', city: 'Surat', stateCode: '24', pincode: '395001', isPrimary: true }];

    // Registered without GSTIN -> 400
    await post('/api/suppliers', {
      name: 'No Gstin Co',
      supplierType: 'COMPANY',
      supplierGroupId,
      gstCategory: 'REGISTERED_REGULAR',
      addresses: baseAddr,
    }).expect(400);

    // Unregistered with GSTIN -> 400
    await post('/api/suppliers', {
      name: 'Unreg With Gstin',
      supplierType: 'INDIVIDUAL',
      supplierGroupId,
      gstCategory: 'UNREGISTERED',
      gstin: '24AAACR5055K1ZD',
      addresses: baseAddr,
    }).expect(400);

    // Unregistered without GSTIN + typed PAN -> 201 (SUPP-0001)
    const unreg = await post('/api/suppliers', {
      name: 'Local Job Worker',
      supplierType: 'INDIVIDUAL',
      supplierGroupId,
      gstCategory: 'UNREGISTERED',
      pan: 'ABCPK1234F',
      reverseCharge: true,
      addresses: baseAddr,
    }).expect(201);
    expect(unreg.body.data.code).toBe('SUPP-0001');
    expect(unreg.body.data.pan).toBe('ABCPK1234F');
    expect(unreg.body.data.reverseCharge).toBe(true);

    // Registered with valid GSTIN -> 201 (SUPP-0002)
    await post('/api/suppliers', {
      name: 'Reg Supplier One',
      supplierType: 'COMPANY',
      supplierGroupId,
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAACR5055K1ZD',
      addresses: baseAddr,
    }).expect(201);

    // Duplicate supplier name -> 409
    await post('/api/suppliers', {
      name: 'Reg Supplier One',
      supplierType: 'COMPANY',
      supplierGroupId,
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAACR5055K1ZD',
      addresses: baseAddr,
    }).expect(409);

    // Missing primary billing address -> 400
    await post('/api/suppliers', {
      name: 'No Billing Addr',
      supplierType: 'INDIVIDUAL',
      supplierGroupId,
      gstCategory: 'UNREGISTERED',
      addresses: [
        { addressType: 'SHIPPING', line1: 'Plot 1', city: 'Surat', stateCode: '24', pincode: '395001', isPrimary: true },
      ],
    }).expect(400);
  });

  it('manages bank accounts default switch, search filters, disable/enable, lock rule, and retry-sync (REQ-SUP-007..011)', async () => {
    const supRes = await post('/api/suppliers', {
      name: 'Alpha Yarns',
      supplierType: 'COMPANY',
      supplierGroupId,
      gstCategory: 'REGISTERED_REGULAR',
      gstin: '24AAPFU0939F1Z1',
      addresses: [
        { addressType: 'BILLING', line1: 'Plot 5', city: 'Surat', stateCode: '24', pincode: '395002', isPrimary: true },
      ],
    }).expect(201);
    const supId = supRes.body.data.id;
    await worker.drain();

    // Bank accounts: add two, second as default clears first
    const b1 = await post(`/api/suppliers/${supId}/bank-accounts`, {
      bankName: 'HDFC Bank',
      accountHolderName: 'Alpha Yarns',
      accountNumber: '111122223333',
      ifsc: 'HDFC0001234',
      isDefault: true,
    }).expect(201);
    const b2 = await post(`/api/suppliers/${supId}/bank-accounts`, {
      bankName: 'ICICI Bank',
      accountHolderName: 'Alpha Yarns',
      accountNumber: '444455556666',
      ifsc: 'ICIC0001234',
      isDefault: true,
    }).expect(201);
    // Duplicate account number -> 409
    await post(`/api/suppliers/${supId}/bank-accounts`, {
      bankName: 'ICICI Bank',
      accountHolderName: 'Alpha Yarns',
      accountNumber: '444455556666',
      ifsc: 'ICIC0001234',
    }).expect(409);

    const banks = await get(`/api/suppliers/${supId}/bank-accounts`).expect(200);
    expect(banks.body.data.find((b: { id: string }) => b.id === b1.body.data.id).isDefault).toBe(false);
    expect(banks.body.data.find((b: { id: string }) => b.id === b2.body.data.id).isDefault).toBe(true);

    // Search & filter
    const list = await get('/api/suppliers?search=Alpha&gstCategory=REGISTERED_REGULAR').expect(200);
    expect(list.body.data.total).toBe(1);

    // Disable & enable
    const dis = await post(`/api/suppliers/${supId}/disable`).expect(200);
    expect(dis.body.data.isActive).toBe(false);
    const en = await post(`/api/suppliers/${supId}/enable`).expect(200);
    expect(en.body.data.isActive).toBe(true);

    // Lock rule after use
    await db.supplier.update({ where: { id: supId }, data: { isUsed: true } });
    await patch(`/api/suppliers/${supId}`, { gstin: '24AAACR5055K1ZD' }).expect(409);
    const renamed = await patch(`/api/suppliers/${supId}`, { name: 'Alpha Yarns LLP' }).expect(200);
    expect(renamed.body.data.name).toBe('Alpha Yarns LLP');
    await worker.drain();

    // Retry sync after failure
    downOn = '/suppliers/';
    await patch(`/api/suppliers/${supId}`, { msmeType: 'MICRO', udyamNo: 'UDYAM-GJ-22-0099999' }).expect(200);
    await worker.drain();
    const failed = await get(`/api/suppliers/${supId}`).expect(200);
    expect(['FAILED', 'RETRY_REQUIRED']).toContain(failed.body.data.syncStatus);

    downOn = undefined;
    await post(`/api/suppliers/${supId}/retry-sync`).expect(200);
    await worker.drain();
    const recovered = await get(`/api/suppliers/${supId}`).expect(200);
    expect(recovered.body.data.syncStatus).toBe('SUCCESS');
  });
});
