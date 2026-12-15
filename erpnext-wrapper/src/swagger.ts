import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

export const SWAGGER_PATH = 'api/v1/docs';

/**
 * Swagger UI for testing the Wrapper API (owner decision 2026-12-14: Swagger, not Postman).
 * The Wrapper is internal-only: never enable this where the Wrapper is reachable from outside.
 * Click "Authorize" and paste a token from `yarn token:dev <tenantId>`.
 */
/** The OpenAPI document (also used by test/api-docs.e2e-spec.ts to check every endpoint is documented). */
export function buildSwaggerDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('ERPNext Wrapper API (internal)')
    .setDescription('Standard accounting-engine contract used only by the Main Backend (ADR-001).')
    .setVersion('0.1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT (Ed25519, ADR-012)' },
      'service',
    )
    .addGlobalParameters({
      name: 'X-Tenant-Id',
      in: 'header',
      required: false,
      schema: { type: 'string' },
    })
    .build();
  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(SWAGGER_PATH, app, () => buildSwaggerDocument(app), {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
    swaggerOptions: { persistAuthorization: true },
  });
}
