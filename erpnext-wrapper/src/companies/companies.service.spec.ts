import { describe, it, expect, beforeEach } from 'vitest';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CompaniesService } from './companies.service.js';
import type { SetupCompanyDto } from './dto/company.dto.js';

type TenantRow = { tenantId: string; erpCompany: string; status: string };

function fakePrisma() {
  const rows = new Map<string, TenantRow>();
  return {
    rows,
    tenant: {
      findUnique: async ({ where }: { where: { tenantId?: string; erpCompany?: string } }) =>
        [...rows.values()].find((r) =>
          where.tenantId ? r.tenantId === where.tenantId : r.erpCompany === where.erpCompany,
        ) ?? null,
      upsert: async ({
        where,
        create,
      }: {
        where: { tenantId: string };
        create: { tenantId: string; erpCompany: string };
      }) => {
        const row = rows.get(where.tenantId) ?? { ...create, status: 'ACTIVE' };
        row.status = 'ACTIVE';
        rows.set(where.tenantId, row);
        return row;
      },
    },
  };
}

const DTO: SetupCompanyDto = {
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

describe('CompaniesService (Wrapper)', () => {
  let erp: FakeErpNext;
  let prisma: ReturnType<typeof fakePrisma>;
  let svc: CompaniesService;

  beforeEach(() => {
    erp = new FakeErpNext();
    prisma = fakePrisma();
    svc = new CompaniesService(prisma as unknown as PrismaService, erp as unknown as ErpNextClient);
  });

  it('REQ-COM-001/004/005: creates company (INR, standard India chart), FY 2026-2027 and GST address, then the tenant', async () => {
    const r = await svc.setup('t1', DTO);
    expect(r).toEqual({
      companyRef: 'Shree Krishna Textiles',
      financialYear: '2026-2027',
      status: 'READY',
    });
    const company = erp.docs.get('Company')!.get('Shree Krishna Textiles')!;
    expect(company).toMatchObject({
      abbr: 'SKT',
      default_currency: 'INR',
      country: 'India',
      chart_of_accounts: 'Standard',
    });
    expect(erp.docs.get('Fiscal Year')!.get('2026-2027')).toMatchObject({
      year_start_date: '2026-04-01',
      year_end_date: '2027-03-31',
    });
    const address = [...erp.docs.get('Address')!.values()][0];
    expect(address).toMatchObject({
      state: 'Gujarat',
      gstin: DTO.gstin,
      is_your_company_address: 1,
    });
    expect(prisma.rows.get('t1')).toMatchObject({
      erpCompany: 'Shree Krishna Textiles',
      status: 'ACTIVE',
    });
  });

  it('REQ-COM-004: on a new ERPNext site, runs ERPNext first-time setup once with the company details', async () => {
    erp.setupComplete = false;
    const r = await svc.setup('t1', DTO);
    expect(r.status).toBe('READY');
    expect(erp.setupArgs).toMatchObject({
      country: 'India',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      company_name: 'Shree Krishna Textiles',
      company_abbr: 'SKT',
      chart_of_accounts: 'Standard',
      fy_start_date: '2026-04-01',
      fy_end_date: '2027-03-31',
      company_gstin: DTO.gstin,
    });
    // setup created the company and fiscal year; the Wrapper adds PAN/GSTIN and the address
    expect(erp.writes).toEqual([
      'setup:Shree Krishna Textiles',
      'update:Company:Shree Krishna Textiles',
      'insert:Address:Address-1',
      'insert:Account:TDS Receivable - SKT',
    ]);
    expect(erp.docs.get('Company')!.get('Shree Krishna Textiles')).toMatchObject({
      pan: DTO.pan,
      gstin: DTO.gstin,
    });
    // a retry does not run setup again
    await svc.setup('t1', DTO);
    expect(erp.writes.filter((w) => w.startsWith('setup:'))).toHaveLength(1);
  });

  it('REQ-COM-004: sets ERPNext default company when empty, and leaves an existing one alone', async () => {
    await svc.setup('t1', DTO);
    expect(erp.docs.get('Global Defaults')!.get('Global Defaults')).toMatchObject({
      default_company: 'Shree Krishna Textiles',
      default_currency: 'INR',
    });
    erp.docs.get('Global Defaults')!.get('Global Defaults')!.default_company = 'Other Co';
    await svc.setup('t1', DTO);
    expect(erp.docs.get('Global Defaults')!.get('Global Defaults')!.default_company).toBe(
      'Other Co',
    );
  });

  it('REQ-COM-007: if first-time setup fails, a retry runs it again and finishes', async () => {
    erp.setupComplete = false;
    erp.failOn = 'setup';
    await expect(svc.setup('t1', DTO)).rejects.toThrow();
    expect(prisma.rows.size).toBe(0);
    erp.failOn = undefined;
    await svc.setup('t1', DTO);
    expect(erp.writes.filter((w) => w.startsWith('setup:'))).toHaveLength(1);
    expect(prisma.rows.get('t1')).toMatchObject({ status: 'ACTIVE' });
  });

  it('REQ-COM-007: a retry after a failure finishes without creating anything twice', async () => {
    erp.failOn = 'insert:Fiscal Year';
    await expect(svc.setup('t1', DTO)).rejects.toThrow();
    expect(prisma.rows.size).toBe(0);
    erp.failOn = undefined;
    await svc.setup('t1', DTO);
    await svc.setup('t1', DTO);
    expect(erp.writes.filter((w) => w.startsWith('insert:Company'))).toHaveLength(1);
    expect(erp.writes.filter((w) => w.startsWith('insert:Fiscal Year'))).toHaveLength(1);
    expect(erp.writes.filter((w) => w.startsWith('insert:Address'))).toHaveLength(1);
  });

  it('refuses a name already used by another tenant, or by a different ERPNext company', async () => {
    await svc.setup('t1', DTO);
    await expect(svc.setup('t2', DTO)).rejects.toMatchObject({ code: 'DUPLICATE' });
    await expect(svc.setup('t1', { ...DTO, companyName: 'Other' })).rejects.toMatchObject({
      code: 'CONFLICT_STATE',
    });
    erp.docs.get('Company')!.set('Taken', { name: 'Taken', abbr: 'TK' });
    await expect(svc.setup('t3', { ...DTO, companyName: 'Taken' })).rejects.toMatchObject({
      code: 'CONFLICT_STATE',
    });
  });

  it('rejects an unknown state code', async () => {
    await expect(svc.setup('t1', { ...DTO, stateCode: '99' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('REQ-COM-006: updates the address contact fields and the company phone/email', async () => {
    await svc.setup('t1', DTO);
    await svc.updateContact('t1', {
      addressLine1: 'New Road',
      city: 'Surat',
      pincode: '395007',
      phone: '999',
      email: 'a@b.in',
    });
    const address = [...erp.docs.get('Address')!.values()][0];
    expect(address).toMatchObject({
      address_line1: 'New Road',
      pincode: '395007',
      phone: '999',
      email_id: 'a@b.in',
      state: 'Gujarat',
      gstin: DTO.gstin,
    });
    expect(erp.docs.get('Company')!.get('Shree Krishna Textiles')).toMatchObject({
      phone_no: '999',
      email: 'a@b.in',
    });
  });

  it('REQ-COM-001: phone and email are set on the ERPNext company too', async () => {
    await svc.setup('t1', { ...DTO, phone: '+91 98250 00000', email: 'accounts@example.com' });
    expect(erp.docs.get('Company')!.get('Shree Krishna Textiles')).toMatchObject({
      phone_no: '+91 98250 00000',
      email: 'accounts@example.com',
    });
    expect(erp.writes.filter((w) => w.startsWith('update:Company'))).toHaveLength(0);
    // on a new site the setup wizard makes the company, so they are added by an update
    erp.reset();
    erp.setupComplete = false;
    prisma.rows.clear();
    await svc.setup('t1', { ...DTO, phone: '+91 98250 00000', email: 'accounts@example.com' });
    expect(erp.docs.get('Company')!.get('Shree Krishna Textiles')).toMatchObject({
      phone_no: '+91 98250 00000',
      email: 'accounts@example.com',
    });
  });

  it('unknown tenant gives TENANT_NOT_FOUND', async () => {
    await expect(svc.current('nope')).rejects.toMatchObject({ code: 'TENANT_NOT_FOUND' });
  });
});
