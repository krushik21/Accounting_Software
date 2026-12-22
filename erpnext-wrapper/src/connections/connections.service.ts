import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ConnectionDto } from './connections.dto.js';
import { withConnection, type ErpConnection } from './connection.context.js';
import { ConnectionStore, type ConnectionView } from './connection.store.js';
import { assertSafeBaseUrl } from './safe-url.js';

export interface ConnectionCheck {
  id: 'address' | 'key' | 'permission' | 'apps' | 'site';
  label: string;
  ok: boolean;
  message: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  checks: ConnectionCheck[];
}

interface InstalledApps {
  installed_applications?: { app_name: string; app_version?: string }[];
}

/** Checks a pasted ERPNext site and key, then (when everything passes) saves it for the company. */
@Injectable()
export class ConnectionsService {
  constructor(
    private readonly erp: ErpNextClient,
    private readonly store: ConnectionStore,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private async normalise(dto: ConnectionDto): Promise<ErpConnection> {
    const baseUrl = await assertSafeBaseUrl(
      dto.baseUrl,
      this.config.get('ALLOW_PRIVATE_ERPNEXT_URLS', { infer: true }),
    );
    return {
      baseUrl,
      siteName: dto.siteName.trim(),
      apiKey: dto.apiKey.trim(),
      apiSecret: dto.apiSecret.trim(),
    };
  }

  /** Tries the connection; saves nothing. `tenantId` is the company it is for (absent while creating). */
  async test(dto: ConnectionDto, tenantId?: string): Promise<ConnectionTestResult> {
    const checks: ConnectionCheck[] = [];
    const add = (id: ConnectionCheck['id'], label: string, ok: boolean, message: string) => {
      checks.push({ id, label, ok, message });
      return ok;
    };

    let conn: ErpConnection;
    try {
      conn = await this.normalise(dto);
    } catch (e) {
      add('address', 'ERPNext address', false, (e as Error).message);
      return { ok: false, checks };
    }

    const run = <T>(fn: () => Promise<T>) => withConnection(conn, fn);

    // 1. Address reachable
    try {
      const alive = await run(() => this.erp.ping());
      if (
        !add(
          'address',
          'ERPNext address',
          alive,
          alive ? 'ERPNext answered' : 'ERPNext did not answer correctly',
        )
      )
        return { ok: false, checks };
    } catch {
      add(
        'address',
        'ERPNext address',
        false,
        'Could not reach ERPNext at this address and site name',
      );
      return { ok: false, checks };
    }

    // 2. Key accepted
    let user: string;
    try {
      user = await run(() => this.erp.getLoggedUser());
      add('key', 'API key and secret', true, `Accepted (user ${user})`);
    } catch (e) {
      const wrong = e instanceof WrapperError && e.code === ErrorCode.ENGINE_PERMISSION_DENIED;
      add(
        'key',
        'API key and secret',
        false,
        wrong
          ? 'ERPNext did not accept this key and secret. Generate a new pair for the user and paste both.'
          : 'Could not check the key: the site name may be wrong',
      );
      return { ok: false, checks };
    }

    // 3. The key's user can set up a company
    try {
      let allowed = user === 'Administrator';
      if (!allowed) {
        const doc = await run(() => this.erp.getDoc<{ roles?: { role: string }[] }>('User', user));
        allowed = (doc?.roles ?? []).some((r) => r.role === 'System Manager');
      }
      add(
        'permission',
        'Permission',
        allowed,
        allowed
          ? 'This user can set up companies and masters'
          : 'This user is not a System Manager. Use the Administrator user, or give the user that role.',
      );
    } catch {
      add('permission', 'Permission', false, 'Could not read this user in ERPNext');
    }

    // 4. Apps
    try {
      const apps = await run(() =>
        this.erp.getDoc<InstalledApps>('Installed Applications', 'Installed Applications'),
      );
      const list = apps?.installed_applications ?? [];
      const erpnext = list.find((a) => a.app_name === 'erpnext');
      const india = list.find((a) => a.app_name === 'india_compliance');
      const major = erpnext?.app_version ? Number(erpnext.app_version.split('.')[0]) : NaN;
      const problems: string[] = [];
      if (!erpnext) problems.push('ERPNext is not installed on this site');
      else if (!Number.isNaN(major) && major !== 16)
        problems.push(`ERPNext ${erpnext.app_version} found, version 16 is needed`);
      if (!india) problems.push('India Compliance is not installed on this site');
      add(
        'apps',
        'ERPNext and India Compliance',
        problems.length === 0,
        problems.join('. ') || 'Both are installed',
      );
    } catch {
      add('apps', 'ERPNext and India Compliance', false, 'Could not read the installed apps');
    }

    // 5. The site is free for this company
    try {
      const problem = await run(() => this.siteProblem(conn, tenantId));
      add('site', 'Site is free', problem === null, problem ?? 'No other company uses this site');
    } catch {
      add('site', 'Site is free', false, 'Could not check the companies on this site');
    }
    return { ok: checks.every((c) => c.ok), checks };
  }

  /** Why this site cannot be used for this company, or null. */
  private async siteProblem(conn: ErpConnection, tenantId?: string): Promise<string | null> {
    const other = await this.store.ownerOf(conn.baseUrl, conn.siteName);
    if (other && other !== tenantId)
      return 'Another company already uses this site. Each company needs its own.';

    // The shared default site belongs to the companies set up before own sites existed.
    const d = this.store.defaultConnection();
    if (d.baseUrl === conn.baseUrl && d.siteName === conn.siteName) {
      const own = await this.prisma.tenantConnection.findMany({ select: { tenantId: true } });
      const legacy = await this.prisma.tenant.count({
        where: {
          tenantId: { notIn: [...own.map((o) => o.tenantId), ...(tenantId ? [tenantId] : [])] },
        },
      });
      if (legacy > 0)
        return 'This is the shared site used by existing companies. Use a new site for this company.';
    }

    const companies = await this.erp.listDocs<{ name: string }>('Company', {
      fields: ['name'],
      limit: 100,
    });
    for (const c of companies) {
      const reg = await this.prisma.tenant.findUnique({ where: { erpCompany: c.name } });
      if (reg && reg.tenantId !== tenantId)
        return `The company "${c.name}" on this site belongs to another company in this app.`;
    }
    return null;
  }

  /** Tests, and only when everything passes, saves the company's connection. */
  async save(tenantId: string, dto: ConnectionDto): Promise<ConnectionView> {
    const result = await this.test(dto, tenantId);
    if (!result.ok) {
      const failed = result.checks.filter((c) => !c.ok);
      throw new WrapperError(
        ErrorCode.VALIDATION_FAILED,
        failed[0]?.message ?? 'The connection did not pass its checks',
        HttpStatus.BAD_REQUEST,
        false,
        failed.map((c) => ({ field: c.id, issue: c.message })),
      );
    }
    await this.store.save(tenantId, await this.normalise(dto));
    return (await this.store.describe(tenantId))!;
  }

  async describe(tenantId: string): Promise<ConnectionView | null> {
    return this.store.describe(tenantId);
  }

  /** Rolls back a connection saved for a company that was never created. Refused once the company is set up. */
  async discard(tenantId: string): Promise<void> {
    if (await this.prisma.tenant.findUnique({ where: { tenantId } }))
      throw new WrapperError(
        ErrorCode.CONFLICT_STATE,
        'This company is already set up in accounting; its connection cannot be removed',
        HttpStatus.CONFLICT,
      );
    await this.store.remove(tenantId);
  }

  /**
   * The app deleted this company: forget its registration and its saved key, so its ERPNext site can
   * be used by another company. Nothing in ERPNext is deleted. Safe to repeat.
   */
  async forget(tenantId: string): Promise<void> {
    await this.prisma.tenant.deleteMany({ where: { tenantId } });
    await this.store.remove(tenantId);
  }
}
