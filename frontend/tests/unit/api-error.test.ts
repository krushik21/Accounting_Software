import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { ApiClientError, normalizeApiError } from '@/services/api/api-error';

describe('normalizeApiError', () => {
  it('extracts standard backend error envelope fields', () => {
    const axiosError = new AxiosError(
      'Request failed',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 400,
        statusText: 'Bad Request',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          success: false,
          error: {
            code: 'VALIDATION_FAILED',
            message: 'GSTIN is not valid',
            details: [{ field: 'gstin', issue: 'Invalid check digit' }],
            retryable: false,
          },
          meta: { correlationId: 'corr-123' },
        },
      },
    );

    const normalized = normalizeApiError(axiosError);
    expect(normalized).toBeInstanceOf(ApiClientError);
    expect(normalized.status).toBe(400);
    expect(normalized.code).toBe('VALIDATION_FAILED');
    expect(normalized.message).toBe('GSTIN is not valid');
    expect(normalized.details).toEqual([{ field: 'gstin', issue: 'Invalid check digit' }]);
    expect(normalized.correlationId).toBe('corr-123');
    expect(normalized.retryable).toBe(false);
  });

  it('handles generic Error instances', () => {
    const normalized = normalizeApiError(new Error('Boom'));
    expect(normalized.code).toBe('UNKNOWN_ERROR');
    expect(normalized.message).toBe('Boom');
  });
});
