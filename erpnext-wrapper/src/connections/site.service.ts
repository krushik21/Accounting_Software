import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { ConnectionsService } from './connections.service.js';

export type SiteState = 'none' | 'creating' | 'ready' | 'failed' | 'connected';

export interface SiteStatus {
  /** False when no site helper is set up: the admin pastes a key instead. */
  available: boolean;
  state: SiteState;
  /** Present once the site is created and its key saved. */
  connection?: { baseUrl: string; siteName: string; keyHint: string };
}

interface HelperSite {
  state: Exclude<SiteState, 'connected'>;
  baseUrl?: string;
  apiKey?: string;
  apiSecret?: string;
}

/**
 * Creating a company's own ERPNext site (REQ-COM-017). The site helper on the ERPNext server does the
 * creating; the new key comes here and is stored like a pasted one. It never goes to the app or the
 * browser. The company id goes to the helper as the owner, so it only ever gives out its own site.
 */
@Injectable()
export class SiteService {
  private readonly logger = new Logger(SiteService.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly connections: ConnectionsService,
  ) {}

  private get available(): boolean {
    return Boolean(
      this.config.get('SITE_HELPER_URL', { infer: true }) &&
      this.config.get('SITE_HELPER_TOKEN', { infer: true }),
    );
  }

  async status(tenantId: string, siteName: string): Promise<SiteStatus> {
    if (!this.available) return { available: false, state: 'none' };
    try {
      const site = await this.helper(
        'GET',
        `/sites/${encodeURIComponent(siteName)}?owner=${encodeURIComponent(tenantId)}`,
      );
      return { available: true, state: site.state };
    } catch (e) {
      // A helper that is switched off only takes the button away; pasting a key still works.
      if (e instanceof WrapperError && e.code === ErrorCode.ENGINE_UNAVAILABLE)
        return { available: false, state: 'none' };
      throw e;
    }
  }

  /**
   * Starts creating the site, or, once it exists, takes its key and saves the company's connection.
   * Safe to repeat: the screen calls it to start and again when the site is ready.
   */
  async create(tenantId: string, siteName: string): Promise<SiteStatus> {
    if (!this.available)
      throw new WrapperError(
        ErrorCode.CONFLICT_STATE,
        'Creating sites from the app is not set up on this server. Paste the site key instead.',
        HttpStatus.CONFLICT,
      );
    const site = await this.helper('POST', '/sites', { siteName, owner: tenantId });
    if (site.state !== 'ready') return { available: true, state: site.state };

    const key = await this.helper('POST', `/sites/${encodeURIComponent(siteName)}/key`, {
      owner: tenantId,
    });
    const saved = await this.connections.save(tenantId, {
      baseUrl: key.baseUrl!,
      siteName,
      apiKey: key.apiKey!,
      apiSecret: key.apiSecret!,
    });
    return {
      available: true,
      state: 'connected',
      connection: { baseUrl: saved.baseUrl, siteName: saved.siteName, keyHint: saved.keyHint },
    };
  }

  private async helper(method: 'GET' | 'POST', path: string, body?: unknown): Promise<HelperSite> {
    const base = this.config.get('SITE_HELPER_URL', { infer: true }).replace(/\/+$/, '');
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.config.get('SITE_HELPER_TOKEN', { infer: true })}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        // Making a key runs ERPNext's own tools, which takes a while.
        signal: AbortSignal.timeout(150_000),
      });
    } catch (e) {
      this.logger.warn(`Site helper not reachable: ${(e as Error).name}`);
      throw unavailable();
    }
    const data = (await res.json().catch(() => ({}))) as HelperSite & { message?: string };
    if (res.ok) return data;
    // 400 and 409 carry the helper's own plain reason (bad or taken site name).
    if (res.status === 400 || res.status === 409)
      throw new WrapperError(
        res.status === 400 ? ErrorCode.VALIDATION_FAILED : ErrorCode.CONFLICT_STATE,
        data.message ?? 'The site cannot be created',
        res.status,
      );
    this.logger.warn(`Site helper answered ${res.status}`);
    throw unavailable();
  }
}

function unavailable(): WrapperError {
  return new WrapperError(
    ErrorCode.ENGINE_UNAVAILABLE,
    'The site helper on the ERPNext server is not answering. Try again, or paste the site key.',
    HttpStatus.SERVICE_UNAVAILABLE,
    true,
  );
}
