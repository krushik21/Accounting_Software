import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { map, Observable } from 'rxjs';
import { CORRELATION_HEADER } from './correlation-id.middleware.js';

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta: { correlationId: string };
}

/** Wraps every successful response as { success: true, data, meta }. */
@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<T, SuccessEnvelope<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<SuccessEnvelope<T>> {
    const req = context.switchToHttp().getRequest<Request>();
    const correlationId = String(req.headers[CORRELATION_HEADER] ?? '');
    return next
      .handle()
      .pipe(map((data) => ({ success: true as const, data, meta: { correlationId } })));
  }
}
