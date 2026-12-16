import { describe, it, expect, beforeEach } from 'vitest';
import { FakeErpNext } from '../../test/support/fake-erpnext.js';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { MastersService } from './masters.service.js';

const CO = 'Shree Krishna Textiles';
const prisma = {
  tenant: {
    findUnique: async ({ where }: { where: { tenantId: string } }) =>
      where.tenantId === 't1' ? { tenantId: 't1', erpCompany: CO, status: 'ACTIVE' } : null,
  },
};
const BANK = {
  bankName: 'HDFC Bank',
  accountName: 'HDFC Current',
  accountNumber: '50200012345678',
  ifsc: 'HDFC0001234',
  branch: 'Ring Road',
  isDefault: true,
  isActive: true,
};

describe('MastersService (Wrapper)', () => {
  let erp: FakeErpNext;
  let svc: MastersService;

  beforeEach(() => {
    erp = new FakeErpNext();
    erp.docs.set('Company', new Map([[CO, { name: CO, company_name: CO, abbr: 'SKT' }]]));
    erp.docs.set(
      'Account',
      new Map([['Bank Accounts - SKT', { name: 'Bank Accounts - SKT', is_group: 1 }]]),
    );
    svc = new MastersService(prisma as unknown as PrismaService, erp as unknown as ErpNextClient);
  });

  describe('REQ-MST-002 bank accounts', () => {
    it('creates bank, own ledger under Bank Accounts, company Bank Account, and sets the company default', async () => {
      const r = await svc.upsertBankAccount('t1', BANK);
      expect(r).toEqual({
        erpLedger: 'HDFC Current - SKT',
        erpBankAccount: 'HDFC Current - HDFC Bank',
      });
      expect(await erp.getDoc('Account', 'HDFC Current - SKT')).toMatchObject({
        parent_account: 'Bank Accounts - SKT',
        account_type: 'Bank',
        account_currency: 'INR',
        is_group: 0,
        disabled: 0,
      });
      expect(await erp.getDoc('Bank Account', 'HDFC Current - HDFC Bank')).toMatchObject({
        bank: 'HDFC Bank',
        account: 'HDFC Current - SKT',
        company: CO,
        is_company_account: 1,
        bank_account_no: '50200012345678',
        branch_code: 'HDFC0001234',
        is_default: 1,
      });
      expect(await erp.getDoc('Company', CO)).toMatchObject({
        default_bank_account: 'HDFC Current - SKT',
      });
    });

    it('a retry creates nothing twice and writes nothing when already in step', async () => {
      await svc.upsertBankAccount('t1', BANK);
      erp.writes = [];
      await svc.upsertBankAccount('t1', BANK);
      expect(erp.writes).toEqual([]);
    });

    it('finishes after a failure part-way (ERPNext down at the Bank Account step)', async () => {
      erp.failOn = 'insert:Bank Account';
      await expect(svc.upsertBankAccount('t1', BANK)).rejects.toMatchObject({ retryable: true });
      erp.failOn = undefined;
      await svc.upsertBankAccount('t1', BANK);
      expect(erp.writes.filter((w) => w.startsWith('insert:Account'))).toHaveLength(1);
      expect(await erp.getDoc('Bank Account', 'HDFC Current - HDFC Bank')).not.toBeNull();
    });

    it('a new default clears the old one; disabling disables ledger and bank account', async () => {
      await svc.upsertBankAccount('t1', BANK);
      const sbi = { ...BANK, bankName: 'SBI', accountName: 'SBI CC', accountNumber: '11112222333' };
      await svc.upsertBankAccount('t1', sbi);
      expect(await erp.getDoc('Bank Account', 'HDFC Current - HDFC Bank')).toMatchObject({
        is_default: 0,
      });
      expect(await erp.getDoc('Company', CO)).toMatchObject({
        default_bank_account: 'SBI CC - SKT',
      });

      await svc.upsertBankAccount('t1', { ...BANK, isDefault: false, isActive: false });
      expect(await erp.getDoc('Account', 'HDFC Current - SKT')).toMatchObject({ disabled: 1 });
      expect(await erp.getDoc('Bank Account', 'HDFC Current - HDFC Bank')).toMatchObject({
        disabled: 1,
      });
      expect(await erp.getDoc('Company', CO)).toMatchObject({
        default_bank_account: 'SBI CC - SKT',
      });
    });

    it('renames ledger and bank account when name fields change (unused account), and updates the number', async () => {
      const first = await svc.upsertBankAccount('t1', BANK);
      const r = await svc.upsertBankAccount('t1', {
        ...BANK,
        bankName: 'HDFC Bank Ltd',
        accountName: 'HDFC Main',
        accountNumber: '50200099999999',
        ...first,
      });
      expect(r).toEqual({
        erpLedger: 'HDFC Main - SKT',
        erpBankAccount: 'HDFC Main - HDFC Bank Ltd',
      });
      expect(await erp.getDoc('Account', 'HDFC Current - SKT')).toBeNull();
      expect(await erp.getDoc('Account', 'HDFC Main - SKT')).toMatchObject({
        account_type: 'Bank',
      });
      expect(await erp.getDoc('Bank Account', 'HDFC Current - HDFC Bank')).toBeNull();
      expect(await erp.getDoc('Bank Account', 'HDFC Main - HDFC Bank Ltd')).toMatchObject({
        account: 'HDFC Main - SKT',
        bank: 'HDFC Bank Ltd',
        bank_account_no: '50200099999999',
      });
      expect(await erp.getDoc('Bank', 'HDFC Bank Ltd')).not.toBeNull();
      expect(await erp.getDoc('Company', CO)).toMatchObject({
        default_bank_account: 'HDFC Main - SKT',
      });
      expect(erp.writes.filter((w) => w.startsWith('insert:Account'))).toHaveLength(1);
    });

    it('unknown tenant is refused', async () => {
      await expect(svc.upsertBankAccount('nope', BANK)).rejects.toMatchObject({
        code: 'TENANT_NOT_FOUND',
      });
    });
  });

  describe('REQ-MST-004 payment terms', () => {
    const NET30 = { name: 'Net 30 Days', creditDays: 30, isDefault: true, isActive: true };

    it('creates term + template (100% after 30 days from invoice) and sets the company default', async () => {
      expect(await svc.upsertPaymentTerms('t1', NET30)).toEqual({ erpName: 'Net 30 Days' });
      expect(await erp.getDoc('Payment Term', 'Net 30 Days')).toMatchObject({
        invoice_portion: 100,
        due_date_based_on: 'Day(s) after invoice date',
        credit_days: 30,
      });
      expect(await erp.getDoc('Payment Terms Template', 'Net 30 Days')).toMatchObject({
        terms: [{ payment_term: 'Net 30 Days', invoice_portion: 100, credit_days: 30 }],
      });
      expect(await erp.getDoc('Company', CO)).toMatchObject({ payment_terms: 'Net 30 Days' });
    });

    it('changing credit days updates term and template; no longer default clears the company default', async () => {
      await svc.upsertPaymentTerms('t1', NET30);
      await svc.upsertPaymentTerms('t1', { ...NET30, creditDays: 45, isDefault: false });
      expect(await erp.getDoc('Payment Term', 'Net 30 Days')).toMatchObject({ credit_days: 45 });
      expect(await erp.getDoc('Payment Terms Template', 'Net 30 Days')).toMatchObject({
        terms: [{ credit_days: 45 }],
      });
      expect(await erp.getDoc('Company', CO)).toMatchObject({ payment_terms: '' });
    });

    it('a retry writes nothing when already in step', async () => {
      await svc.upsertPaymentTerms('t1', NET30);
      erp.writes = [];
      await svc.upsertPaymentTerms('t1', NET30);
      expect(erp.writes).toEqual([]);
    });
  });

  describe('REQ-MST-001 readiness', () => {
    it('lists what is missing on a fresh company', async () => {
      const { items } = await svc.readiness('t1');
      const byKey = Object.fromEntries(items.map((i) => [i.key, i]));
      expect(byKey.bank_account.ok).toBe(false);
      expect(byKey.payment_terms.ok).toBe(false);
      expect(byKey.payment_modes.detail).toContain('UPI missing');
      expect(byKey.sales_defaults.ok).toBe(false);
      expect(byKey.gst_accounts.ok).toBe(false);
      expect(byKey.default_ledgers.ok).toBe(false);
      expect(byKey.perpetual_inventory_off.ok).toBe(true);
    });

    it('turns green as masters are added', async () => {
      await svc.upsertBankAccount('t1', BANK);
      await svc.upsertPaymentTerms('t1', {
        name: 'Net 30 Days',
        creditDays: 30,
        isDefault: true,
        isActive: true,
      });
      const { items } = await svc.readiness('t1');
      const byKey = Object.fromEntries(items.map((i) => [i.key, i]));
      expect(byKey.bank_account).toMatchObject({ ok: true, detail: 'HDFC Current - SKT' });
      expect(byKey.payment_terms).toMatchObject({ ok: true, detail: 'Net 30 Days' });
    });
  });

  describe('REQ-MST-005 lists', () => {
    it('lists ERPNext leaf groups, territories and enabled units for import', async () => {
      erp.docs.set(
        'Customer Group',
        new Map([
          ['All Customer Groups', { name: 'All Customer Groups', is_group: 1 }],
          ['Commercial', { name: 'Commercial', is_group: 0 }],
        ]),
      );
      erp.docs.set(
        'UOM',
        new Map([
          ['Nos', { name: 'Nos', enabled: 1, must_be_whole_number: 1 }],
          ['Meter', { name: 'Meter', enabled: 1, must_be_whole_number: 0 }],
          ['Old', { name: 'Old', enabled: 0 }],
        ]),
      );
      const d = await svc.listDefaults('t1');
      expect(d.CUSTOMER_GROUP).toEqual([{ name: 'Commercial' }]);
      expect(d.UOM).toEqual([
        { name: 'Nos', wholeNumberOnly: true },
        { name: 'Meter', wholeNumberOnly: false },
      ]);
    });

    it('creates a group under its root once; a unit with whole-number rule; disabling a unit', async () => {
      const g = {
        listType: 'CUSTOMER_GROUP',
        name: 'Wholesale',
        parentName: null,
        wholeNumberOnly: false,
        isActive: true,
      };
      expect(await svc.upsertListEntry('t1', 'CUSTOMER_GROUP', g)).toEqual({
        erpName: 'Wholesale',
      });
      expect(await erp.getDoc('Customer Group', 'Wholesale')).toMatchObject({
        parent_customer_group: 'All Customer Groups',
        is_group: 0,
      });
      erp.writes = [];
      await svc.upsertListEntry('t1', 'CUSTOMER_GROUP', g);
      expect(erp.writes).toEqual([]);

      const roll = {
        listType: 'UOM',
        name: 'Roll',
        parentName: null,
        wholeNumberOnly: true,
        isActive: true,
      };
      await svc.upsertListEntry('t1', 'UOM', roll);
      expect(await erp.getDoc('UOM', 'Roll')).toMatchObject({
        must_be_whole_number: 1,
        enabled: 1,
      });
      await svc.upsertListEntry('t1', 'UOM', { ...roll, isActive: false });
      expect(await erp.getDoc('UOM', 'Roll')).toMatchObject({ enabled: 0 });
    });

    it('warehouses are refused (kept in our app, ADR-017)', async () => {
      await expect(
        svc.upsertListEntry('t1', 'WAREHOUSE', {
          listType: 'UOM',
          name: 'Godown',
          parentName: null,
          wholeNumberOnly: false,
          isActive: true,
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('REQ-MST-003 payment modes + sales defaults', () => {
    beforeEach(() => {
      Object.assign(erp.docs.get('Company')!.get(CO)!, { default_cash_account: 'Cash - SKT' });
      erp.docs.set(
        'Mode of Payment',
        new Map([
          ['Cash', { name: 'Cash', type: 'Cash', enabled: 1, accounts: [] }],
          [
            'Cheque',
            {
              name: 'Cheque',
              type: 'Bank',
              enabled: 1,
              accounts: [{ company: 'Other Co', default_account: 'X - OC' }],
            },
          ],
        ]),
      );
      erp.docs.set(
        'Selling Settings',
        new Map([['Selling Settings', { name: 'Selling Settings' }]]),
      );
    });

    it('links Cash to the cash ledger, the bank modes to the chosen ledgers, and creates Bank Transfer and UPI', async () => {
      await svc.applySettings('t1', {
        paymentModes: {
          bankTransfer: 'HDFC Current - SKT',
          cheque: 'HDFC Current - SKT',
          upi: 'SBI CC - SKT',
        },
        salesDefaults: { customerGroup: 'Wholesale', territory: 'India' },
      });
      expect(await erp.getDoc('Mode of Payment', 'Cash')).toMatchObject({
        accounts: [{ company: CO, default_account: 'Cash - SKT' }],
      });
      expect(await erp.getDoc('Mode of Payment', 'Cheque')).toMatchObject({
        accounts: [
          { company: 'Other Co', default_account: 'X - OC' },
          { company: CO, default_account: 'HDFC Current - SKT' },
        ],
      });
      expect(await erp.getDoc('Mode of Payment', 'Bank Transfer')).toMatchObject({
        type: 'Bank',
        enabled: 1,
      });
      expect(await erp.getDoc('Mode of Payment', 'UPI')).toMatchObject({
        type: 'Bank',
        accounts: [{ company: CO, default_account: 'SBI CC - SKT' }],
      });
      expect(await erp.getDoc('Selling Settings', 'Selling Settings')).toMatchObject({
        customer_group: 'Wholesale',
        territory: 'India',
      });

      erp.writes = [];
      await svc.applySettings('t1', {
        paymentModes: {
          bankTransfer: 'HDFC Current - SKT',
          cheque: 'HDFC Current - SKT',
          upi: 'SBI CC - SKT',
        },
        salesDefaults: { customerGroup: 'Wholesale', territory: 'India' },
      });
      expect(erp.writes).toEqual([]);

      const { items } = await svc.readiness('t1');
      expect(items.find((i) => i.key === 'payment_modes')).toMatchObject({ ok: true });
      expect(items.find((i) => i.key === 'sales_defaults')).toMatchObject({ ok: true });
    });

    it('applies business rules (perpetual inventory off), terms, and print details idempotently (REQ-MST-006..008)', async () => {
      erp.docs.set('Buying Settings', new Map([['Buying Settings', { name: 'Buying Settings', po_required: 'Yes' }]]));
      erp.docs.set('Selling Settings', new Map([['Selling Settings', { name: 'Selling Settings', so_required: 'Yes' }]]));
      erp.docs.set(
        'Accounts Settings',
        new Map([['Accounts Settings', { name: 'Accounts Settings', check_supplier_invoice_uniqueness: 0 }]]),
      );
      erp.docs.set(
        'GST Settings',
        new Map([
          [
            'GST Settings',
            {
              name: 'GST Settings',
              require_supplier_invoice_no: 0,
              round_off_gst_values: 1,
              gst_accounts: [{ company: CO, cgst_account: 'c', sgst_account: 's', igst_account: 'i' }],
            },
          ],
        ]),
      );

      const payload = {
        businessRules: {
          poRequiredForPurchaseInvoice: false,
          soRequiredForSalesInvoice: false,
          supplierBillNoUnique: true,
          gstRoundOffPerComponent: false,
          perpetualInventoryOff: true,
        },
        termsAndConditions: 'Goods once sold will not be taken back.',
        printDetails: {
          msmeUdyamNo: 'UDYAM-GJ-22-0012345',
          lutNo: 'AD240326001234A',
          logoFile: '/files/logo.png',
          signatureEnabled: true,
          bankDetails: {
            bankName: 'HDFC Bank',
            accountName: 'HDFC Current',
            accountNumber: '50200012345678',
            ifsc: 'HDFC0001234',
            branch: 'Surat',
          },
        },
      };

      await svc.applySettings('t1', payload);

      expect(await erp.getDoc('Buying Settings', 'Buying Settings')).toMatchObject({ po_required: 'No' });
      expect(await erp.getDoc('Selling Settings', 'Selling Settings')).toMatchObject({ so_required: 'No' });
      expect(await erp.getDoc('Accounts Settings', 'Accounts Settings')).toMatchObject({
        check_supplier_invoice_uniqueness: 1,
      });
      expect(await erp.getDoc('GST Settings', 'GST Settings')).toMatchObject({
        require_supplier_invoice_no: 1,
        round_off_gst_values: 0,
      });
      expect(await erp.getDoc('Terms and Conditions', 'Standard Terms - SKT')).toMatchObject({
        terms: 'Goods once sold will not be taken back.',
        selling: 1,
        buying: 1,
      });
      expect(await erp.getDoc('Company', CO)).toMatchObject({
        enable_perpetual_inventory: 0,
        default_selling_terms: 'Standard Terms - SKT',
        default_buying_terms: 'Standard Terms - SKT',
        company_logo: '/files/logo.png',
        show_physical_signature: 1,
      });

      const { items } = await svc.readiness('t1');
      expect(items.find((i) => i.key === 'perpetual_inventory_off')).toMatchObject({ ok: true });

      erp.writes = [];
      await svc.applySettings('t1', payload);
      expect(erp.writes).toEqual([]);
    });
  });
});
