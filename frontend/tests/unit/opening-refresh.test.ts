import { describe, expect, it } from 'vitest';
import { refreshWhileSyncing, type Opening } from '@/features/opening/opening-api';

const withCash = (syncStatus: string) =>
  ({ receivables: [], payables: [], cashBank: [{ syncStatus }], stock: [] }) as unknown as Opening;

describe('opening balances refresh', () => {
  it('keeps reloading only while something is still syncing', () => {
    expect(refreshWhileSyncing(withCash('PENDING'))).toBe(3000);
    expect(refreshWhileSyncing(withCash('PROCESSING'))).toBe(3000);
    expect(refreshWhileSyncing(withCash('SUCCESS'))).toBe(false);
    expect(refreshWhileSyncing(withCash('FAILED'))).toBe(false);
    expect(refreshWhileSyncing(undefined)).toBe(false);
  });
});
