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
    } else if (isPrismaKnownError(exception)) {
      const mapped = mapPrismaError(exception);
      ({ status, code, message } = mapped);
      this.logger.warn(`Database error ${exception.code} correlationId=${correlationId}: ${exception.message}`);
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

interface PrismaKnownError {
  code: string;
  meta?: { target?: unknown; field_name?: unknown; modelName?: unknown; column?: unknown };
  message: string;
}

function isPrismaKnownError(e: unknown): e is PrismaKnownError {
  return (
    typeof e === 'object' &&
    e !== null &&
    (e as { name?: string }).name === 'PrismaClientKnownRequestError' &&
    typeof (e as { code?: unknown }).code === 'string'
  );
}

/** Turns the common database errors into a message a user can act on (never leaks SQL). */
function mapPrismaError(e: PrismaKnownError): { status: number; code: ErrorCode; message: string } {
  const target = Array.isArray(e.meta?.target) ? (e.meta.target as string[]).join(', ') : String(e.meta?.target ?? '');
  switch (e.code) {
    case 'P2002':
      return {
        status: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT_STATE,
        message: `A record with the same ${target || 'value'} already exists`,
      };
    case 'P2003':
      return {
        status: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT_STATE,
        message: 'This record refers to something that does not exist, or is still in use by other records',
      };
    case 'P2025':
      return { status: HttpStatus.NOT_FOUND, code: ErrorCode.NOT_FOUND, message: 'The record was not found (it may have been deleted)' };
    case 'P2022':
    case 'P2021':
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'The database is out of date for this version of the app. Run the database migrations (prisma migrate deploy) and restart',
      };
    default:
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        code: ErrorCode.INTERNAL_ERROR,
        message: `Database error (${e.code}). Quote the reference id to support`,
      };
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
