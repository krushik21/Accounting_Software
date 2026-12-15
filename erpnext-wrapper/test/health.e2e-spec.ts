import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ErpNextClient } from '../src/erpnext/erpnext.client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    Object.assign(process.env, {
      WRAPPER_DATABASE_URL: 'postgresql://u:p@localhost:5433/db',
      ERPNEXT_BASE_URL: 'http://erp.test',
      ERPNEXT_SITE_NAME: 'accounting.localhost',
      SERVICE_AUTH_ALLOWED_ISSUERS: 'main-backend',
    });
    // Imported after env is set: ConfigModule validates the environment when the module loads.
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        isReachable: async () => true,
        $disconnect: async () => undefined,
        onModuleDestroy: async () => undefined,
      })
      .overrideProvider(ErpNextClient)
      .useValue({ ping: async () => true, getLoggedUser: async () => 'wrapper@test' })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    const { setupSwagger } = await import('../src/swagger.js');
    setupSwagger(app);
    await app.init();
  });

  afterAll(async () => app.close());

  it('GET /api/v1/health is public and enveloped, echoing the correlation id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Correlation-Id', 'abc-123')
      .expect(200);
    expect(res.body).toEqual({
      success: true,
      data: { status: 'ok', service: 'erpnext-wrapper' },
      meta: { correlationId: 'abc-123' },
    });
    expect(res.headers['x-correlation-id']).toBe('abc-123');
  });

  it('GET /api/v1/health/ready requires a service token', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED_SERVICE');
    expect(res.body.meta.correlationId).toBeTruthy();
  });

  it('serves the OpenAPI document for Swagger UI', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/docs-json').expect(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths)).toContain('/api/v1/health/ready');
  });
});
