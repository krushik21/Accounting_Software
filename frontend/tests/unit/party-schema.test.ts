import { describe, expect, it } from 'vitest';
import {
  addressFormSchema,
  bankFormSchema,
  contactFormSchema,
  partyFormSchema,
  type PartyFormValues,
} from '@/features/parties/schemas/party.schema';

const GSTIN = '24AAACR5055K1ZD'; // check digit valid, PAN AAACR5055K (company)
const UUID = '3f1d7c9e-1b5a-4c3e-9a8e-2f6b5d4c3b2a';

const base: PartyFormValues = {
  name: 'Ramesh Textile Mills',
  partyType: 'COMPANY',
  groupId: UUID,
  territoryId: '',
  gstCategory: 'REGISTERED_REGULAR',
  gstin: GSTIN,
  pan: '',
  paymentTermsId: '',
  creditLimit: '',
  notes: '',
  tdsCategoryId: '',
  reverseCharge: false,
  msmeType: 'NONE',
  udyamNo: '',
  billLine1: '12 Ring Road',
  billLine2: '',
  billCity: 'Surat',
  billState: '24',
  billPincode: '395002',
  contactFirstName: '',
  contactLastName: '',
  contactMobile: '',
  contactEmail: '',
};

const issues = (kind: 'customer' | 'supplier', v: Partial<PartyFormValues>, create = true) => {
  const r = partyFormSchema(kind, create).safeParse({ ...base, ...v });
  return r.success ? [] : r.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`);
};

describe('party form: GST and PAN', () => {
  it('accepts a registered party with a valid GSTIN and address', () => {
    expect(issues('supplier', {})).toEqual([]);
    expect(issues('customer', { groupId: '' })).toEqual([]);
  });

  it('requires a GSTIN for registered categories and rejects one for unregistered', () => {
    expect(issues('customer', { gstin: '' }).join()).toMatch(/gstin: GSTIN is required/);
    expect(issues('customer', { gstCategory: 'UNREGISTERED' }).join()).toMatch(/no GSTIN/);
    expect(
      issues('customer', { gstCategory: 'UNREGISTERED', gstin: '', pan: 'ABCPE1234F' }),
    ).toEqual([]);
  });

  it('checks the GSTIN check digit', () => {
    expect(issues('customer', { gstin: '24AAACR5055K1Z5' }).join()).toMatch(/check digit/);
  });

  it('rejects a PAN with an impossible holder type and a PAN that differs from the GSTIN', () => {
    expect(
      issues('customer', { gstCategory: 'UNREGISTERED', gstin: '', pan: 'ABCDE1234F' }).join(),
    ).toMatch(/holder type/);
    expect(issues('customer', { pan: 'ABCPE1234F' }).join()).toMatch(/must match/);
  });

  it('requires the billing address state to match the GSTIN state', () => {
    expect(issues('customer', { billState: '27' }).join()).toMatch(/same state/);
  });
});

describe('supplier tax rules', () => {
  it('needs a supplier group', () => {
    expect(issues('supplier', { groupId: '' }).join()).toMatch(/Select a supplier group/);
  });
  it('needs a PAN for a TDS section, but not when the GSTIN supplies it', () => {
    expect(issues('supplier', { tdsCategoryId: UUID })).toEqual([]);
    expect(
      issues('supplier', { gstCategory: 'UNREGISTERED', gstin: '', tdsCategoryId: UUID }).join(),
    ).toMatch(/PAN is required/);
  });
  it('ties MSME type to the Udyam number', () => {
    expect(issues('supplier', { msmeType: 'SMALL' }).join()).toMatch(/Udyam number is required/);
    expect(issues('supplier', { udyamNo: 'UDYAM-GJ-22-0012345' }).join()).toMatch(/MSME type/);
    expect(issues('supplier', { msmeType: 'SMALL', udyamNo: 'UDYAM-GJ-22-0012345' })).toEqual([]);
    expect(issues('supplier', { msmeType: 'SMALL', udyamNo: 'UDYAM-1' }).join()).toMatch(
      /look like/,
    );
  });
  it('does not apply supplier rules to a customer', () => {
    expect(issues('customer', { msmeType: 'SMALL' })).toEqual([]);
  });
});

describe('create-only address and contact', () => {
  it('validates the first billing address', () => {
    expect(issues('customer', { billPincode: '012345' }).join()).toMatch(/6 digits/);
    expect(issues('customer', { billLine1: '', billCity: '' }).length).toBe(2);
    expect(issues('customer', { billLine1: '', billCity: '', billState: '' }, false)).toEqual([]);
  });
  it('validates an optional contact', () => {
    expect(issues('customer', { contactMobile: '12345' }).join()).toMatch(/Mobile/);
    expect(issues('customer', { contactFirstName: 'Ramesh', contactEmail: 'bad' }).join()).toMatch(
      /email/i,
    );
    expect(issues('customer', { contactLastName: 'Patel' }).join()).toMatch(/contact name/);
    expect(
      issues('customer', {
        contactFirstName: 'Ramesh',
        contactMobile: '9876543210',
        contactEmail: 'a@b.in',
      }),
    ).toEqual([]);
  });
  it('validates credit limit', () => {
    expect(issues('customer', { creditLimit: '10.555' }).join()).toMatch(/2 decimals/);
    expect(issues('customer', { creditLimit: '500000' })).toEqual([]);
  });
});

describe('child forms', () => {
  const addr = {
    addressType: 'SHIPPING' as const,
    addressTitle: '',
    line1: 'Godown 4',
    line2: '',
    city: 'Surat',
    stateCode: '24',
    pincode: '395002',
    gstin: '',
    isPrimary: false,
  };
  it('address: state, pincode and GSTIN state', () => {
    expect(addressFormSchema.safeParse(addr).success).toBe(true);
    expect(addressFormSchema.safeParse({ ...addr, pincode: '39' }).success).toBe(false);
    expect(addressFormSchema.safeParse({ ...addr, stateCode: '25' }).success).toBe(false);
    expect(addressFormSchema.safeParse({ ...addr, gstin: GSTIN }).success).toBe(true);
    expect(addressFormSchema.safeParse({ ...addr, stateCode: '27', gstin: GSTIN }).success).toBe(
      false,
    );
  });
  it('contact: mobile and email', () => {
    const c = { firstName: 'A', lastName: '', email: '', mobile: '', phone: '', isPrimary: false };
    expect(contactFormSchema.safeParse(c).success).toBe(true);
    expect(contactFormSchema.safeParse({ ...c, mobile: '5876543210' }).success).toBe(false);
    expect(contactFormSchema.safeParse({ ...c, phone: 'abc' }).success).toBe(false);
  });
  it('bank: confirm number, IFSC; blank number allowed when editing', () => {
    const b = {
      bankName: 'HDFC Bank',
      accountHolderName: 'Ramesh Mills',
      accountNumber: '50200012345678',
      confirmAccountNumber: '50200012345678',
      ifsc: 'HDFC0001234',
      branch: '',
      isDefault: false,
    };
    expect(bankFormSchema(false).safeParse(b).success).toBe(true);
    expect(bankFormSchema(false).safeParse({ ...b, confirmAccountNumber: '1' }).success).toBe(
      false,
    );
    expect(bankFormSchema(false).safeParse({ ...b, ifsc: 'HDFC1001234' }).success).toBe(false);
    expect(bankFormSchema(false).safeParse({ ...b, accountNumber: '12345' }).success).toBe(false);
    expect(
      bankFormSchema(true).safeParse({ ...b, accountNumber: '', confirmAccountNumber: '' }).success,
    ).toBe(true);
  });
});
