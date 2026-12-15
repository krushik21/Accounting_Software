import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CORRELATION_HEADER } from './correlation-id.middleware.js';
import { ErrorCode, ErrorDetail, AppError } from './error-codes.js';

/** Converts every error into the standard error envelope. Never leaks stack traces or ERPNext internals. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const correlationId = String(req.headers[CORRELATION_HEADER] ?? '');

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = ErrorCode.INTERNAL_ERROR;
    let message = 'Unexpected error';
    let retryable = false;
    let details: ErrorDetail[] = [];

    if (exception instanceof AppError) {
      ({ httpStatus: status, code, message, retryable, details } = exception);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      code = mapStatusToCode(status);
      message = typeof body === 'string' ? body : exception.message;
      if (
        typeof body === 'object' &&
        body &&
        Array.isArray((body as { message?: unknown }).message)
      ) {
        details = (body as { message: string[] }).message.map((issue) => ({ issue }));
      }
    } else {
      this.logger.error(
        `Unhandled error correlationId=${correlationId}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    res.status(status).json({
      success: false,
      error: { code, message, details, retryable },
      meta: { correlationId },
    });
  }
}

function mapStatusToCode(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ErrorCode.VALIDATION_FAILED;
    case 401:
      return ErrorCode.UNAUTHENTICATED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 409:
      return ErrorCode.CONFLICT_STATE;
    default:
      return ErrorCode.INTERNAL_ERROR;
  }
}
