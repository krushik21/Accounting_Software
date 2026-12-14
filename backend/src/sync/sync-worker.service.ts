import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';
import type { Prisma, SyncJob, SyncStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SyncRegistry } from './sync.registry.js';

/** Errors that will not fix themselves: retrying the same request would fail the same way. */
const PERMANENT = new Set<string>([
  ErrorCode.VALIDATION_FAILED,
  ErrorCode.ENGINE_VALIDATION_ERROR,
  ErrorCode.DUPLICATE,
  ErrorCode.CONFLICT_STATE,
  ErrorCode.NOT_FOUND,
  ErrorCode.TENANT_NOT_FOUND,
  ErrorCode.TENANT_INACTIVE,
  ErrorCode.IDEMPOTENCY_KEY_REUSED,
  ErrorCode.ENGINE_PERMISSION_DENIED,
]);

export function isRetryable(e: unknown): boolean {
  if (e instanceof AppError) return !PERMANENT.has(e.code);
  return true;
}

/** Exponential backoff with ±20% jitter: base, 2×base, 4×base … capped at max. */
export function backoffMs(
  attempt: number,
  baseMs: number,
  maxMs: number,
  rand = Math.random,
): number {
  const raw = Math.min(baseMs * 2 ** Math.max(0, attempt - 1), maxMs);
  return Math.round(raw * (0.8 + 0.4 * rand()));
}

/**
 * Background sync worker (ADR-007, REQ-ARC-014). Claims one due job at a time with
 * FOR UPDATE SKIP LOCKED (safe with several backend instances), keeps jobs of one record in order,
 * retries temporary failures with backoff, and marks permanent ones FAILED for an admin to retry.
 */
@Injectable()
export class SyncWorkerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('SyncWorker');
  private readonly workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: AccountingEngineClient,
    private readonly registry: SyncRegistry,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get('SYNC_WORKER_ENABLED', { infer: true })) return;
    const every = this.config.get('SYNC_POLL_INTERVAL_MS', { infer: true });
    this.timer = setInterval(() => void this.tick(), every);
    this.timer.unref();
    this.logger.log(`started (every ${every}ms) id=${this.workerId}`);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Ask for a quick pass (after a new job), without waiting for the next tick. */
  nudge(): void {
    if (this.timer) setImmediate(() => void this.tick());
  }

  /** Processes due jobs until none is left. Returns how many were processed. */
  async drain(limit = 100): Promise<number> {
    await this.releaseStaleLocks();
    let n = 0;
    while (n < limit && (await this.processNext())) n++;
    return n;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.drain(20);
    } catch (e) {
      this.logger.error(`tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** Claims and sends one due job. Returns false when nothing was due. */
  async processNext(): Promise<boolean> {
    const job = await this.claim();
    if (!job) return false;
    const handler = this.registry.get(job.entityType);
    const ctx = `job=${job.id} op=${job.operation} attempt=${job.attempts} correlationId=${job.correlationId ?? '-'}`;
    try {
      if (!handler)
        throw new AppError(ErrorCode.INTERNAL_ERROR, `No sync handler for ${job.entityType}`, 500);
      const result = await handler.send(job, this.engine);
      await this.finish(job, 'SUCCESS', null, result);
      this.logger.log(`SUCCESS ${ctx}`);
    } catch (e) {
      const reason =
        e instanceof AppError
          ? `${e.code}: ${e.message}`
          : `Unexpected error: ${(e as Error).message}`;
      const retry = !!handler && isRetryable(e) && job.attempts < job.maxAttempts;
      await this.finish(job, retry ? 'RETRY_REQUIRED' : 'FAILED', reason);
      this.logger.warn(`${retry ? 'RETRY_REQUIRED' : 'FAILED'} ${ctx} reason="${reason}"`);
    }
    return true;
  }

  /** Admin retry of a FAILED (or waiting RETRY_REQUIRED) job: run again now with a fresh set of attempts. */
  async retry(jobId: string): Promise<SyncJob | null> {
    const job = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.syncJob.updateMany({
        where: { id: jobId, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
        data: {
          status: 'PENDING',
          attempts: 0,
          nextAttemptAt: new Date(),
          lockedAt: null,
          lockedBy: null,
        },
      });
      if (updated.count !== 1) return null;
      const j = await tx.syncJob.findUniqueOrThrow({ where: { id: jobId } });
      await this.mirror(tx, j);
      return j;
    });
    if (job) this.nudge();
    return job;
  }

  private async claim(): Promise<SyncJob | null> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE sync_jobs
         SET status = 'PROCESSING', locked_at = now(), locked_by = ${this.workerId},
             attempts = attempts + 1, updated_at = now()
       WHERE id = (
         SELECT j.id FROM sync_jobs j
          WHERE j.status IN ('PENDING', 'RETRY_REQUIRED')
            AND j.next_attempt_at <= now()
            AND NOT EXISTS (
              SELECT 1 FROM sync_jobs o
               WHERE o.entity_type = j.entity_type AND o.entity_id = j.entity_id
                 AND o.created_at < j.created_at AND o.status <> 'SUCCESS')
          ORDER BY j.next_attempt_at, j.created_at
          FOR UPDATE SKIP LOCKED
          LIMIT 1)
      RETURNING id`;
    if (!rows[0]) return null;
    const job = await this.prisma.syncJob.findUniqueOrThrow({ where: { id: rows[0].id } });
    await this.prisma.$transaction((tx) => this.mirror(tx, job));
    return job;
  }

  private async finish(
    job: SyncJob,
    status: SyncStatus,
    error: string | null,
    result?: unknown,
  ): Promise<void> {
    const base = this.config.get('SYNC_RETRY_BASE_MS', { infer: true });
    const max = this.config.get('SYNC_RETRY_MAX_MS', { infer: true });
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.syncJob.update({
        where: { id: job.id },
        data: {
          status,
          lastError: error,
          lockedAt: null,
          lockedBy: null,
          completedAt: status === 'SUCCESS' ? new Date() : null,
          nextAttemptAt:
            status === 'RETRY_REQUIRED'
              ? new Date(Date.now() + backoffMs(job.attempts, base, max))
              : job.nextAttemptAt,
        },
      });
      await this.mirror(tx, done, status === 'SUCCESS' ? done : undefined, result);
    });
  }

  /**
   * The record's sync status = status of its oldest unfinished job (the one holding the queue),
   * or SUCCESS when every job is done.
   */
  private async mirror(
    tx: Prisma.TransactionClient,
    job: SyncJob,
    succeededJob?: SyncJob,
    result?: unknown,
  ): Promise<void> {
    const handler = this.registry.get(job.entityType);
    if (!handler) return;
    const head = await tx.syncJob.findFirst({
      where: { entityType: job.entityType, entityId: job.entityId, status: { not: 'SUCCESS' } },
      orderBy: { createdAt: 'asc' },
    });
    await handler.applyStatus(tx, {
      entityId: job.entityId,
      status: head?.status ?? 'SUCCESS',
      error: head?.lastError ?? null,
      succeededJob,
      result,
    });
  }

  /** A worker that died mid-job leaves PROCESSING behind; hand those back after SYNC_STALE_LOCK_MS. */
  private async releaseStaleLocks(): Promise<void> {
    const cutoff = new Date(Date.now() - this.config.get('SYNC_STALE_LOCK_MS', { infer: true }));
    const stale = await this.prisma.syncJob.updateMany({
      where: { status: 'PROCESSING', lockedAt: { lt: cutoff } },
      data: {
        status: 'RETRY_REQUIRED',
        lockedAt: null,
        lockedBy: null,
        lastError: 'Worker stopped while processing; retried',
        nextAttemptAt: new Date(),
      },
    });
    if (stale.count) this.logger.warn(`released ${stale.count} stale job(s)`);
  }
}
