import { describe, expect, it } from 'vitest';
import {
  createCompanySchema,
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
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.abbreviation).toBe('SKT');
      expect(result.data.gstin).toBe('24AAPFU0939F1Z1');
    }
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
