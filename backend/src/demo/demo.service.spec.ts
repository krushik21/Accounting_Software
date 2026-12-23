import { describe, expect, it, vi } from 'vitest';
import { validateGstin } from '../companies/gstin.js';
import { demoParties } from './demo-parties.js';
import { DemoService } from './demo.service.js';

const ctx = {} as never;

function service(env: Record<string, string>, existing: string[] = []) {
  const create = vi.fn().mockResolvedValue({});
  const rows = async () => existing.map((name) => ({ name }));
  const prisma = {
    company: {
      findMany: async () => [{ id: 'c1', abbreviation: 'SSMT', accountingReadyAt: new Date() }],
    },
    masterListEntry: { findFirst: async () => ({ id: 'g1' }) },
    customer: { findMany: rows },
    supplier: { findMany: rows },
    item: { findMany: async () => [{ itemName: 'Silk Fabric' }] },
    hsnCode: { findFirst: async () => ({ id: 'h1', _count: { rates: 1 } }) },
  };
  const demo = new DemoService(
    { get: (k: string) => env[k] } as never,
    prisma as never,
    {} as never,
    { create } as never,
    { create } as never,
    { create } as never,
    { create } as never,
  );
  return { demo, create };
}

describe('demo parties', () => {
  it('has 5 customers and 5 suppliers with GSTINs the app accepts', () => {
    const { customers, suppliers } = demoParties('SSMT');
    expect([customers.length, suppliers.length]).toEqual([5, 5]);
    for (const p of [...customers, ...suppliers]) {
      if ('gstin' in p) expect(validateGstin(p.gstin!, p.addresses[0]!.stateCode)).toEqual([]);
    }
  });

  it('is off unless switched on, and always off in production', async () => {
    for (const env of [{}, { DEMO_DATA: 'true', NODE_ENV: 'production' }]) {
      const { demo, create } = service(env as Record<string, string>);
      expect(demo.enabled()).toBe(false);
      await expect(demo.add('u1', ctx)).rejects.toThrow('switched off');
      expect(create).not.toHaveBeenCalled();
    }
  });

  it('adds only the parties that are not there yet', async () => {
    const { demo } = service({ DEMO_DATA: 'true' }, ['Meera Garments SSMT']);
    await expect(demo.add('u1', ctx)).resolves.toEqual({ customers: 4, suppliers: 5, items: 4 });
  });
});
