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

    const imported = await this.addMissing(company.id, sections);
    this.logger.log(
      `TDS_SECTIONS_IMPORTED total=${sections.length} imported=${imported} correlationId=${ctx.correlationId ?? '-'}`,
    );
    return { total: sections.length, imported };
  }

  /**
   * Also loads what the company is missing (sections, the TDS Payable ledger), so that nobody has to
   * press an import button before the first bill with TDS. A ledger already chosen is kept.
   */
  async listSections(ctx: RequestContext) {
    const company = await this.readyCompany();
    const live = await this.engine
      .request<{ sections: WrapperTdsSection[]; payableAccount?: string | null }>(
        'GET',
        '/tds-sections',
        { correlationId: ctx.correlationId ?? 'tds-list', tenantId: company.id },
      )
      .catch(() => ({ sections: [] as WrapperTdsSection[], payableAccount: null }));
    await this.addMissing(company.id, live.sections);
    let settings = await this.prisma.companySettings.findUnique({
      where: { companyId: company.id },
    });
    if (!settings?.tdsPayableLedger && live.payableAccount) {
      settings = await this.prisma.companySettings.upsert({
        where: { companyId: company.id },
        create: { companyId: company.id, tdsPayableLedger: live.payableAccount },
        update: { tdsPayableLedger: live.payableAccount },
      });
    }
    const entries = await this.prisma.masterListEntry.findMany({
      where: { companyId: company.id, listType: 'TDS_CATEGORY' },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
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

  private async addMissing(companyId: string, sections: WrapperTdsSection[]): Promise<number> {
    if (!sections.length) return 0;
    const { count } = await this.prisma.masterListEntry.createMany({
      data: sections.map((s) => ({
        companyId,
        listType: 'TDS_CATEGORY' as const,
        name: s.name,
        origin: 'ERPNEXT_DEFAULT' as const,
        isActive: true,
        erpName: s.name,
        syncStatus: 'SUCCESS' as const,
      })),
      skipDuplicates: true,
    });
    return count;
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
