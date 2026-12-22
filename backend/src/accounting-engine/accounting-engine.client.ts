import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CryptoKey } from 'jose';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { loadPrivateKey, signServiceToken } from './service-token.js';

export interface CallContext {
  correlationId: string;
  tenantId?: string;
  actingUserId?: string;
  idempotencyKey?: string;
  /** Overrides ACCOUNTING_ENGINE_TIMEOUT_MS for a call known to be slow (e.g. first company setup). */
  timeoutMs?: number;
}

interface WrapperEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string; retryable?: boolean };
}

/**
 * The Main Backend's ONLY way to reach accounting (ADR-001). Speaks our standard Wrapper contract;
 * knows nothing about ERPNext URLs, DocTypes or credentials.
 */
@Injectable()
export class AccountingEngineClient {
  private readonly logger = new Logger(AccountingEngineClient.name);
  private key?: Promise<CryptoKey>;

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Wrapper readiness: its DB, ERPNext reachability and ERPNext credentials. */
  ready(ctx: CallContext): Promise<{ status: string; checks: Record<string, boolean> }> {
    return this.request('GET', '/health/ready', ctx);
  }

  async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    ctx: CallContext,
    body?: unknown,
  ): Promise<T> {
    const base = this.config.get('ACCOUNTING_ENGINE_URL', { infer: true }).replace(/\/+$/, '');
    const tenantId = ctx.tenantId ?? this.config.get('DEFAULT_TENANT_ID', { infer: true });
    const token = await signServiceToken(await this.privateKey(), {
      issuer: this.config.get('SERVICE_ID', { infer: true }),
      audience: this.config.get('ACCOUNTING_ENGINE_AUDIENCE', { infer: true }),
      tenantId,
      actingUserId: ctx.actingUserId,
    });
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'X-Tenant-Id': tenantId,
      'X-Correlation-Id': ctx.correlationId,
    };
    if (ctx.actingUserId) headers['X-Acting-User-Id'] = ctx.actingUserId;
    if (ctx.idempotencyKey) headers['Idempotency-Key'] = ctx.idempotencyKey;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(
          ctx.timeoutMs ?? this.config.get('ACCOUNTING_ENGINE_TIMEOUT_MS', { infer: true }),
        ),
      });
    } catch (err) {
      const timedOut = (err as Error).name === 'TimeoutError';
      this.logger.warn(
        `Wrapper ${method} ${path} failed: ${(err as Error).name} correlationId=${ctx.correlationId}`,
      );
      throw new AppError(
        timedOut ? ErrorCode.TIMEOUT : ErrorCode.ACCOUNTING_ENGINE_ERROR,
        timedOut
          ? 'Accounting service did not respond in time'
          : 'Accounting service is unreachable',
        timedOut ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY,
        true,
      );
    }

    const envelope = (await res.json().catch(() => ({}))) as WrapperEnvelope<T>;
    if (res.ok && envelope.success) return envelope.data as T;

    // Pass the Wrapper's standard error code through; never its internals.
    const code = (Object.values(ErrorCode) as string[]).includes(envelope.error?.code ?? '')
      ? (envelope.error!.code as ErrorCode)
      : ErrorCode.ACCOUNTING_ENGINE_ERROR;
    throw new AppError(
      code,
      envelope.error?.message ?? 'Accounting service error',
      res.status >= 500 ? HttpStatus.BAD_GATEWAY : res.status,
      envelope.error?.retryable ?? false,
    );
  }

  private privateKey(): Promise<CryptoKey> {
    if (!this.key) {
      const pem = this.config.get('SERVICE_PRIVATE_KEY', { infer: true });
      if (!pem) {
        throw new AppError(
          ErrorCode.ACCOUNTING_ENGINE_ERROR,
          'Service key is not configured',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      this.key = loadPrivateKey(pem);
    }
    return this.key;
  }
}
