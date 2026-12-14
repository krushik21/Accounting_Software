import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const CORRELATION_HEADER = 'x-correlation-id';
const SAFE_ID = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * Reuses the caller's X-Correlation-Id (or creates one), echoes it on the
 * response, and writes one log line per request that includes it, so a
 * request can be followed across the backend and the Wrapper.
 * Only method, path (no query string), status, duration and id are logged:
 * never headers or bodies, which can hold tokens or business data.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.header(CORRELATION_HEADER);
    const id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
    req.headers[CORRELATION_HEADER] = id;
    res.setHeader('X-Correlation-Id', id);

    const started = process.hrtime.bigint();
    const path = req.originalUrl.split('?')[0];
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      this.logger.log(
        `${req.method} ${path} ${res.statusCode} ${ms.toFixed(1)}ms correlationId=${id}`,
      );
    });
    next();
  }
}
