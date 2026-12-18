import { describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/prisma/prisma.service.js';

const DB = process.env.TEST_DATABASE_URL;

describe.skipIf(!DB)('Database session time zone (e2e, real database)', () => {
  it('is pinned to UTC whatever the server default is, so stored times mean what the code thinks', async () => {
    const prisma = new PrismaService({ get: () => DB } as unknown as ConfigService<never, true>);
    try {
      const [row] = await prisma.$queryRaw<{ TimeZone: string }[]>`SHOW timezone`;
      expect(row.TimeZone).toBe('UTC');
      // A JS date written and read back must be the same instant (this is how retry times are stored).
      const [t] = await prisma.$queryRaw<{ same: boolean }[]>`
        SELECT (${new Date('2026-12-18T05:57:32.000Z')}::timestamptz = '2026-12-18T05:57:32Z'::timestamptz) AS same`;
      expect(t.same).toBe(true);
    } finally {
      await prisma.$disconnect();
    }
  });
});
