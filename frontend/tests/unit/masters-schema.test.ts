import { describe, expect, it } from 'vitest';
import {
  companySettingsSchema,
  listEntrySchema,
  paymentTermsSchema,
} from '@/features/masters/schemas/masters.schema';

describe('paymentTermsSchema', () => {
  it('accepts valid payment terms within 0–365 credit days', () => {
    const res = paymentTermsSchema.safeParse({
      name: 'Net 30 Days',
      creditDays: 30,
      isDefault: true,
    });
    expect(res.success).toBe(true);
  });

  it('rejects credit days above 365', () => {
    const res = paymentTermsSchema.safeParse({
      name: 'Net 400',
      creditDays: 400,
      isDefault: false,
    });
    expect(res.success).toBe(false);
  });
});

describe('listEntrySchema', () => {
  it('accepts valid list entry name and rejects angle brackets', () => {
    expect(listEntrySchema.safeParse({ name: 'Roll', wholeNumberOnly: true }).success).toBe(true);
    expect(listEntrySchema.safeParse({ name: '<bad>', wholeNumberOnly: false }).success).toBe(
      false,
    );
  });
});

describe('companySettingsSchema', () => {
  it('accepts valid settings payload', () => {
    const res = companySettingsSchema.safeParse({
      bankTransferAccountId: '',
      chequeAccountId: '',
      upiAccountId: '',
      defaultCustomerGroupId: '',
      defaultTerritoryId: '',
      poRequiredForPurchaseInvoice: false,
      soRequiredForSalesInvoice: false,
      supplierBillNoUnique: true,
      negativeStockAllowed: false,
      billQtyTolerancePercent: '0',
      receiptQtyTolerancePercent: '5',
      deliveryQtyTolerancePercent: '0',
      booksLockedUntil: '2026-11-30',
      gstRoundOffPerComponent: false,
      termsAndConditions: 'Subject to Surat jurisdiction.',
      msmeUdyamNo: 'UDYAM-GJ-22-0012345',
      lutNo: 'AD240326001234A',
      printBankAccountId: '',
    });
    expect(res.success).toBe(true);
  });

  it('rejects a tolerance above 20% or not a number', () => {
    const base = {
      poRequiredForPurchaseInvoice: false,
      soRequiredForSalesInvoice: false,
      supplierBillNoUnique: true,
      negativeStockAllowed: false,
      billQtyTolerancePercent: '0',
      receiptQtyTolerancePercent: '0',
      deliveryQtyTolerancePercent: '0',
      gstRoundOffPerComponent: false,
    };
    expect(
      companySettingsSchema.safeParse({ ...base, billQtyTolerancePercent: '21' }).success,
    ).toBe(false);
    expect(
      companySettingsSchema.safeParse({ ...base, receiptQtyTolerancePercent: 'abc' }).success,
    ).toBe(false);
    expect(
      companySettingsSchema.safeParse({ ...base, deliveryQtyTolerancePercent: '20' }).success,
    ).toBe(true);
  });
});
