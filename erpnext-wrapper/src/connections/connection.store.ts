import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ErpConnection } from './connection.context.js';
import { keyFromEnv, keyHint, openSecret, sealSecret } from './secret-box.js';

const CACHE_MS = 60_000;

export interface ConnectionView {
  baseUrl: string;
  siteName: string;
  keyHint: string;
  lastCheckedAt: Date;
  /** true when the company still uses the shared default site (companies made before own sites). */
  sharedDefault: boolean;
}

/** Keeps each company's ERPNext address, site and (encrypted) key. Secrets never leave this class decrypted except to the ERPNext client. */
@Injectable()
export class ConnectionStore {
  private readonly cache = new Map<string, { conn: ErpConnection; expires: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private box(): Buffer {
    const raw = this.config.get('TENANT_SECRET_KEY', { infer: true });
    if (!raw)
      throw new WrapperError(
        ErrorCode.INTERNAL_ERROR,
        'The server has no key for storing ERPNext keys (TENANT_SECRET_KEY)',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    return keyFromEnv(raw);
  }

  defaultConnection(): ErpConnection {
    return {
      baseUrl: this.config.get('ERPNEXT_BASE_URL', { infer: true }).replace(/\/+$/, ''),
      siteName: this.config.get('ERPNEXT_SITE_NAME', { infer: true }),
      apiKey: this.config.get('ERPNEXT_API_KEY', { infer: true }),
      apiSecret: this.config.get('ERPNEXT_API_SECRET', { infer: true }),
    };
  }

  /** The company's own connection, or null when it has none. */
  async forTenant(tenantId: string): Promise<ErpConnection | null> {
    const hit = this.cache.get(tenantId);
    if (hit && hit.expires > Date.now()) return hit.conn;
    const row = await this.prisma.tenantConnection.findUnique({ where: { tenantId } });
    if (!row) return null;
    const key = this.box();
    const conn = {
      baseUrl: row.baseUrl,
      siteName: row.siteName,
      apiKey: openSecret(row.apiKeyEnc, key),
      apiSecret: openSecret(row.apiSecretEnc, key),
    };
    this.cache.set(tenantId, { conn, expires: Date.now() + CACHE_MS });
    return conn;
  }

  /** Companies set up before own sites existed are registered but have no connection: they use the default site. */
  async usesSharedDefault(tenantId: string): Promise<boolean> {
    if (await this.prisma.tenantConnection.findUnique({ where: { tenantId } })) return false;
    return (await this.prisma.tenant.findUnique({ where: { tenantId } })) !== null;
  }

  async describe(tenantId: string): Promise<ConnectionView | null> {
    const row = await this.prisma.tenantConnection.findUnique({ where: { tenantId } });
    if (row)
      return {
        baseUrl: row.baseUrl,
        siteName: row.siteName,
        keyHint: row.keyHint,
        lastCheckedAt: row.lastCheckedAt,
        sharedDefault: false,
      };
    if (await this.usesSharedDefault(tenantId)) {
      const d = this.defaultConnection();
      return {
        baseUrl: d.baseUrl,
        siteName: d.siteName,
        keyHint: keyHint(d.apiKey),
        lastCheckedAt: new Date(0),
        sharedDefault: true,
      };
    }
    return null;
  }

  async save(tenantId: string, conn: ErpConnection): Promise<void> {
    const key = this.box();
    const data = {
      baseUrl: conn.baseUrl,
      siteName: conn.siteName,
      apiKeyEnc: sealSecret(conn.apiKey, key),
      apiSecretEnc: sealSecret(conn.apiSecret, key),
      keyHint: keyHint(conn.apiKey),
      lastCheckedAt: new Date(),
    };
    await this.prisma.tenantConnection.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    this.cache.delete(tenantId);
  }

  async remove(tenantId: string): Promise<void> {
    await this.prisma.tenantConnection.deleteMany({ where: { tenantId } });
    this.cache.delete(tenantId);
  }

  /** Which other company already uses this address + site. */
  async ownerOf(baseUrl: string, siteName: string): Promise<string | null> {
    const row = await this.prisma.tenantConnection.findUnique({
      where: { baseUrl_siteName: { baseUrl, siteName } },
    });
    return row?.tenantId ?? null;
  }
}
