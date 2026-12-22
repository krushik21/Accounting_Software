import { describe, expect, it } from 'vitest';
import { plainSyncError } from '@/lib/sync-error';

describe('plainSyncError', () => {
  it('never shows a code or the word engine', () => {
    const old = plainSyncError('ENGINE_VALIDATION_ERROR: Accounting engine rejected the request');
    expect(old).toBe('Accounting did not accept this. Check the details, then press Retry.');
    expect(plainSyncError('ACCOUNTING_ENGINE_ERROR: Accounting service is unreachable')).toMatch(
      /could not be reached/,
    );
    expect(plainSyncError('Worker stopped while processing; retried')).toMatch(/interrupted/);
    expect(plainSyncError('ENGINE_X: the engine is odd')).not.toMatch(/engine/i);
  });

  it('keeps a specific reason that is already in plain words', () => {
    expect(
      plainSyncError(
        'ENGINE_VALIDATION_ERROR: A bank, cheque or UPI payment needs a reference number and its date.',
      ),
    ).toBe('A bank, cheque or UPI payment needs a reference number and its date.');
  });

  it('is empty for nothing', () => {
    expect(plainSyncError(null)).toBe('');
  });
});
