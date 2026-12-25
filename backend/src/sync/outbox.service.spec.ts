import { describe, expect, it, vi } from 'vitest';
import { OutboxService } from './outbox.service.js';

const input = {
  tenantId: 't',
  entityType: 'CUSTOMER',
  entityId: 'c1',
  operation: 'UPSERT',
  payload: {},
};

function tx() {
  return {
    syncJob: {
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'new' }),
      update: vi.fn(),
    },
  };
}

describe('outbox', () => {
  it('drops a failed send of the same record when a corrected one is queued', async () => {
    const db = tx();
    await new OutboxService().enqueue(db as never, { ...input, coalesce: true });
    expect(db.syncJob.deleteMany).toHaveBeenCalledWith({
      where: { entityType: 'CUSTOMER', entityId: 'c1', operation: 'UPSERT', status: 'FAILED' },
    });
    expect(db.syncJob.create).toHaveBeenCalled();
  });

  it('drops a failed send when the record is cancelled, without folding into a waiting one', async () => {
    const db = tx();
    await new OutboxService().enqueue(db as never, { ...input, replaceFailed: true });
    expect(db.syncJob.deleteMany).toHaveBeenCalledWith({
      where: { entityType: 'CUSTOMER', entityId: 'c1', operation: 'UPSERT', status: 'FAILED' },
    });
    expect(db.syncJob.findFirst).not.toHaveBeenCalled();
    expect(db.syncJob.create).toHaveBeenCalled();
  });

  it('keeps failed jobs of one-off actions', async () => {
    const db = tx();
    await new OutboxService().enqueue(db as never, input);
    expect(db.syncJob.deleteMany).not.toHaveBeenCalled();
  });
});
