import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import {
  normalizeApiError,
  OUT_OF_DATE_SERVER_MESSAGE,
  SERVER_FAULT_MESSAGE,
} from '@/services/api/api-error';

function axiosErr(status: number, error: { code: string; message: string; details?: unknown[] }) {
  const res = {
    status,
    data: {
      success: false,
      error: { details: [], retryable: false, ...error },
      meta: { correlationId: 'ref-1' },
    },
  } as AxiosResponse;
  return new AxiosError('x', 'ERR_BAD_RESPONSE', undefined, undefined, res);
}

describe('normalizeApiError', () => {
  it('never shows "Cannot GET /api/..." when the server is older than the app', () => {
    const e = normalizeApiError(
      axiosErr(404, { code: 'NOT_FOUND', message: 'Cannot GET /api/stock/ledger?limit=200' }),
    );
    expect(e.message).toBe(OUT_OF_DATE_SERVER_MESSAGE);
    expect(e.correlationId).toBe('ref-1');
  });

  it('hides technical text for server faults but keeps the reference', () => {
    const e = normalizeApiError(
      axiosErr(500, { code: 'INTERNAL_ERROR', message: 'Unexpected error' }),
    );
    expect(e.message).toBe(SERVER_FAULT_MESSAGE);
    expect(e.correlationId).toBe('ref-1');
  });

  it('keeps the server message for business and validation errors', () => {
    const e = normalizeApiError(
      axiosErr(409, {
        code: 'CONFLICT_STATE',
        message: 'A record with the same gstin already exists',
      }),
    );
    expect(e.message).toBe('A record with the same gstin already exists');
  });

  it('keeps readable messages from the accounting-sync layer', () => {
    const e = normalizeApiError(
      axiosErr(503, {
        code: 'ACCOUNTING_ENGINE_ERROR',
        message: 'Waiting for supplier to reach accounting',
      }),
    );
    expect(e.message).toBe('Waiting for supplier to reach accounting');
  });
});
