import { applyDecorators } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';

/**
 * Swagger response documentation (standing rule, owner 2026-12-15; same helpers as the backend): every endpoint documents its
 * success response with a description and an example body, and only the errors it can really
 * return. All errors share one envelope. `test/api-docs.e2e-spec.ts` fails the build when one is missing.
 */

export class ErrorDetailDoc {
  @ApiPropertyOptional({ example: 'ifsc' }) field?: string;
  @ApiProperty({
    example: 'ifsc must be 11 characters: 4 letters, a zero, then 6 letters or digits',
  })
  issue!: string;
}

export class ErrorBodyDoc {
  @ApiProperty({
    example: 'VALIDATION_FAILED',
    description: 'Stable error code (API_DOCUMENTATION.md §1)',
  })
  code!: string;
  @ApiProperty({ example: 'Invalid ifsc' }) message!: string;
  @ApiProperty({ type: [ErrorDetailDoc] }) details!: ErrorDetailDoc[];
  @ApiProperty({ example: false, description: 'true when trying again later may succeed' })
  retryable!: boolean;
}

export class MetaDoc {
  @ApiProperty({ example: '3f2b8c1e-6a1d-4c55-9b7a-0d2f4e6a9c11' }) correlationId!: string;
}

/** Shape of every error response. */
export class ErrorEnvelopeDoc {
  @ApiProperty({ example: false }) success!: false;
  @ApiProperty({ type: ErrorBodyDoc }) error!: ErrorBodyDoc;
  @ApiProperty({ type: MetaDoc }) meta!: MetaDoc;
}

const META = { correlationId: '3f2b8c1e-6a1d-4c55-9b7a-0d2f4e6a9c11' };

/** The success response: `{ success: true, data, meta }` with an example of `data`. */
export function ApiSuccess(status: 200 | 201 | 202, description: string, data: unknown) {
  return ApiResponse({
    status,
    description,
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        data: {},
        meta: { $ref: getSchemaPath(MetaDoc) },
      },
      example: { success: true, data, meta: META },
    },
  });
}

/** Error codes each HTTP status uses (see API_DOCUMENTATION.md §1). */
const DEFAULT_CODE: Record<number, string> = {
  400: 'VALIDATION_FAILED',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT_STATE',
  422: 'ENGINE_VALIDATION_ERROR',
  502: 'ACCOUNTING_ENGINE_ERROR',
  503: 'ENGINE_UNAVAILABLE',
  504: 'TIMEOUT',
};

/** One possible error: status, when it happens, and (optionally) the code and message shown. */
export function ApiError(
  status: number,
  description: string,
  code = DEFAULT_CODE[status],
  message = description,
) {
  return applyDecorators(
    ApiExtraModels(ErrorEnvelopeDoc, ErrorBodyDoc, ErrorDetailDoc, MetaDoc),
    ApiResponse({
      status,
      description,
      schema: {
        allOf: [{ $ref: getSchemaPath(ErrorEnvelopeDoc) }],
        example: {
          success: false,
          error: { code, message, details: [], retryable: status >= 502 },
          meta: META,
        },
      },
    }),
  );
}

/** Common sets, so endpoints stay short. */
export const ApiValidationError = () =>
  ApiError(400, 'The request body or a parameter is not valid', 'VALIDATION_FAILED');
export const ApiNotFound = (what: string) => ApiError(404, `${what} not found`, 'NOT_FOUND');

/** 401 on every endpoint that needs a service token. */
export const ApiServiceAuth = () =>
  ApiError(
    401,
    'Service token missing, expired, or not signed by an allowed caller',
    'UNAUTHORIZED_SERVICE',
  );

/** Errors of every endpoint that works for one tenant (X-Tenant-Id). */
export const ApiTenantErrors = () =>
  applyDecorators(
    ApiError(
      400,
      'X-Tenant-Id header missing, or the body or a parameter is not valid',
      'VALIDATION_FAILED',
    ),
    ApiError(403, 'This company is not active in the Wrapper', 'TENANT_INACTIVE'),
    ApiError(404, 'No company is registered for this X-Tenant-Id', 'TENANT_NOT_FOUND'),
  );

/** Errors that come from calling ERPNext. `writes` adds the ones only a write can get. */
export const ApiEngineErrors = (writes = true) =>
  applyDecorators(
    ...(writes
      ? [
          ApiError(409, 'ERPNext reported a conflict with the current data', 'CONFLICT_STATE'),
          ApiError(
            422,
            'ERPNext rejected the data (its own validation)',
            'ENGINE_VALIDATION_ERROR',
          ),
        ]
      : []),
    ApiError(
      502,
      'ERPNext is unreachable, rejected the API key, or does not allow the integration user to do this',
      'ENGINE_UNAVAILABLE',
    ),
    ApiError(503, 'ERPNext API key is not configured in the Wrapper', 'ENGINE_UNAVAILABLE'),
    ApiError(504, 'ERPNext did not answer in time', 'TIMEOUT'),
  );
