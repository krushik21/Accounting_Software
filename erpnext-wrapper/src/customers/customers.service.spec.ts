import { describe, expect, it } from 'vitest';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PartyLinksService } from '../parties/party-links.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import { CustomersService } from './customers.service.js';

const CO = 'Shree Krishna Textiles';

function makeService() {
  const erp = new FakeErpNext();
  erp.docs.set('Company', new Map([[CO, { name: CO, company_name: CO, abbr: 'SKT' }]]));
  erp.docs.set('Customer Group', new Map([['Wholesale', { name: 'Wholesale' }]]));
  erp.docs.set('Territory', new Map([['Gujarat', { name: 'Gujarat' }]]));
  const prisma = {
    tenant: {
      findUnique: async ({ where }: { where: { tenantId: string } }) =>
        where.tenantId === 't1' ? { tenantId: 't1', erpCompany: CO, status: 'ACTIVE' } : null,
    },
  } as unknown as PrismaService;
  const client = erp as unknown as ErpNextClient;
  const svc = new CustomersService(prisma, client, new PartyLinksService(client));
  return { erp, svc };
}

describe('CustomersService (unit)', () => {
  it('creates Customer with credit limit, addresses, contacts, and primary links; idempotent repeat writes nothing', async () => {
    const { erp, svc } = makeService();
    const dto = {
      erpName: null,
      name: 'Meera Garments',
      customerType: 'Company',
      customerGroup: 'Wholesale',
      territory: 'Gujarat',
      gstCategory: 'Registered Regular',
      gstin: '24AAACR5055K1ZD',
      pan: 'AAACR5055K',
      paymentTerms: null,
      creditLimit: 500000,
      isActive: true,
      addresses: [
        {
          ref: 'a1',
          erpName: null,
          addressType: 'BILLING' as const,
          title: 'Meera Garments',
          line1: '12 Ring Road',
          line2: null,
          city: 'Surat',
          stateCode: '24',
          pincode: '395002',
          country: 'India',
          gstin: null,
          isPrimary: true,
          isActive: true,
        },
      ],
      contacts: [
        {
          ref: 'c1',
          erpName: null,
          firstName: 'Meera',
          lastName: 'Shah',
          email: 'meera@garments.in',
          mobile: '9876543210',
          phone: null,
          isPrimary: true,
          isActive: true,
        },
      ],
    };

    const res = await svc.upsertCustomer('t1', dto);
    expect(res.erpName).toBe('Meera Garments');
    expect(res.addresses[0].erpName).toBeTruthy();
    expect(res.contacts[0].erpName).toBeTruthy();
    const doc = erp.docs.get('Customer')?.get('Meera Garments');
    expect(doc?.credit_limits).toEqual([{ company: CO, credit_limit: 500000 }]);
    expect(doc?.customer_primary_address).toBe(res.addresses[0].erpName);
    expect(doc?.customer_primary_contact).toBe(res.contacts[0].erpName);

    erp.writes = [];
    await svc.upsertCustomer('t1', {
      ...dto,
      erpName: res.erpName,
      addresses: [{ ...dto.addresses[0], erpName: res.addresses[0].erpName }],
      contacts: [{ ...dto.contacts[0], erpName: res.contacts[0].erpName }],
    });
    expect(erp.writes).toEqual([]);
  });

  it('creates Bank and Customer Bank Account and updates default/active', async () => {
    const { erp, svc } = makeService();
    const b1 = await svc.upsertBankAccount('t1', {
      customerErpName: 'Meera Garments',
      erpBankAccount: null,
      bankName: 'HDFC Bank',
      accountHolderName: 'Meera Garments',
      accountNumber: '50200012345678',
      ifsc: 'HDFC0001234',
      branch: 'Ring Road',
      isDefault: true,
      isActive: true,
    });
    expect(b1.erpBankAccount).toBeTruthy();
    expect(erp.docs.get('Bank')?.get('HDFC Bank')).toBeTruthy();

    await svc.upsertBankAccount('t1', {
      customerErpName: 'Meera Garments',
      erpBankAccount: b1.erpBankAccount,
      bankName: 'HDFC Bank',
      accountHolderName: 'Meera Garments',
      accountNumber: '50200012345678',
      ifsc: 'HDFC0001234',
      branch: 'Ring Road',
      isDefault: false,
      isActive: false,
    });
    const doc = erp.docs.get('Bank Account')?.get(b1.erpBankAccount);
    expect(doc?.is_default).toBe(0);
    expect(doc?.disabled).toBe(1);
  });
});
