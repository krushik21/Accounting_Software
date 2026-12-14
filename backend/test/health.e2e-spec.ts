import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AccountingEngineClient } from '../src/accounting-engine/accounting-engine.client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Health (e2e)', () => {
  let app: INestApplication;
  let engineReady = true;

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: 'postgresql://u:p@localhost:5434/db',
      ACCOUNTING_ENGINE_URL: 'http://wrapper.test/api/v1',
    });
    // Imported after env is set: ConfigModule validates the environment when the module loads.
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ isReachable: async () => true, $disconnect: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(AccountingEngineClient)
      .useValue({
        ready: async () => {
          if (!engineReady) throw new Error('down');
          return { status: 'ready', checks: { database: true, erpnext: true, erpnextAuth: true } };
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    const { setupSwagger } = await import('../src/swagger.js');
    setupSwagger(app);
    await app.init();
  });

  afterAll(async () => app.close());

  it('GET /api/health is enveloped and echoes the correlation id', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').set('X-Correlation-Id', 'abc').expect(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok', service: 'backend' }, meta: { correlationId: 'abc' } });
  });

  it('GET /api/health/ready is 200 when DB and the accounting engine are ready', async () => {
    engineReady = true;
    const res = await request(app.getHttpServer()).get('/api/health/ready').expect(200);
    expect(res.body.data.checks).toEqual({ database: true, accountingEngine: true });
  });

  it('GET /api/health/ready is 503 when the accounting engine is down', async () => {
    engineReady = false;
    const res = await request(app.getHttpServer()).get('/api/health/ready').expect(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.retryable).toBe(true);
  });

  it('serves the OpenAPI document for Swagger UI', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths)).toContain('/api/health/ready');
  });
});
