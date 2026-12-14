import { EventEmitter } from 'node:events';
import { describe, it, expect, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { CorrelationIdMiddleware } from './correlation-id.middleware.js';

function run(headerValue?: string) {
  const req = {
    headers: {} as Record<string, string>,
    method: 'GET',
    originalUrl: '/x/health/ready?secret=1',
    header: () => headerValue,
  } as unknown as Request;
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200,
    setHeader: vi.fn(),
  }) as unknown as Response & EventEmitter;
  const next = vi.fn() as NextFunction;
  const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  new CorrelationIdMiddleware().use(req, res, next);
  res.emit('finish');
  return { req, res, next, log };
}

describe('CorrelationIdMiddleware', () => {
  it('keeps a safe incoming id, echoes it and logs it', () => {
    const { req, res, next, log } = run('setup-010');
    expect(req.headers['x-correlation-id']).toBe('setup-010');
    expect(res.setHeader).toHaveBeenCalledWith('X-Correlation-Id', 'setup-010');
    expect(next).toHaveBeenCalled();
    const line = String(log.mock.calls.at(-1)?.[0]);
    expect(line).toContain('correlationId=setup-010');
    expect(line).toContain('GET /x/health/ready 200');
    expect(line).not.toContain('secret');
  });

  it('replaces an unsafe id with a generated one', () => {
    const { req } = run('bad id\nwith newline');
    expect(req.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
