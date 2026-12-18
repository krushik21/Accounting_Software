import axios from 'axios';
import type { ApiErrorDetail, ApiErrorEnvelope } from '@/types/api.types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: ApiErrorDetail[];
  public readonly retryable: boolean;
  public readonly correlationId?: string;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    details?: ApiErrorDetail[];
    retryable?: boolean;
    correlationId?: string;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details ?? [];
    this.retryable = params.retryable ?? false;
    this.correlationId = params.correlationId;
  }
}

/** What a person sees for a server fault (5xx): no technical words, plus how to get help. */
export const SERVER_FAULT_MESSAGE =
  'Something went wrong on our side, and your changes were not saved. Please try again. If it keeps happening, contact support and quote the reference below.';

/** The server has no such address: the app is newer than the server. Never show "Cannot GET /api/...". */
export const OUT_OF_DATE_SERVER_MESSAGE =
  'This part of the app needs a newer version of the server. Please restart or update the server and try again.';

const isMissingRoute = (status: number, message: string | undefined) =>
  status === 404 && /^Cannot (GET|POST|PUT|PATCH|DELETE) /.test(message ?? '');

export function normalizeApiError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }

  if (axios.isAxiosError<ApiErrorEnvelope>(error)) {
    const status = error.response?.status ?? 0;
    const envelope = error.response?.data;

    if (envelope && envelope.success === false && envelope.error) {
      const firstDetail = envelope.error.details?.[0]?.issue;
      const rawMessage = envelope.error.message || 'Request failed';
      const friendlyMessage = isMissingRoute(status, envelope.error.message)
        ? OUT_OF_DATE_SERVER_MESSAGE
        : status >= 500
          ? envelope.error.code === 'ACCOUNTING_ENGINE_ERROR' && rawMessage
            ? rawMessage
            : SERVER_FAULT_MESSAGE
          : rawMessage === 'Bad Request Exception' && firstDetail
            ? firstDetail
            : rawMessage;

      return new ApiClientError({
        message: friendlyMessage,
        status,
        code: envelope.error.code || 'INTERNAL_ERROR',
        details: envelope.error.details ?? [],
        retryable: Boolean(envelope.error.retryable),
        correlationId: envelope.meta?.correlationId,
      });
    }

    if (error.code === 'ECONNABORTED') {
      return new ApiClientError({
        message: 'The request timed out. Please try again.',
        status: 408,
        code: 'TIMEOUT',
        retryable: true,
      });
    }

    if (!error.response) {
      return new ApiClientError({
        message: 'Unable to reach the server. Check your network connection.',
        status: 0,
        code: 'NETWORK_ERROR',
        retryable: true,
      });
    }

    return new ApiClientError({
      message:
        status >= 500
          ? SERVER_FAULT_MESSAGE
          : 'The request could not be completed. Please try again.',
      status,
      code: 'INTERNAL_ERROR',
    });
  }

  if (error instanceof Error) {
    return new ApiClientError({
      message: error.message,
      status: 500,
      code: 'UNKNOWN_ERROR',
    });
  }

  return new ApiClientError({
    message: 'An unexpected error occurred',
    status: 500,
    code: 'UNKNOWN_ERROR',
  });
}
