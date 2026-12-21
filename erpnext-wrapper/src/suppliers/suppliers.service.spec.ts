import { describe, it, expect, beforeEach } from 'vitest';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PartyLinksService } from '../parties/party-links.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SuppliersService } from './suppliers.service.js';

const CO = 'Shree Krishna Textiles';
const prisma = {
  tenant: {
    findUnique: async ({ where }: { where: { tenantId: string } }) =>
      where.tenantId === 't1' ? { tenantId: 't1', erpCompany: CO, status: 'ACTIVE' } : null,
  },
};

describe('SuppliersService (Wrapper)', () => {
  let erp: FakeErpNext;
  let svc: SuppliersService;

  beforeEach(() => {
    erp = new FakeErpNext();
    erp.docs.set('Company', new Map([[CO, { name: CO, company_name: CO, abbr: 'SKT' }]]));
    erp.docs.set(
      'Tax Withholding Category',
      new Map([
        [
          '194C - Contractors',
          {
            name: '194C - Contractors',
            category_name: '194C - Contractors',
            rates: [{ tax_withholding_rate: 1, single_threshold: 30000, cumulative_threshold: 100000 }],
            accounts: [],
          },
        ],
      ]),
    );
    svc = new SuppliersService(
      prisma as unknown as PrismaService,
      erp as unknown as ErpNextClient,
      new PartyLinksService(erp as unknown as ErpNextClient),
    );
  });

  it('lists TDS sections and links company TDS payable ledger idempotently (REQ-SUP-007)', async () => {
    const { sections } = await svc.listTdsSections('t1');
    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({ name: '194C - Contractors', rates: [{ rate: 1 }] });

    await svc.linkTdsAccount('t1', '194C - Contractors', { account: 'TDS Payable - SKT' });
    expect(await erp.getDoc('Tax Withholding Category', '194C - Contractors')).toMatchObject({
      accounts: [{ company: CO, account: 'TDS Payable - SKT' }],
    });

    erp.writes = [];
    await svc.linkTdsAccount('t1', '194C - Contractors', { account: 'TDS Payable - SKT' });
    expect(erp.writes).toEqual([]);
  });

  it('upserts Supplier with addresses, contacts, and bank account idempotently (REQ-SUP-001..004, 011)', async () => {
    const dto = {
      name: 'Ramesh Textile Mills Pvt Ltd',
      supplierType: 'Company',
      supplierGroup: 'Fabric Mills',
      gstCategory: 'Registered Regular',
      gstin: '24AAACR5055K1ZD',
      pan: 'AAACR5055K',
      paymentTerms: 'Net 30 Days',
      tdsCategory: '194C - Contractors',
      isActive: true,
      addresses: [
        {
          ref: '11111111-1111-4111-8111-111111111111',
          addressType: 'BILLING' as const,
          title: 'Head office',
          line1: '12, Ring Road',
          city: 'Surat',
          stateCode: '24',
          pincode: '395002',
          country: 'India',
          gstin: '24AAACR5055K1ZD',
          isPrimary: true,
          isActive: true,
        },
      ],
      contacts: [
        {
          ref: '22222222-2222-4222-8222-222222222222',
          firstName: 'Ramesh',
          lastName: 'Patel',
          email: 'accounts@rameshmills.in',
          mobile: '9876543210',
          isPrimary: true,
          isActive: true,
        },
      ],
    };

    const res = await svc.upsertSupplier('t1', dto);
    expect(res.erpName).toBe('Ramesh Textile Mills Pvt Ltd');
    expect(res.addresses).toHaveLength(1);
    expect(res.contacts).toHaveLength(1);

    const bank = await svc.upsertBankAccount('t1', {
      supplierErpName: res.erpName,
      bankName: 'HDFC Bank',
      accountHolderName: 'Ramesh Textile Mills',
      accountNumber: '50200098765432',
      ifsc: 'HDFC0001234',
      isDefault: true,
      isActive: true,
    });
    expect(bank.erpBankAccount).toBe('Ramesh Textile Mills - HDFC Bank');
    expect(await erp.getDoc('Bank Account', 'Ramesh Textile Mills - HDFC Bank')).toMatchObject({
      party_type: 'Supplier',
      party: 'Ramesh Textile Mills Pvt Ltd',
      is_company_account: 0,
      is_default: 1,
    });
  });
});
