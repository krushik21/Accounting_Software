import { describe, expect, it } from 'vitest';
import {
  bankAccountSchema,
  createCompanySchema,
  erpConnectionSchema,
  updateCompanyContactSchema,
} from '@/features/companies/schemas/company.schema';

describe('createCompanySchema', () => {
  it('accepts valid company setup payload and uppercases abbreviation & gstin', () => {
    const result = createCompanySchema.safeParse({
      name: 'Shree Krishna Textiles',
      abbreviation: 'skt',
      legalName: 'Shree Krishna Textiles Private Limited',
      gstin: '24aapfu0939f1z1',
      stateCode: '24',
      booksStartDate: '2026-04-01',
      addressLine1: 'Plot 12, Ring Road',
      addressLine2: '',
      city: 'Surat',
      pincode: '395003',
      phone: '+91 98250 00000',
      email: 'accounts@example.com',
      erpSiteName: 'skt.example.com',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.abbreviation).toBe('SKT');
      expect(result.data.gstin).toBe('24AAPFU0939F1Z1');
      expect(result.data.erpSiteName).toBe('skt.example.com');
    }
  });

  it('needs an ERPNext site name that looks like one, and says so in plain words', () => {
    const base = {
      name: 'Test Co',
      abbreviation: 'TC',
      legalName: 'Test Co Pvt Ltd',
      gstin: '24AAPFU0939F1Z1',
      stateCode: '24',
      booksStartDate: '2026-04-01',
      addressLine1: '123 Street',
      city: 'Surat',
      pincode: '395003',
    };
    const messages = (erpSiteName: string) => {
      const r = createCompanySchema.safeParse({ ...base, erpSiteName });
      return r.success ? [] : r.error.issues.map((i) => i.message);
    };
    expect(messages('')).toContain('Enter the ERPNext site name');
    expect(messages('not a site!')).toContain(
      'The site name can only have letters, digits, dots, hyphens and underscores (for example acme.example.com)',
    );
    expect(messages('-bad.example.com')).toHaveLength(1);
    expect(messages('acme.localhost')).toEqual([]);
  });

  it('rejects invalid gstin length and invalid pincode', () => {
    const result = createCompanySchema.safeParse({
      name: 'Test Co',
      abbreviation: 'TC',
      legalName: 'Test Co Pvt Ltd',
      gstin: '24ABC',
      stateCode: '24',
      booksStartDate: '2026-04-01',
      addressLine1: '123 Street',
      city: 'Surat',
      pincode: '012345',
      erpSiteName: 'tc.example.com',
    });

    expect(result.success).toBe(false);
  });
});

describe('updateCompanyContactSchema', () => {
  it('validates contact update fields with optional phone and email', () => {
    const result = updateCompanyContactSchema.safeParse({
      addressLine1: 'Plot 12, Ring Road',
      city: 'Surat',
      pincode: '395003',
      phone: '',
      email: '',
    });

    expect(result.success).toBe(true);
  });
});

describe('bankAccountSchema', () => {
  it('accepts valid bank account and uppercases IFSC', () => {
    const result = bankAccountSchema.safeParse({
      bankName: 'HDFC Bank',
      accountName: 'HDFC Current A/c',
      accountNumber: '50200012345678',
      confirmAccountNumber: '50200012345678',
      ifsc: 'hdfc0001234',
      branch: 'Ring Road, Surat',
      isDefault: true,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.ifsc).toBe('HDFC0001234');
    }
  });

  it('rejects invalid IFSC (e.g. 3-letter prefix SBI00012345) and short account number', () => {
    const result = bankAccountSchema.safeParse({
      bankName: 'SBI',
      accountName: 'SBI Savings',
      accountNumber: '50200012345674',
      confirmAccountNumber: '50200012345674',
      ifsc: 'SBI00012345',
      isDefault: false,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('4 bank letters');
    }

    const validSbi = bankAccountSchema.safeParse({
      bankName: 'SBI',
      accountName: 'SBI Savings',
      accountNumber: '50200012345674',
      confirmAccountNumber: '50200012345674',
      ifsc: 'SBIN0001234',
      isDefault: false,
    });
    expect(validSbi.success).toBe(true);
  });

  it('rejects mismatched confirmation and too-short account numbers', () => {
    const base = {
      bankName: 'SBI',
      accountName: 'SBI Savings',
      ifsc: 'SBIN0001234',
      isDefault: false,
    };
    const mismatch = bankAccountSchema.safeParse({
      ...base,
      accountNumber: '50200012345674',
      confirmAccountNumber: '50200012345675',
    });
    expect(mismatch.success).toBe(false);
    const short = bankAccountSchema.safeParse({
      ...base,
      accountNumber: '12345678',
      confirmAccountNumber: '12345678',
    });
    expect(short.success).toBe(false);
  });
});

describe('company GST rules', () => {
  const base = {
    name: 'Test Co',
    abbreviation: 'TC',
    legalName: 'Test Co Pvt Ltd',
    booksStartDate: '2026-04-01',
    addressLine1: '123 Street',
    city: 'Surat',
    pincode: '395003',
  };
  it('rejects a GSTIN with a wrong check digit', () => {
    const r = createCompanySchema.safeParse({ ...base, gstin: '24AAPFU0939F1Z2', stateCode: '24' });
    expect(r.success).toBe(false);
  });
  it('rejects a state that does not match the GSTIN', () => {
    const r = createCompanySchema.safeParse({ ...base, gstin: '24AAPFU0939F1Z1', stateCode: '27' });
    expect(r.success).toBe(false);
  });
  it('rejects an impossible books start date', () => {
    const r = createCompanySchema.safeParse({
      ...base,
      gstin: '24AAPFU0939F1Z1',
      stateCode: '24',
      booksStartDate: '2026-02-30',
    });
    expect(r.success).toBe(false);
  });
});

describe('erpConnectionSchema', () => {
  const ok = {
    baseUrl: 'https://erp.example.com',
    siteName: 'acme.localhost',
    apiKey: 'k',
    apiSecret: 's',
  };

  it('needs every field, in plain words', () => {
    const r = erpConnectionSchema.safeParse({
      baseUrl: '',
      siteName: '',
      apiKey: '',
      apiSecret: '',
    });
    expect(r.success).toBe(false);
    const msgs = r.success ? [] : r.error.issues.map((i) => i.message);
    expect(msgs).toContain('Enter the ERPNext address');
    expect(msgs).toContain('Enter the ERPNext site name');
    expect(msgs).toContain('Paste the API key from ERPNext');
    expect(msgs).toContain('Paste the API secret from ERPNext');
  });

  it('wants a web address', () => {
    expect(erpConnectionSchema.safeParse({ ...ok, baseUrl: 'erp.example.com' }).success).toBe(
      false,
    );
    expect(erpConnectionSchema.safeParse(ok).success).toBe(true);
  });
});
