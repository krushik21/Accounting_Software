import { describe, it, expect } from 'vitest';
import { gstinCheckChar, panFromGstin, validateGstin } from './gstin.js';

describe('GSTIN (REQ-COM-003)', () => {
  it('computes the check character of known valid GSTINs', () => {
    expect(gstinCheckChar('27AAPFU0939F1Z')).toBe('V');
    expect(gstinCheckChar('29AAGCB7383J1Z')).toBe('4');
  });

  it('accepts a valid GSTIN matching its state', () => {
    expect(validateGstin('24AAPFU0939F1Z1', '24')).toEqual([]);
    expect(panFromGstin('24AAPFU0939F1Z1')).toBe('AAPFU0939F');
  });

  it('rejects bad format, wrong check digit, unknown or mismatched state', () => {
    expect(validateGstin('24AAPFU0939F', '24')[0]).toMatch(/format/);
    expect(validateGstin('24AAPFU0939F1Z2', '24')).toContain(
      'GSTIN check digit does not match (typing mistake?)',
    );
    expect(validateGstin('24AAPFU0939F1Z1', '27')).toContain(
      'first 2 digits of the GSTIN must match the state code',
    );
    expect(validateGstin('99AAPFU0939F1Z' + gstinCheckChar('99AAPFU0939F1Z'), '99')).toContain(
      'state code is not a valid GST state code',
    );
  });

  it('rejects a PAN with an invalid holder type (4th PAN character)', () => {
    const first14 = '24ABCDE1234F1Z';
    expect(validateGstin(first14 + gstinCheckChar(first14), '24')).toContain(
      'the PAN inside the GSTIN (characters 3–12) has an invalid holder type',
    );
  });
});
