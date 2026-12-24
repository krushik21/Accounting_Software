import { describe, expect, it } from 'vitest';
import { callContext } from '../connections/connection.context.js';
import type { ErpNextClient } from '../erpnext/erpnext.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

describe('readiness', () => {
  it('checks the server’s own ERPNext site, not the calling company’s', async () => {
    const seen: (string | undefined)[] = [];
    const note = <T>(v: T) => {
      seen.push(callContext.getStore()?.tenantId);
      return Promise.resolve(v);
    };
    const controller = new HealthController(
      { isReachable: () => Promise.resolve(true) } as unknown as PrismaService,
      { ping: () => note(true), getLoggedUser: () => note('api@x') } as unknown as ErpNextClient,
    );

    const res = await callContext.run({ tenantId: 'dev-tenant' }, () =>
      controller.ready({} as never),
    );

    expect(res.status).toBe('ready');
    expect(seen).toEqual([undefined, undefined]);
  });
});
