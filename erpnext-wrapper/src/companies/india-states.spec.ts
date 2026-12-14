import { describe, it, expect } from 'vitest';
import { financialYearFor, GST_STATES } from './india-states.js';

describe('financialYearFor (REQ-COM-004: April–March)', () => {
  it('April onwards belongs to the year starting that April', () => {
    expect(financialYearFor('2026-04-01')).toEqual({
      name: '2026-2027',
      start: '2026-04-01',
      end: '2027-03-31',
    });
    expect(financialYearFor('2026-12-14')).toEqual({
      name: '2026-2027',
      start: '2026-04-01',
      end: '2027-03-31',
    });
  });
  it('January–March belongs to the previous April', () => {
    expect(financialYearFor('2027-03-31').name).toBe('2026-2027');
    expect(financialYearFor('2027-01-01').name).toBe('2026-2027');
  });
});

describe('GST state names', () => {
  it('maps codes to India Compliance state names', () => {
    expect(GST_STATES['24']).toBe('Gujarat');
    expect(GST_STATES['27']).toBe('Maharashtra');
    expect(GST_STATES['99']).toBeUndefined();
  });
});
