import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export const SWAGGER_PATH = 'api/docs';

/**
 * Swagger UI for testing the Main Backend API (owner decision 2026-12-14: Swagger, not Postman).
 * UI at /api/docs, OpenAPI JSON at /api/docs-json. Disabled when SWAGGER_ENABLED=false.
 */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Accounting Software – Main Backend API')
    .setDescription('Business API used by the frontend. Requirement IDs are noted per endpoint.')
    .setVersion('0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'user')
    .build();
  SwaggerModule.setup(SWAGGER_PATH, app, () => SwaggerModule.createDocument(app, config), {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
    swaggerOptions: { persistAuthorization: true },
  });
}
