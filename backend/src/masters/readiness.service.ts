import { HttpStatus, Injectable } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { selectedCompany } from '../common/company-context.js';

export interface ReadinessItem {
  key: string;
  label: string;
  ok: boolean;
  detail?: string;
}

/**
 * REQ-MST-001: one read-only list of what must exist before the first invoice. Our own records
 * (saved and synced?) plus what accounting reports for the company (via the Wrapper).
 */
@Injectable()
export class ReadinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: AccountingEngineClient,
  ) {}

  async check(ctx: RequestContext): Promise<{ ready: boolean; items: ReadinessItem[] }> {
    const company = await selectedCompany(this.prisma);
    if (!company)
      throw new AppError(
        ErrorCode.NOT_FOUND,
        'No company has been set up yet',
        HttpStatus.NOT_FOUND,
      );
    const items: ReadinessItem[] = [
      {
        key: 'company',
        label: 'Company set up in accounting',
        ok: !!company.accountingReadyAt,
        detail: company.accountingReadyAt ? undefined : `Company sync is ${company.syncStatus}`,
      },
    ];
    const [banks, terms, lists, settings] = await Promise.all([
      this.prisma.companyBankAccount.count({ where: { syncStatus: { not: 'SUCCESS' } } }),
      this.prisma.paymentTermsTemplate.count({ where: { syncStatus: { not: 'SUCCESS' } } }),
      this.prisma.masterListEntry.count({ where: { syncStatus: { not: 'SUCCESS' } } }),
      this.prisma.companySettings.count({ where: { syncStatus: { not: 'SUCCESS' } } }),
    ]);
    const waiting = [
      banks && `${banks} bank account(s)`,
      terms && `${terms} payment terms`,
      lists && `${lists} list entr${lists === 1 ? 'y' : 'ies'}`,
      settings && 'the settings',
    ].filter(Boolean);
    items.push({
      key: 'sync',
      label: 'All default masters sent to accounting',
      ok: waiting.length === 0,
      detail: waiting.length ? `Not synced yet: ${waiting.join(', ')}` : undefined,
    });
    if (company.accountingReadyAt) {
      const engine = await this.engine.request<{ items: ReadinessItem[] }>(
        'GET',
        '/masters/readiness',
        {
          correlationId: ctx.correlationId ?? 'readiness',
          tenantId: company.id,
        },
      );
      items.push(...engine.items);
    }
    return { ready: items.every((i) => i.ok), items };
  }
}
