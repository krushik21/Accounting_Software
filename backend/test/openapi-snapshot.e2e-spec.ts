/**
 * Keeps `openapi.json` (the committed API contract) in step with the controllers. The frontend
 * generates its request/response types from this file, so a changed endpoint must change the file.
 * Update it with:  UPDATE_OPENAPI=1 yarn test:e2e openapi-snapshot
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountingEngineClient } from '../src/accounting-engine/accounting-engine.client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const FILE = fileURLToPath(new URL('../openapi.json', import.meta.url));

describe('OpenAPI contract snapshot', () => {
  let app: INestApplication;
  let json: string;

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: 'postgresql://u:p@localhost:5434/db',
      ACCOUNTING_ENGINE_URL: 'http://wrapper.test/api/v1',
      AUTH_JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-1234',
      SYNC_WORKER_ENABLED: 'false',
    });
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ $disconnect: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(AccountingEngineClient)
      .useValue({})
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    const { buildSwaggerDocument } = await import('../src/swagger.js');
    json = `${JSON.stringify(buildSwaggerDocument(app), null, 2)}\n`;
  });

  afterAll(async () => app?.close());

  it('matches the committed openapi.json', () => {
    if (process.env.UPDATE_OPENAPI) {
      writeFileSync(FILE, json);
      return;
    }
    expect(json, 'openapi.json is out of date: run UPDATE_OPENAPI=1 yarn test:e2e openapi-snapshot').toBe(
      readFileSync(FILE, 'utf8'),
    );
  });
});
