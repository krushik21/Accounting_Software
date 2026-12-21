import { describe, expect, it } from 'vitest';
import {
  decidePurchaseGst,
  decideSalesGst,
  decideTds,
  customerTdsProblem,
  msmePaymentWarning,
  payableToSupplier,
} from './tax-rules.js';

const base = { supplierStateCode: '24', companyStateCode: '24', reverseCharge: false } as const;

describe('purchase GST', () => {
  it('registered same-state supplier: CGST+SGST payable to supplier', () => {
    const d = decidePurchaseGst({ ...base, supplierCategory: 'REGISTERED_REGULAR' });
    expect(d).toMatchObject({ mode: 'CGST_SGST', gstPayableToSupplier: true, reverseCharge: false });
    expect(payableToSupplier(1000, 50, d)).toBe(1050);
  });
  it('registered other-state supplier: IGST', () => {
    expect(
      decidePurchaseGst({ ...base, supplierStateCode: '27', supplierCategory: 'REGISTERED_REGULAR' }).mode,
    ).toBe('IGST');
  });
  it('SEZ supplier is always IGST, even in the same state', () => {
    expect(decidePurchaseGst({ ...base, supplierCategory: 'SEZ' }).mode).toBe('IGST');
  });
  it('composition and unregistered suppliers cannot charge GST', () => {
    for (const c of ['REGISTERED_COMPOSITION', 'UNREGISTERED'] as const) {
      const d = decidePurchaseGst({ ...base, supplierCategory: c });
      expect(d.mode).toBe('NONE');
      expect(payableToSupplier(1000, 0, d)).toBe(1000);
      expect(d.note).toMatch(/no GST/i);
    }
  });
  it('reverse charge: GST is computed but not payable to the supplier', () => {
    const d = decidePurchaseGst({ ...base, supplierCategory: 'UNREGISTERED', reverseCharge: true });
    expect(d).toMatchObject({ mode: 'CGST_SGST', gstPayableToSupplier: false, reverseCharge: true });
    expect(payableToSupplier(10000, 500, d)).toBe(10000);
    const igst = decidePurchaseGst({
      ...base,
      supplierStateCode: '27',
      supplierCategory: 'REGISTERED_REGULAR',
      reverseCharge: true,
    });
    expect(igst.mode).toBe('IGST');
  });
  it('place of supply of purchases is the company state', () => {
    expect(
      decidePurchaseGst({ ...base, supplierStateCode: '27', supplierCategory: 'REGISTERED_REGULAR' })
        .placeOfSupply,
    ).toBe('24');
  });
});

describe('sales GST', () => {
  const s = { customerCategory: 'REGISTERED_REGULAR', shipToStateCode: '24', companyStateCode: '24', hasLut: false } as const;
  it('intra-state vs inter-state by ship-to state', () => {
    expect(decideSalesGst(s).mode).toBe('CGST_SGST');
    const inter = decideSalesGst({ ...s, shipToStateCode: '29' });
    expect(inter.mode).toBe('IGST');
    expect(inter.placeOfSupply).toBe('29');
  });
  it('SEZ customer pays IGST', () => {
    expect(decideSalesGst({ ...s, customerCategory: 'SEZ' }).mode).toBe('IGST');
  });
  it('overseas customer: zero-rated export needs an LUT', () => {
    const noLut = decideSalesGst({ ...s, customerCategory: 'OVERSEAS' });
    expect(noLut.problem).toMatch(/LUT/);
    const ok = decideSalesGst({ ...s, customerCategory: 'OVERSEAS', hasLut: true });
    expect(ok).toMatchObject({ mode: 'NONE', zeroRated: true, placeOfSupply: '96', problem: null });
  });
});

describe('TDS defaults', () => {
  it('applies by default when the supplier has a TDS section', () => {
    expect(decideTds({ requested: undefined, supplierTdsCategoryId: 'x', supplierPan: 'AAPFU0939F' })).toEqual({
      apply: true,
      warnings: [],
    });
  });
  it('does not apply when the supplier has no section and nothing was requested', () => {
    expect(decideTds({ requested: undefined, supplierTdsCategoryId: null, supplierPan: null }).apply).toBe(false);
  });
  it('warns about 206AA when there is no PAN and about switching TDS off', () => {
    expect(decideTds({ requested: true, supplierTdsCategoryId: 'x', supplierPan: null }).warnings[0]).toMatch(/206AA/);
    expect(decideTds({ requested: false, supplierTdsCategoryId: 'x', supplierPan: 'AAPFU0939F' }).warnings[0]).toMatch(
      /switched off/,
    );
  });
});

describe('MSME 43B(h)', () => {
  it('warns for micro/small above 45 days only', () => {
    expect(msmePaymentWarning('MICRO', 60)).toMatch(/45-day/);
    expect(msmePaymentWarning('SMALL', 45)).toBeNull();
    expect(msmePaymentWarning('MEDIUM', 90)).toBeNull();
    expect(msmePaymentWarning('NONE', 90)).toBeNull();
  });
});

describe('customer TDS on receipts', () => {
  it('accepts zero and normal TDS, rejects above 20% of taxable value', () => {
    expect(customerTdsProblem(0, 1000)).toBeNull();
    expect(customerTdsProblem(20, 1000)).toBeNull();
    expect(customerTdsProblem(200, 1000)).toBeNull();
    expect(customerTdsProblem(200.01, 1000)).toMatch(/20%/);
  });
});
