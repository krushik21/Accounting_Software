/**
 * openapi.json is the machine-readable half of the Wrapper contract
 * (docs/INTEGRATION/WRAPPER_CONTRACT.md). The Main Backend's tests check what they send against it,
 * so it must match the code. After a deliberate change:
 *   UPDATE_OPENAPI=1 yarn vitest run test/openapi-snapshot
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Test } from '@nestjs/testing';
import { expect, it } from 'vitest';
import { ErpNextClient } from '../src/erpnext/erpnext.client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const FILE = new URL('../openapi.json', import.meta.url);

it('openapi.json is what the code serves', async () => {
  Object.assign(process.env, {
    WRAPPER_DATABASE_URL: 'postgresql://u:p@localhost:5433/db',
    ERPNEXT_BASE_URL: 'http://erp.test',
    ERPNEXT_SITE_NAME: 'accounting.localhost',
    SERVICE_AUTH_ALLOWED_ISSUERS: 'main-backend',
  });
  const { AppModule } = await import('../src/app.module.js');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ $disconnect: async () => undefined, onModuleDestroy: async () => undefined })
    .overrideProvider(ErpNextClient)
    .useValue({})
    .compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  const { buildSwaggerDocument } = await import('../src/swagger.js');
  const now = `${JSON.stringify(buildSwaggerDocument(app), null, 2)}\n`;
  await app.close();
  if (process.env.UPDATE_OPENAPI) writeFileSync(FILE, now);
  expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual(JSON.parse(now));
});
