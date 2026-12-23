import { describe, expect, it } from 'vitest';
import {
  currentFinancialYearStart,
  gstinCheckChar,
  gstinProblem,
  gstRateProblem,
  gstRatesFor,
  gstTreatmentProblem,
  hsnKindFromCode,
  isRealIsoDate,
  isValidIfsc,
  isValidIndianPhone,
  isValidMoneyInput,
  isValidPan,
  isValidPincode,
  isValidUdyam,
  maskAccountNumber,
  panHolderType,
} from '@/lib/validators/india';

describe('PAN', () => {
  it('accepts valid PANs and reads the holder type', () => {
    expect(isValidPan('AAPFU0939F')).toBe(true);
    expect(panHolderType('AAPFU0939F')).toBe('Firm / LLP');
    expect(isValidPan('ABCPE1234F')).toBe(true);
  });
  it('rejects bad format and invalid holder type', () => {
    expect(isValidPan('ABCDE1234F')).toBe(false); // 4th char D is not a holder type
    expect(isValidPan('AAPFU09391')).toBe(false);
    expect(isValidPan('aapfu0939f')).toBe(false);
    expect(isValidPan('AAPFU0939')).toBe(false);
  });
});

describe('GSTIN', () => {
  it('accepts real GSTINs (format, state, PAN type, check digit)', () => {
    expect(gstinProblem('24AAPFU0939F1Z1')).toBeNull();
    expect(gstinProblem('29AAGCB7383J1Z4')).toBeNull();
    expect(gstinCheckChar('27AAPFU0939F1Z')).toBe('V');
  });
  it('rejects a wrong check digit', () => {
    expect(gstinProblem('24AAPFU0939F1Z2')).toMatch(/check digit/);
  });
  it('rejects bad format, retired/unknown state codes, invalid PAN type', () => {
    expect(gstinProblem('24ABC')).toMatch(/15 characters/);
    expect(gstinProblem('28AAPFU0939F1Z' + gstinCheckChar('28AAPFU0939F1Z'))).toMatch(/state code/);
    expect(gstinProblem('25AAPFU0939F1Z' + gstinCheckChar('25AAPFU0939F1Z'))).toMatch(/state code/);
    expect(gstinProblem('24ABCDE1234F1Z' + gstinCheckChar('24ABCDE1234F1Z'))).toMatch(/PAN/);
  });
  it('accepts Ladakh (38) and Other Territory (97)', () => {
    for (const s of ['38', '97']) {
      const base = `${s}AAPFU0939F1Z`;
      expect(gstinProblem(base + gstinCheckChar(base))).toBeNull();
    }
  });
});

describe('IFSC, pincode, phone, udyam', () => {
  it('IFSC', () => {
    expect(isValidIfsc('SBIN0001234')).toBe(true);
    expect(isValidIfsc('HDFC0A12345')).toBe(true);
    expect(isValidIfsc('SBIN1001234')).toBe(false);
    expect(isValidIfsc('SBI00012345')).toBe(false);
    expect(isValidIfsc('sbin0001234')).toBe(false);
  });
  it('pincode', () => {
    expect(isValidPincode('395003')).toBe(true);
    expect(isValidPincode('095003')).toBe(false);
    expect(isValidPincode('39500')).toBe(false);
  });
  it('phone', () => {
    expect(isValidIndianPhone('98250 00000')).toBe(true);
    expect(isValidIndianPhone('+91 98250-00000')).toBe(true);
    expect(isValidIndianPhone('0261 2345678')).toBe(true);
    expect(isValidIndianPhone('12345 67890')).toBe(false);
    expect(isValidIndianPhone('98250')).toBe(false);
  });
  it('udyam', () => {
    expect(isValidUdyam('UDYAM-GJ-22-0012345')).toBe(true);
    expect(isValidUdyam('UDYAM-GJ-22-12345')).toBe(false);
  });
});

describe('dates, money, masking', () => {
  it('real dates only', () => {
    expect(isRealIsoDate('2026-04-01')).toBe(true);
    expect(isRealIsoDate('2026-02-30')).toBe(false);
    expect(isRealIsoDate('2026-13-01')).toBe(false);
  });
  it('financial year start', () => {
    expect(currentFinancialYearStart(new Date(2026, 11, 18))).toBe('2026-04-01');
    expect(currentFinancialYearStart(new Date(2027, 1, 10))).toBe('2026-04-01');
  });
  it('money allows max 2 decimals, no negatives', () => {
    expect(isValidMoneyInput('')).toBe(true);
    expect(isValidMoneyInput('450.5')).toBe(true);
    expect(isValidMoneyInput('450.555')).toBe(false);
    expect(isValidMoneyInput('-1')).toBe(false);
  });
  it('masks account numbers', () => {
    expect(maskAccountNumber('123456789012')).toBe('••••••••9012');
  });
});

describe('GST 2.0 rates', () => {
  it('12% and 28% only before 22 Sep 2025; 40% only from it', () => {
    expect(gstRateProblem(12, '2025-09-22')).toMatch(/withdrawn/);
    expect(gstRateProblem(12, '2025-09-21')).toBeNull();
    expect(gstRateProblem(40, '2025-09-21')).toMatch(/only from/);
    expect(gstRatesFor('2026-01-01')).toEqual([0, 0.25, 3, 5, 18, 40]);
    expect(gstRatesFor('2025-04-01')).toEqual([0, 0.25, 3, 5, 12, 18, 28]);
  });
  it('treatment vs rate', () => {
    expect(gstTreatmentProblem('TAXABLE', 0)).not.toBeNull();
    expect(gstTreatmentProblem('EXEMPT', 5)).not.toBeNull();
    expect(gstTreatmentProblem('NIL_RATED', 0)).toBeNull();
    expect(gstTreatmentProblem('TAXABLE', 5)).toBeNull();
  });
  it('SAC vs HSN', () => {
    expect(hsnKindFromCode('998314')).toBe('SERVICE');
    expect(hsnKindFromCode('620520')).toBe('GOODS');
  });
});
