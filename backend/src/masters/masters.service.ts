import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import {
  Prisma,
  type Company,
  type CompanyBankAccount,
  type PaymentTermsTemplate,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import { BankAccountUsage } from './bank-account-usage.js';
import type {
  CreateBankAccountDto,
  CreatePaymentTermsDto,
  UpdateBankAccountDto,
  UpdatePaymentTermsDto,
} from './dto/masters.dto.js';
import {
  BANK_ACCOUNT_ENTITY,
  MASTER_UPSERT,
  PAYMENT_TERMS_ENTITY,
} from './masters-sync.handler.js';
import { selectedCompany } from '../common/company-context.js';

type Tx = Prisma.TransactionClient;

/**
 * Default masters (REQ-MST-002, 004). Same standard as company setup: saved here first together with
 * a sync job (outbox, ADR-007); the worker sends the full record to accounting in the background.
 */
@Injectable()
export class MastersService {
  private readonly logger = new Logger('Masters');

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
    private readonly usage: BankAccountUsage,
  ) {}

  // ---------------- bank accounts (REQ-MST-002) ----------------

  listBankAccounts(): Promise<CompanyBankAccount[]> {
    return this.prisma.companyBankAccount.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async getBankAccount(id: string): Promise<CompanyBankAccount> {
    return this.requireBank(this.prisma, id);
  }

  async createBankAccount(actorId: string, dto: CreateBankAccountDto, ctx: RequestContext) {
    const company = await this.readyCompany();
    const row = await this.write(async (tx) => {
      // The first account is the default automatically: accounting needs one.
      const first = (await tx.companyBankAccount.count({ where: { companyId: company.id } })) === 0;
      const isDefault = first || !!dto.isDefault;
      if (isDefault) await this.clearDefaultBank(tx, company.id, actorId, ctx);
      const created = await tx.companyBankAccount.create({
        data: {
          companyId: company.id,
          bankName: dto.bankName,
          accountName: dto.accountName,
          accountNumber: dto.accountNumber,
          ifsc: dto.ifsc,
          branch: dto.branch || null,
          isDefault,
          createdById: actorId,
        },
      });
      return this.enqueueBank(tx, created, actorId, ctx);
    }, 'A bank account with this account number or account name already exists');
    this.worker.nudge();
    return row;
  }

  async updateBankAccount(
    actorId: string,
    id: string,
    dto: UpdateBankAccountDto,
    ctx: RequestContext,
  ) {
    const row = await this.write(async (tx) => {
      const current = await this.requireBank(tx, id);
      if (dto.isDefault === false && current.isDefault)
        throw conflict(
          'This is the default bank account: make another account the default instead',
        );
      if (dto.isActive === false && (dto.isDefault || current.isDefault))
        throw conflict(
          'The default bank account cannot be disabled: make another account the default first',
        );
      if (dto.isDefault && (dto.isActive === false || (!current.isActive && dto.isActive !== true)))
        throw conflict('A disabled bank account cannot be the default');
      if (dto.isActive === false) await this.assertBankNotInSettings(tx, id);
      const locked = (['bankName', 'accountName', 'accountNumber'] as const).filter(
        (f) => dto[f] !== undefined && dto[f] !== current[f],
      );
      if (locked.length && (await this.usage.isInUse(tx, id)))
        throw conflict(
          `This bank account is already used by payments or entries: ${locked.join(', ')} cannot change. Disable it and add a new one.`,
        );
      if (dto.isDefault && !current.isDefault)
        await this.clearDefaultBank(tx, current.companyId, actorId, ctx);
      const updated = await tx.companyBankAccount.update({
        where: { id },
        data: {
          ...(dto.bankName !== undefined ? { bankName: dto.bankName } : {}),
          ...(dto.accountName !== undefined ? { accountName: dto.accountName } : {}),
          ...(dto.accountNumber !== undefined ? { accountNumber: dto.accountNumber } : {}),
          ...(dto.ifsc !== undefined ? { ifsc: dto.ifsc } : {}),
          ...(dto.branch !== undefined ? { branch: dto.branch || null } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      const changed = (
        [
          'bankName',
          'accountName',
          'accountNumber',
          'ifsc',
          'branch',
          'isDefault',
          'isActive',
        ] as const
      ).filter((f) => dto[f] !== undefined && dto[f] !== current[f]);
      this.logger.log(
        `BANK_ACCOUNT_UPDATED id=${id} actor=${actorId} fields=${changed.join(',') || '-'} correlationId=${ctx.correlationId ?? '-'}`,
      );
      return this.enqueueBank(tx, updated, actorId, ctx);
    }, 'A bank account with this account number or account name already exists');
    this.worker.nudge();
    return row;
  }

  async retryBankAccount(id: string) {
    await this.requireBank(this.prisma, id);
    await this.retry(BANK_ACCOUNT_ENTITY, id);
    return this.getBankAccount(id);
  }

  // ---------------- payment terms (REQ-MST-004) ----------------

  listPaymentTerms(): Promise<PaymentTermsTemplate[]> {
    return this.prisma.paymentTermsTemplate.findMany({
      orderBy: [{ isDefault: 'desc' }, { creditDays: 'asc' }, { name: 'asc' }],
    });
  }

  getPaymentTerms(id: string): Promise<PaymentTermsTemplate> {
    return this.requireTerms(this.prisma, id);
  }

  async createPaymentTerms(actorId: string, dto: CreatePaymentTermsDto, ctx: RequestContext) {
    const company = await this.readyCompany();
    const row = await this.write(async (tx) => {
      if (dto.isDefault) await this.clearDefaultTerms(tx, company.id);
      const created = await tx.paymentTermsTemplate.create({
        data: {
          companyId: company.id,
          name: dto.name,
          creditDays: dto.creditDays,
          ...discountOf(dto.discountPercent, dto.discountDays),
          isDefault: !!dto.isDefault,
          createdById: actorId,
        },
      });
      return this.enqueueTerms(tx, created, actorId, ctx);
    }, 'Payment terms with this name already exist');
    this.worker.nudge();
    return row;
  }

  async updatePaymentTerms(
    actorId: string,
    id: string,
    dto: UpdatePaymentTermsDto,
    ctx: RequestContext,
  ) {
    const row = await this.write(async (tx) => {
      const current = await this.requireTerms(tx, id);
      if (dto.isActive === false && (dto.isDefault || current.isDefault))
        throw conflict('The default payment terms cannot be disabled: remove the default first');
      if (dto.isDefault && (dto.isActive === false || (!current.isActive && dto.isActive !== true)))
        throw conflict('Disabled payment terms cannot be the default');
      if (dto.isDefault && !current.isDefault) await this.clearDefaultTerms(tx, current.companyId);
      const updated = await tx.paymentTermsTemplate.update({
        where: { id },
        data: {
          ...(dto.creditDays !== undefined ? { creditDays: dto.creditDays } : {}),
          ...(dto.discountPercent !== undefined || dto.discountDays !== undefined
            ? discountOf(
                dto.discountPercent !== undefined ? dto.discountPercent : current.discountPercent && Number(current.discountPercent),
                dto.discountDays !== undefined ? dto.discountDays : current.discountDays,
              )
            : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      return this.enqueueTerms(tx, updated, actorId, ctx);
    });
    this.worker.nudge();
    return row;
  }

  async retryPaymentTerms(id: string) {
    await this.requireTerms(this.prisma, id);
    await this.retry(PAYMENT_TERMS_ENTITY, id);
    return this.getPaymentTerms(id);
  }

  // ---------------- helpers ----------------

  /** Masters are sent to the company in accounting, so the company must be set up there first. */
  private async readyCompany(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
    if (!company)
      throw new AppError(
        ErrorCode.NOT_FOUND,
        'No company has been set up yet',
        HttpStatus.NOT_FOUND,
      );
    if (!company.accountingReadyAt)
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    return company;
  }

  private async write<T>(
    fn: (tx: Tx) => Promise<T>,
    duplicateMessage = 'Already exists',
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(fn);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new AppError(ErrorCode.DUPLICATE, duplicateMessage, HttpStatus.CONFLICT);
      throw e;
    }
  }

  private async clearDefaultBank(tx: Tx, companyId: string, actorId: string, ctx: RequestContext) {
    const old = await tx.companyBankAccount.findFirst({ where: { companyId, isDefault: true } });
    if (!old) return;
    const updated = await tx.companyBankAccount.update({
      where: { id: old.id },
      data: { isDefault: false },
    });
    await this.enqueueBank(tx, updated, actorId, ctx);
  }

  private async clearDefaultTerms(tx: Tx, companyId: string) {
    await tx.paymentTermsTemplate.updateMany({
      where: { companyId, isDefault: true },
      data: { isDefault: false },
    });
  }

  private async assertBankNotInSettings(tx: Tx, id: string) {
    const used = await tx.companySettings.count({
      where: {
        OR: [
          { bankTransferAccountId: id },
          { chequeAccountId: id },
          { upiAccountId: id },
          { printBankAccountId: id },
        ],
      },
    });
    if (used)
      throw conflict(
        'This bank account is used by a payment mode or on invoices: change that first',
      );
  }

  private async enqueueBank(tx: Tx, b: CompanyBankAccount, actorId: string, ctx: RequestContext) {
    await this.outbox.enqueue(tx, {
      tenantId: b.companyId,
      entityType: BANK_ACCOUNT_ENTITY,
      entityId: b.id,
      operation: MASTER_UPSERT,
      payload: {
        bankName: b.bankName,
        accountName: b.accountName,
        accountNumber: b.accountNumber,
        ifsc: b.ifsc,
        branch: b.branch,
        isDefault: b.isDefault,
        isActive: b.isActive,
        // Names from the last successful sync, so accounting renames instead of creating new records.
        erpLedger: b.erpLedger,
        erpBankAccount: b.erpBankAccount,
      },
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    const s = await this.headStatus(tx, BANK_ACCOUNT_ENTITY, b.id);
    return tx.companyBankAccount.update({ where: { id: b.id }, data: s });
  }

  private async enqueueTerms(
    tx: Tx,
    t: PaymentTermsTemplate,
    actorId: string,
    ctx: RequestContext,
  ) {
    await this.outbox.enqueue(tx, {
      tenantId: t.companyId,
      entityType: PAYMENT_TERMS_ENTITY,
      entityId: t.id,
      operation: MASTER_UPSERT,
      payload: {
        name: t.name,
        creditDays: t.creditDays,
        isDefault: t.isDefault,
        isActive: t.isActive,
      },
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    const s = await this.headStatus(tx, PAYMENT_TERMS_ENTITY, t.id);
    return tx.paymentTermsTemplate.update({ where: { id: t.id }, data: s });
  }

  /** Record status = its oldest unfinished job (same rule as the worker). */
  private async headStatus(tx: Tx, entityType: string, entityId: string) {
    const head = await tx.syncJob.findFirst({
      where: { entityType, entityId, status: { not: 'SUCCESS' } },
      orderBy: { createdAt: 'asc' },
    });
    return { syncStatus: head?.status ?? 'PENDING', syncError: head?.lastError ?? null } as const;
  }

  private async retry(entityType: string, entityId: string) {
    const jobs = await this.prisma.syncJob.findMany({
      where: { entityType, entityId, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
      orderBy: { createdAt: 'asc' },
    });
    if (!jobs.length) throw conflict('Nothing to retry: no failed sync for this record');
    for (const j of jobs) await this.worker.retry(j.id);
  }

  private async requireBank(db: Tx | PrismaService, id: string) {
    const b = await db.companyBankAccount.findUnique({ where: { id } });
    if (!b) throw new AppError(ErrorCode.NOT_FOUND, 'Bank account not found', HttpStatus.NOT_FOUND);
    return b;
  }

  private async requireTerms(db: Tx | PrismaService, id: string) {
    const t = await db.paymentTermsTemplate.findUnique({ where: { id } });
    if (!t)
      throw new AppError(ErrorCode.NOT_FOUND, 'Payment terms not found', HttpStatus.NOT_FOUND);
    return t;
  }
}

function conflict(message: string): AppError {
  return new AppError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);
}

/** A cash discount needs both the percent and the days, or neither. */
function discountOf(percent?: number | null, days?: number | null) {
  if ((percent == null) !== (days == null))
    throw new AppError(
      ErrorCode.VALIDATION_FAILED,
      'Give both the cash discount percent and the number of days, or neither',
      HttpStatus.BAD_REQUEST,
    );
  return { discountPercent: percent ?? null, discountDays: days ?? null };
}
