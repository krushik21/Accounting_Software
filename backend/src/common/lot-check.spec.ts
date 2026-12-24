import { describe, expect, it } from 'vitest';
import type { Prisma } from '../generated/prisma/client.js';
import { requireLots } from './lot-check.js';

const tx = (held: string[]) =>
  ({
    item: { findMany: async () => [{ id: 'cloth', itemCode: 'C1', itemName: 'Cloth' }] },
    stockLedgerEntry: {
      count: async ({ where }: { where: { lotNumber: string } }) => (held.includes(where.lotNumber) ? 1 : 0),
    },
  }) as unknown as Prisma.TransactionClient;

const check = (direction: 'in' | 'out', itemId: string, lotNumber: string | null, held: string[] = []) =>
  requireLots(tx(held), { companyId: 'c', warehouseId: 'w', direction, lines: [{ itemId, lotNumber }] });

describe('requireLots', () => {
  it('asks for the lot of a lot-tracked item, coming or going', async () => {
    await expect(check('in', 'cloth', null)).rejects.toThrow('give the lot number');
    await expect(check('out', 'cloth', '  ')).rejects.toThrow('give the lot number');
  });

  it('lets a new lot come in, but only a received lot go out', async () => {
    await expect(check('in', 'cloth', 'L1')).resolves.toBeUndefined();
    await expect(check('out', 'cloth', 'L2', ['L1'])).rejects.toThrow('no lot "L2"');
    await expect(check('out', 'cloth', 'L1', ['L1'])).resolves.toBeUndefined();
  });

  it('leaves items without lots alone', async () => {
    await expect(check('out', 'button', null)).resolves.toBeUndefined();
  });
});
