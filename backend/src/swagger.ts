import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

export const SWAGGER_PATH = 'api/docs';

/**
 * Swagger UI for testing the Main Backend API (owner decision 2026-12-14: Swagger, not Postman).
 * UI at /api/docs, OpenAPI JSON at /api/docs-json. Disabled when SWAGGER_ENABLED=false.
 */
/** The OpenAPI document (also used by test/api-docs.e2e-spec.ts to check every endpoint is documented). */
export function buildSwaggerDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Accounting Software – Main Backend API')
    .setDescription('Business API used by the frontend. Requirement IDs are noted per endpoint.')
    .setVersion('0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'user')
    .build();
  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(SWAGGER_PATH, app, () => buildSwaggerDocument(app), {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
    swaggerOptions: { persistAuthorization: true },
  });
}
