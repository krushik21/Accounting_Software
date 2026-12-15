/**
 * Standing rule (owner 2026-12-15): every endpoint documents its success response (description and
 * example body) and the errors it can return, all in the shared error envelope. Protected endpoints
 * must list 401. This test fails when an endpoint is added without that.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { OpenAPIObject } from '@nestjs/swagger';
import { AccountingEngineClient } from '../src/accounting-engine/accounting-engine.client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

type Op = {
  summary?: string;
  security?: unknown[];
  responses: Record<
    string,
    { description?: string; content?: Record<string, { schema?: Record<string, unknown> }> }
  >;
};

describe('API documentation (every endpoint)', () => {
  let app: INestApplication;
  let doc: OpenAPIObject;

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
    doc = buildSwaggerDocument(app);
  });

  afterAll(async () => app?.close());

  const ops = () =>
    Object.entries(doc.paths).flatMap(([path, item]) =>
      Object.entries(item as Record<string, Op>)
        .filter(([m]) => ['get', 'post', 'put', 'patch', 'delete'].includes(m))
        .map(([m, op]) => ({ name: `${m.toUpperCase()} ${path}`, op })),
    );

  it('finds the endpoints', () => {
    expect(ops().length).toBeGreaterThan(30);
  });

  it('every endpoint has a summary and a documented success response with an example', () => {
    const missing = ops()
      .filter(({ op }) => {
        const ok = Object.entries(op.responses ?? {}).filter(([code]) => /^2\d\d$/.test(code));
        return (
          !op.summary ||
          ok.length === 0 ||
          ok.some(([, r]) => !r.description || !r.content?.['application/json']?.schema?.example)
        );
      })
      .map((o) => o.name);
    expect(missing).toEqual([]);
  });

  it('every error response uses the shared error envelope', () => {
    const bad = ops().flatMap(({ name, op }) =>
      Object.entries(op.responses ?? {})
        .filter(([code]) => /^[45]\d\d$/.test(code))
        .filter(([, r]) => !JSON.stringify(r.content ?? {}).includes('ErrorEnvelopeDoc'))
        .map(([code]) => `${name} ${code}`),
    );
    expect(bad).toEqual([]);
  });

  it('every protected endpoint lists 401', () => {
    const bad = ops()
      .filter(({ op }) => (op.security ?? []).length > 0 && !op.responses?.['401'])
      .map((o) => o.name);
    expect(bad).toEqual([]);
  });
});
