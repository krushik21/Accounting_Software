import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TdsLedgerDto } from './dto/suppliers.dto.js';
import { selectedCompany } from '../common/company-context.js';

interface WrapperTdsSection {
  name: string;
  categoryName: string;
  rates: {
    rate: number;
    singleThreshold: number;
    cumulativeThreshold: number;
    fromDate: string | null;
    toDate: string | null;
  }[];
}

@Injectable()
export class TdsSectionsService {
  private readonly logger = new Logger(TdsSectionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: AccountingEngineClient,
  ) {}

  async importSections(ctx: RequestContext): Promise<{ total: number; imported: number }> {
    const company = await this.readyCompany();
    const { sections } = await this.engine.request<{ sections: WrapperTdsSection[] }>(
      'GET',
      '/tds-sections',
      { correlationId: ctx.correlationId ?? 'tds-import', tenantId: company.id },
    );

    const existing = new Set(
      (
        await this.prisma.masterListEntry.findMany({
          where: { companyId: company.id, listType: 'TDS_CATEGORY' },
          select: { name: true },
        })
      ).map((r) => r.name),
    );
    const missing = sections.filter((s) => !existing.has(s.name));
    if (missing.length) {
      await this.prisma.masterListEntry.createMany({
        data: missing.map((s) => ({
          companyId: company.id,
          listType: 'TDS_CATEGORY' as const,
          name: s.name,
          origin: 'ERPNEXT_DEFAULT' as const,
          isActive: true,
          erpName: s.name,
          syncStatus: 'SUCCESS' as const,
        })),
        skipDuplicates: true,
      });
    }
    this.logger.log(
      `TDS_SECTIONS_IMPORTED total=${sections.length} imported=${missing.length} correlationId=${ctx.correlationId ?? '-'}`,
    );
    return { total: sections.length, imported: missing.length };
  }

  async listSections(ctx: RequestContext) {
    const company = await this.readyCompany();
    const [entries, settings, live] = await Promise.all([
      this.prisma.masterListEntry.findMany({
        where: { companyId: company.id, listType: 'TDS_CATEGORY' },
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      }),
      this.prisma.companySettings.findUnique({ where: { companyId: company.id } }),
      this.engine
        .request<{ sections: WrapperTdsSection[] }>('GET', '/tds-sections', {
          correlationId: ctx.correlationId ?? 'tds-list',
          tenantId: company.id,
        })
        .catch(() => ({ sections: [] as WrapperTdsSection[] })),
    ]);
    const rateMap = new Map(live.sections.map((s) => [s.name, s.rates]));
    return {
      tdsPayableLedger: settings?.tdsPayableLedger ?? null,
      sections: entries.map((e) => ({
        ...e,
        rates: rateMap.get(e.erpName ?? e.name) ?? [],
      })),
    };
  }

  async setLedger(actorId: string, dto: TdsLedgerDto, ctx: RequestContext) {
    const company = await this.readyCompany();
    const row = await this.prisma.companySettings.upsert({
      where: { companyId: company.id },
      create: {
        companyId: company.id,
        tdsPayableLedger: dto.tdsPayableLedger,
        updatedById: actorId,
      },
      update: {
        tdsPayableLedger: dto.tdsPayableLedger,
        updatedById: actorId,
      },
    });
    this.logger.log(
      `TDS_LEDGER_SET ledger=${dto.tdsPayableLedger} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`,
    );
    return { tdsPayableLedger: row.tdsPayableLedger };
  }

  private async readyCompany() {
    const company = await selectedCompany(this.prisma);
    if (!company)
      throw new AppError(ErrorCode.NOT_FOUND, 'Company (none set up yet) not found', HttpStatus.NOT_FOUND);
    if (!company.accountingReadyAt)
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'The company is not ready in accounting yet: wait for its sync to succeed',
        HttpStatus.CONFLICT,
      );
    return company;
  }
}
