import { describe, expect, it } from 'vitest';
import { formatDocCode } from './doc-number.js';

describe('formatDocCode', () => {
  it('pads to 4 digits and keeps growing past 9999', () => {
    expect(formatDocCode('PO', 7)).toBe('PO-0007');
    expect(formatDocCode('PINV', 12345)).toBe('PINV-12345');
  });
});
