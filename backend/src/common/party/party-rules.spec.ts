import { describe, it, expect } from 'vitest';
import {
  checkAddress,
  checkAddressSet,
  checkContactSet,
  checkPartyGst,
  partyPan,
} from './party-rules.js';

const GSTIN = '24AAACR5055K1ZD';

describe('party rules (shared)', () => {
  it('needs a valid GSTIN for registered categories and none for unregistered/overseas', () => {
    expect(checkPartyGst('REGISTERED_REGULAR', GSTIN, null)).toEqual([]);
    expect(checkPartyGst('REGISTERED_REGULAR', null, null)[0].field).toBe('gstin');
    expect(checkPartyGst('REGISTERED_REGULAR', '24AAACR5055K1Z5', null)[0].issue).toMatch(
      /check digit/,
    );
    expect(checkPartyGst('UNREGISTERED', GSTIN, null)[0].issue).toMatch(/no GSTIN/);
    expect(checkPartyGst('UNREGISTERED', null, 'ABCPE1234F')).toEqual([]);
  });

  it('checks PAN format and that it matches the GSTIN', () => {
    expect(checkPartyGst('UNREGISTERED', null, 'ABC')[0].field).toBe('pan');
    expect(checkPartyGst('REGISTERED_REGULAR', GSTIN, 'ABCPE1234F')[0].issue).toMatch(/match/);
    expect(checkPartyGst('REGISTERED_REGULAR', GSTIN, 'AAACR5055K')).toEqual([]);
    expect(partyPan(GSTIN, null)).toBe('AAACR5055K');
    expect(partyPan(null, 'ABCPE1234F')).toBe('ABCPE1234F');
  });

  it('checks address state and that its GSTIN belongs to the party PAN and state', () => {
    expect(
      checkAddress({ addressType: 'BILLING', stateCode: '24', gstin: GSTIN }, 'AAACR5055K'),
    ).toEqual([]);
    expect(checkAddress({ addressType: 'BILLING', stateCode: '99' }, null)[0].issue).toMatch(
      /state code/,
    );
    expect(
      checkAddress({ addressType: 'BILLING', stateCode: '27', gstin: GSTIN }, 'AAACR5055K').length,
    ).toBeGreaterThan(0);
    expect(
      checkAddress({ addressType: 'BILLING', stateCode: '24', gstin: GSTIN }, 'ABCPE1234F')[0]
        .issue,
    ).toMatch(/same PAN/);
  });

  it('needs exactly one main billing address and at most one main contact', () => {
    const b = { addressType: 'BILLING' as const, stateCode: '24', isPrimary: true };
    expect(checkAddressSet([b])).toEqual([]);
    expect(checkAddressSet([{ ...b, isPrimary: false }])).toHaveLength(1);
    expect(checkAddressSet([b, b])).toHaveLength(1);
    expect(checkAddressSet([b, { ...b, isActive: false }])).toEqual([]);
    expect(checkContactSet([{ isPrimary: true }, { isPrimary: true }])).toHaveLength(1);
  });
});

describe('PAN holder type', () => {
  it('rejects an impossible 4th character', () => {
    expect(checkPartyGst('UNREGISTERED', null, 'ABCDE1234F')[0].issue).toMatch(/holder type/);
    expect(checkPartyGst('UNREGISTERED', null, 'ABCPE1234F')).toEqual([]);
  });
});
