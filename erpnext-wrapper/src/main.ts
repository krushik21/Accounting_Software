import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.schema.js';
import { setupSwagger, SWAGGER_PATH } from './swagger.js';

export const API_PREFIX = 'api/v1';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.enableShutdownHooks();
  const config = app.get(ConfigService<Env, true>);
  const port = config.get('PORT', { infer: true });
  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    setupSwagger(app);
    new Logger('Bootstrap').log(`Swagger UI at http://localhost:${port}/${SWAGGER_PATH}`);
  }
  await app.listen(port);
  new Logger('Bootstrap').log(`erpnext-wrapper listening on :${port}/${API_PREFIX}`);
}

void bootstrap();
