import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { selectedCompany } from '../common/company-context.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AccountRefDto, DisableAccountDto, NewAccountDto } from './accounts.dto.js';

export interface Account {
  name: string;
  label: string;
  parent: string;
  isGroup: boolean;
  rootType: string;
  accountType: string;
  disabled: boolean;
}

/** The chart of accounts lives only in accounting; this passes the selected company's requests on. */
@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: AccountingEngineClient,
  ) {}

  list(correlationId: string) {
    return this.call<{ accounts: Account[] }>('GET', '/accounts', correlationId);
  }

  async create(dto: NewAccountDto, actorId: string, correlationId: string) {
    const account = await this.call<Account>('POST', '/accounts', correlationId, actorId, dto);
    this.logger.log(`Account added name="${account.name}" group=${account.isGroup} by=${actorId}`);
    return account;
  }

  async makeGroup(dto: AccountRefDto, actorId: string, correlationId: string) {
    const account = await this.call<Account>('POST', '/accounts/make-group', correlationId, actorId, dto);
    this.logger.log(`Account made a group name="${account.name}" by=${actorId}`);
    return account;
  }

  async setDisabled(dto: DisableAccountDto, actorId: string, correlationId: string) {
    const account = await this.call<Account>('POST', '/accounts/disable', correlationId, actorId, dto);
    this.logger.log(`Account disabled=${account.disabled} name="${account.name}" by=${actorId}`);
    return account;
  }

  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    correlationId: string,
    actingUserId?: string,
    body?: unknown,
  ): Promise<T> {
    const company = await selectedCompany(this.prisma);
    if (!company?.accountingReadyAt)
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'This company is not set up in accounting yet.',
        HttpStatus.CONFLICT,
      );
    return this.engine.request<T>(
      method,
      path,
      { correlationId, tenantId: company.id, actingUserId },
      body,
    );
  }
}
