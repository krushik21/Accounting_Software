import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AppError, ErrorCode } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';

export interface DemoDataStatus {
  enabled: boolean;
  running: boolean;
  /** Plain-words progress lines, newest last. */
  log: string[];
  error: string | null;
  finishedAt: string | null;
}

type SeedModule = {
  seedDemo(
    api: { get(p: string): Promise<unknown>; post(p: string, b?: object): Promise<unknown> },
    log: (m: string) => void,
    opts?: { bulk?: number; force?: boolean },
  ): Promise<string[]>;
};

/**
 * Loads sample documents in every state (partly paid, partly delivered, notes, returns ...) by
 * calling this app's own API as the signed-in admin, so GST, stock and accounting sync behave as in
 * real use. Off unless ALLOW_DEMO_DATA=true.
 */
@Injectable()
export class DemoDataService {
  private state: Omit<DemoDataStatus, 'enabled'> = {
    running: false,
    log: [],
    error: null,
    finishedAt: null,
  };

  constructor(private readonly config: ConfigService<Env, true>) {}

  status(): DemoDataStatus {
    return { enabled: this.config.get('ALLOW_DEMO_DATA', { infer: true }), ...this.state };
  }

  start(authorization: string, companyId: string | undefined): DemoDataStatus {
    if (!this.config.get('ALLOW_DEMO_DATA', { infer: true })) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'Demo data is switched off on this server (set ALLOW_DEMO_DATA=true to allow it).',
        HttpStatus.FORBIDDEN,
      );
    }
    if (this.state.running) {
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'Demo data is already being loaded. Wait for it to finish.',
        HttpStatus.CONFLICT,
      );
    }
    this.state = { running: true, log: [], error: null, finishedAt: null };
    void this.run(authorization, companyId);
    return this.status();
  }

  private async run(authorization: string, companyId: string | undefined): Promise<void> {
    const port = this.config.get('PORT', { infer: true });
    const base = `http://127.0.0.1:${port}/api`;
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      authorization,
      ...(companyId ? { 'x-company-id': companyId } : {}),
    };
    const call = async (method: string, path: string, body?: object) => {
      const res = await fetch(base + path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: unknown;
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(json.error?.message ?? `${method} ${path} -> ${res.status}`);
      return json.data;
    };
    try {
      const file = resolve(process.cwd(), 'scripts/seed-demo-data.mjs');
      const mod = (await import(pathToFileURL(file).href)) as SeedModule;
      await mod.seedDemo(
        { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}) },
        (m) => this.state.log.push(m.trim()),
        { bulk: 30, force: false },
      );
    } catch (e) {
      this.state.error = e instanceof Error ? e.message : 'Could not load the demo data.';
    } finally {
      this.state.running = false;
      this.state.finishedAt = new Date().toISOString();
    }
  }
}
