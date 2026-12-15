import { Injectable, Logger } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { HsnCatalogQuery } from './dto/items.dto.js';
import { ItemsSync, conflict } from './items-common.js';

const PAGE = 500;
const MAX_PAGES = 400; // 200,000 codes: far above the official list

/**
 * The official HSN/SAC list shared by all companies (REQ-ITM-011, owner 2026-12-15). Copied from
 * accounting (India Compliance's GST HSN Code list) by an import that is safe to repeat. GST rates are
 * not taken from it: they stay in our HSN rate rows (REQ-ITM-006).
 */
@Injectable()
export class HsnCatalogService {
  private readonly logger = new Logger('HsnCatalog');
  constructor(
    private readonly sync: ItemsSync,
    private readonly engine: AccountingEngineClient,
  ) {}

  async import(ctx: RequestContext): Promise<{ total: number; added: number; updated: number }> {
    const company = await this.sync.readyCompany();
    const before = await this.sync.prisma.hsnCatalogEntry.count();
    let total = 0;
    let updated = 0;
    let start: number | null = 0;
    for (let page = 0; start !== null; page++) {
      if (page >= MAX_PAGES) throw conflict('The HSN/SAC list in accounting is unexpectedly large');
      const res: { codes: { code: string; description: string }[]; next: number | null } =
        await this.engine.request('GET', `/hsn-codes?start=${start}&limit=${PAGE}`, {
          correlationId: ctx.correlationId ?? 'hsn-catalog-import',
          tenantId: company.id,
        });
      const rows = res.codes.filter((c) => /^[0-9]{2,8}$/.test(c.code));
      if (rows.length) updated += await this.upsert(rows);
      total += rows.length;
      start = res.next;
    }
    const added = (await this.sync.prisma.hsnCatalogEntry.count()) - before;
    this.logger.log(
      `HSN_CATALOG_IMPORTED total=${total} added=${added} updated=${updated - added} correlationId=${ctx.correlationId ?? '-'}`,
    );
    return { total, added, updated: Math.max(0, updated - added) };
  }

  async search(q: HsnCatalogQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    const s = q.search?.trim();
    const where: Prisma.HsnCatalogEntryWhereInput = {
      ...(s
        ? /^[0-9]+$/.test(s)
          ? { code: { startsWith: s } }
          : { description: { contains: s, mode: 'insensitive' } }
        : {}),
      ...(q.kind ? { kind: q.kind } : {}),
    };
    const [codes, total] = await Promise.all([
      this.sync.prisma.hsnCatalogEntry.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { code: true, description: true, kind: true },
      }),
      this.sync.prisma.hsnCatalogEntry.count({ where }),
    ]);
    // Only 6- or 8-digit codes can be used on items (owner, Q-028); shorter ones are chapter headings.
    return {
      codes: codes.map((c) => ({
        ...c,
        usableOnItems: c.code.length === 6 || c.code.length === 8,
      })),
      total,
      page,
      pageSize,
    };
  }

  /** Inserts new codes and updates changed descriptions. Returns how many rows were written. */
  private async upsert(rows: { code: string; description: string }[]): Promise<number> {
    const codes = rows.map((r) => r.code);
    const descriptions = rows.map((r) => r.description || r.code);
    const kinds = rows.map((r) => (r.code.startsWith('99') ? 'SERVICE' : 'GOODS'));
    return this.sync.prisma.$executeRaw`
      INSERT INTO hsn_catalog (code, description, kind, imported_at)
      SELECT c, d, k::"ItemType", now()
        FROM unnest(${codes}::text[], ${descriptions}::text[], ${kinds}::text[]) AS t(c, d, k)
      ON CONFLICT (code) DO UPDATE
        SET description = EXCLUDED.description, imported_at = now()
        WHERE hsn_catalog.description IS DISTINCT FROM EXCLUDED.description`;
  }
}
