import { applyDecorators } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';

/**
 * Swagger response documentation (standing rule, owner 2026-12-15): every endpoint documents its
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
