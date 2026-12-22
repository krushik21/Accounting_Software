import { describe, it, expect } from 'vitest';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { callContext } from './connection.context.js';
import { ConnectionsService } from './connections.service.js';

const DTO = {
  baseUrl: 'http://erp.test',
  siteName: 'acme.localhost',
  apiKey: 'key1234567',
  apiSecret: 'sec',
};

function make(
  over: {
    alive?: boolean;
    user?: string | Error;
    roles?: string[];
    apps?: { app_name: string; app_version?: string }[];
    companies?: string[];
    registered?: Record<string, string>;
    owners?: Record<string, string>;
    legacyCount?: number;
  } = {},
) {
  const used: (string | undefined)[] = [];
  const erp = {
    ping: async () => {
      used.push(callContext.getStore()?.override?.siteName);
      if (over.alive === false) throw new Error('down');
      return true;
    },
    getLoggedUser: async () => {
      if (over.user instanceof Error) throw over.user;
      return over.user ?? 'Administrator';
    },
    getDoc: async (dt: string) =>
      dt === 'User'
        ? { roles: (over.roles ?? []).map((role) => ({ role })) }
        : {
            installed_applications: over.apps ?? [
              { app_name: 'erpnext', app_version: '16.1.0' },
              { app_name: 'india_compliance', app_version: '16.0.0' },
            ],
          },
    listDocs: async () => (over.companies ?? []).map((name) => ({ name })),
  };
  const saved: unknown[] = [];
  const forgotten: string[] = [];
  const store = {
    remove: async (t: string) => void forgotten.push(`connection:${t}`),
    ownerOf: async (u: string, s: string) => over.owners?.[`${u}|${s}`] ?? null,
    defaultConnection: () => ({
      baseUrl: 'http://localhost:8080',
      siteName: 'accounting.localhost',
      apiKey: '',
      apiSecret: '',
    }),
    save: async (t: string, c: unknown) => void saved.push([t, c]),
    describe: async () => ({
      baseUrl: 'http://erp.test',
      siteName: 'acme.localhost',
      keyHint: '…4567',
      sharedDefault: false,
      lastCheckedAt: new Date(),
    }),
  };
  const prisma = {
    tenantConnection: { findMany: async () => [] },
    tenant: {
      deleteMany: async ({ where }: { where: { tenantId: string } }) =>
        void forgotten.push(`tenant:${where.tenantId}`),
      count: async () => over.legacyCount ?? 0,
      findUnique: async ({ where }: { where: { erpCompany?: string } }) =>
        where.erpCompany && over.registered?.[where.erpCompany]
          ? { tenantId: over.registered[where.erpCompany] }
          : null,
    },
  };
  const config = { get: () => true };
  return {
    svc: new ConnectionsService(erp as never, store as never, prisma as never, config as never),
    used,
    saved,
    forgotten,
  };
}

describe('ConnectionsService.test', () => {
  it('passes every check on a fresh, correct site and tries the pasted site, not the default', async () => {
    const { svc, used } = make();
    const r = await svc.test(DTO, 't1');
    expect(r.ok).toBe(true);
    expect(r.checks.map((c) => c.id)).toEqual(['address', 'key', 'permission', 'apps', 'site']);
    expect(used).toEqual(['acme.localhost']);
  });

  it('says so when the address cannot be reached', async () => {
    const r = await make({ alive: false }).svc.test(DTO);
    expect(r.ok).toBe(false);
    expect(r.checks[0].message).toMatch(/Could not reach ERPNext/);
    expect(r.checks).toHaveLength(1);
  });

  it('says so when the key is refused', async () => {
    const err = new WrapperError(ErrorCode.ENGINE_PERMISSION_DENIED, 'no', 403);
    const r = await make({ user: err }).svc.test(DTO);
    expect(r.checks.at(-1)).toMatchObject({ id: 'key', ok: false });
    expect(r.checks.at(-1)!.message).toMatch(/did not accept this key and secret/);
  });

  it('needs a System Manager unless the key is the Administrator', async () => {
    expect(
      (await make({ user: 'ops@x', roles: ['Accounts User'] }).svc.test(DTO)).checks.find(
        (c) => c.id === 'permission',
      )!.ok,
    ).toBe(false);
    expect((await make({ user: 'ops@x', roles: ['System Manager'] }).svc.test(DTO)).ok).toBe(true);
  });

  it('needs ERPNext 16 and India Compliance', async () => {
    const r = await make({ apps: [{ app_name: 'erpnext', app_version: '15.4.0' }] }).svc.test(DTO);
    const apps = r.checks.find((c) => c.id === 'apps')!;
    expect(apps.ok).toBe(false);
    expect(apps.message).toMatch(/version 16 is needed/);
    expect(apps.message).toMatch(/India Compliance is not installed/);
  });

  it('refuses a site that already belongs to another company', async () => {
    const r1 = await make({ owners: { 'http://erp.test|acme.localhost': 'other' } }).svc.test(
      DTO,
      't1',
    );
    expect(r1.checks.find((c) => c.id === 'site')!.message).toMatch(
      /Another company already uses this site/,
    );
    const r2 = await make({
      companies: ['Taken Ltd'],
      registered: { 'Taken Ltd': 'other' },
    }).svc.test(DTO, 't1');
    expect(r2.checks.find((c) => c.id === 'site')!.message).toMatch(/belongs to another company/);
    // its own company on the site is fine
    expect(
      (await make({ companies: ['Mine'], registered: { Mine: 't1' } }).svc.test(DTO, 't1')).ok,
    ).toBe(true);
  });

  it('refuses the shared default site while older companies still use it', async () => {
    const { svc } = make({ legacyCount: 1 });
    const r = await svc.test(
      { ...DTO, baseUrl: 'http://localhost:8080', siteName: 'accounting.localhost' },
      't1',
    );
    expect(r.checks.find((c) => c.id === 'site')!.message).toMatch(/shared site/);
  });

  it('saves only when every check passes, and never returns the secret', async () => {
    const good = make();
    const view = await good.svc.save('t1', DTO);
    expect(JSON.stringify(view)).not.toContain('sec');
    expect(good.saved).toHaveLength(1);
    const bad = make({ alive: false });
    await expect(bad.svc.save('t1', DTO)).rejects.toThrow(/Could not reach/);
    expect(bad.saved).toHaveLength(0);
  });
});

describe('ConnectionsService.forget', () => {
  it('removes the registration and the saved key of a company the app deleted, and only that', async () => {
    const { svc, forgotten } = make();
    await svc.forget('t1');
    expect(forgotten.sort()).toEqual(['connection:t1', 'tenant:t1']);
  });
});
