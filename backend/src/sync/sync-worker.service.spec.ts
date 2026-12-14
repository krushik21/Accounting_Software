import { describe, it, expect } from 'vitest';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { backoffMs, isRetryable } from './sync-worker.service.js';

describe('sync retry rules (REQ-ARC-014, REQ-COM-007)', () => {
  it('backs off exponentially, capped, with ±20% jitter', () => {
    const mid = () => 0.5;
    expect(backoffMs(1, 5000, 900000, mid)).toBe(5000);
    expect(backoffMs(2, 5000, 900000, mid)).toBe(10000);
    expect(backoffMs(4, 5000, 900000, mid)).toBe(40000);
    expect(backoffMs(20, 5000, 900000, mid)).toBe(900000);
    expect(backoffMs(1, 5000, 900000, () => 0)).toBe(4000);
    expect(backoffMs(1, 5000, 900000, () => 1)).toBe(6000);
  });

  it('retries temporary problems, not ones that would fail the same way again', () => {
    expect(isRetryable(new AppError(ErrorCode.TIMEOUT, 'x', 504, true))).toBe(true);
    expect(isRetryable(new AppError(ErrorCode.ACCOUNTING_ENGINE_ERROR, 'x', 502, true))).toBe(true);
    expect(isRetryable(new AppError(ErrorCode.UNAUTHORIZED_SERVICE, 'x', 401))).toBe(true);
    expect(isRetryable(new Error('socket hang up'))).toBe(true);
    expect(isRetryable(new AppError(ErrorCode.ENGINE_VALIDATION_ERROR, 'x', 422))).toBe(false);
    expect(isRetryable(new AppError(ErrorCode.VALIDATION_FAILED, 'x', 400))).toBe(false);
    expect(isRetryable(new AppError(ErrorCode.CONFLICT_STATE, 'x', 409))).toBe(false);
    expect(isRetryable(new AppError(ErrorCode.ENGINE_PERMISSION_DENIED, 'x', 502))).toBe(false);
  });
});
