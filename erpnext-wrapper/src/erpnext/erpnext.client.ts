import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';

/**
 * The ONLY place that knows ERPNext URLs and the ERPNext auth header (ADR-001).
 * Feature modules call this client; they never use fetch directly.
 */
@Injectable()
export class ErpNextClient {
  private readonly logger = new Logger(ErpNextClient.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Unauthenticated liveness check: GET /api/method/ping → { message: "pong" }. */
  async ping(): Promise<boolean> {
    const body = await this.request<{ message?: string }>('GET', '/api/method/ping', { auth: false });
    return body.message === 'pong';
  }

  /** Authenticated read: which ERPNext user the API key belongs to. Proves the credentials work. */
  async getLoggedUser(): Promise<string> {
    const body = await this.request<{ message: string }>('GET', '/api/method/frappe.auth.get_logged_user');
    return body.message;
  }

  async request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, opts: { auth?: boolean; body?: unknown } = {}): Promise<T> {
    const base = this.config.get('ERPNEXT_BASE_URL', { infer: true }).replace(/\/+$/, '');
    const headers: Record<string, string> = {
      Accept: 'application/json',
      // Frappe picks the site from the Host header when several sites share one server.
      'X-Frappe-Site-Name': this.config.get('ERPNEXT_SITE_NAME', { infer: true }),
    };
    if (opts.auth !== false) {
      const key = this.config.get('ERPNEXT_API_KEY', { infer: true });
      const secret = this.config.get('ERPNEXT_API_SECRET', { infer: true });
      if (!key || !secret) {
        throw new WrapperError(ErrorCode.ENGINE_UNAVAILABLE, 'ERPNext credentials are not configured', HttpStatus.SERVICE_UNAVAILABLE);
      }
      headers.Authorization = `token ${key}:${secret}`;
    }
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: AbortSignal.timeout(this.config.get('ERPNEXT_TIMEOUT_MS', { infer: true })),
      });
    } catch (err) {
      const timedOut = (err as Error).name === 'TimeoutError';
      this.logger.warn(`ERPNext ${method} ${path} failed: ${(err as Error).name}`);
      throw new WrapperError(
        timedOut ? ErrorCode.TIMEOUT : ErrorCode.ENGINE_UNAVAILABLE,
        timedOut ? 'ERPNext did not respond in time' : 'ERPNext is unreachable',
        timedOut ? HttpStatus.GATEWAY_TIMEOUT : HttpStatus.BAD_GATEWAY,
        true,
      );
    }
    this.logger.log(`ERPNext ${method} ${path} -> ${res.status} in ${Date.now() - started}ms`);

    if (!res.ok) throw mapErpNextError(res.status);
    return (await res.json()) as T;
  }
}

/** Maps ERPNext HTTP failures to our codes. ERPNext's own message body is never passed through. */
export function mapErpNextError(status: number): WrapperError {
  if (status === 401 || status === 403) {
    return new WrapperError(ErrorCode.ENGINE_UNAVAILABLE, 'ERPNext rejected the integration credentials', HttpStatus.BAD_GATEWAY);
  }
  if (status === 404) return new WrapperError(ErrorCode.NOT_FOUND, 'Not found in accounting engine', HttpStatus.NOT_FOUND);
  if (status === 409) return new WrapperError(ErrorCode.CONFLICT_STATE, 'Accounting engine reported a conflict', HttpStatus.CONFLICT);
  if (status === 417 || status === 400 || status === 422) {
    return new WrapperError(ErrorCode.ENGINE_VALIDATION_ERROR, 'Accounting engine rejected the request', HttpStatus.UNPROCESSABLE_ENTITY);
  }
  const retryable = status === 502 || status === 503 || status === 504;
  return new WrapperError(ErrorCode.ENGINE_UNAVAILABLE, 'Accounting engine error', HttpStatus.BAD_GATEWAY, retryable);
}
