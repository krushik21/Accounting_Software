import type { Request } from 'express';
import { CORRELATION_HEADER } from '../common/correlation-id.middleware.js';
import type { RequestContext } from './auth.service.js';

export function requestContext(req: Request): RequestContext {
  return {
    correlationId: String(req.headers[CORRELATION_HEADER] ?? '') || undefined,
    ipAddress: req.ip,
  };
}
