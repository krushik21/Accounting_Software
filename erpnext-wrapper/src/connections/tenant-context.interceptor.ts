import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import type { AuthedRequest } from '../auth/service-auth.guard.js';
import { callContext } from './connection.context.js';

/** After the service token is verified, every ERPNext call in this request goes to that company's site. */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const tenantId = req.service?.tenantId;
    return new Observable((subscriber) => {
      callContext.run({ tenantId }, () => next.handle().subscribe(subscriber));
    });
  }
}
