import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import { COMPANY_CONTACT_UPDATE, COMPANY_ENTITY, COMPANY_SETUP } from './company-sync.handler.js';
import type { CompanyContactDto, CreateCompanyDto } from './dto/company.dto.js';
import { panFromGstin, validateGstin } from './gstin.js';
import { selectedCompany } from '../common/company-context.js';

export interface CompanyView {
  id: string;
  name: string;
  abbreviation: string;
  legalName: string;
  gstin: string;
  pan: string;
  stateCode: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  pincode: string;
  phone: string | null;
  email: string | null;
  booksStartDate: string;
  currency: string;
  syncStatus: string;
  syncError: string | null;
  accountingReady: boolean;
  accountingReadyAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Company setup (REQ-COM-001..007). Changes are saved at once together with a sync job (outbox,
 * ADR-007 / REQ-ARC-014); the sync worker sends them to accounting in the background.
 * The company id is the tenant id for every accounting call.
 */
@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
    private readonly audit: AuditService,
  ) {}

  async create(actorId: string, dto: CreateCompanyDto, ctx: RequestContext): Promise<CompanyView> {
    const problems = validateGstin(dto.gstin, dto.stateCode);
    if (problems.length) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'GSTIN is not valid',
        HttpStatus.BAD_REQUEST,
        false,
        problems.map((issue) => ({ field: 'gstin', issue })),
      );
    }
    let company: Company;
    try {
      company = await this.prisma.$transaction(async (tx) => {
        // Several companies are allowed (owner 2026-12-21). Accounting needs each short code to be different.
        const sameCode = await tx.company.findFirst({
          where: { abbreviation: { equals: dto.abbreviation, mode: 'insensitive' } },
        });
        if (sameCode) {
          throw new AppError(
            ErrorCode.DUPLICATE,
            `The short code "${dto.abbreviation}" is already used by "${sameCode.name}". Choose a different one.`,
            HttpStatus.CONFLICT,
          );
        }
        const c = await tx.company.create({
          data: {
            name: dto.name.trim(),
            abbreviation: dto.abbreviation,
            legalName: dto.legalName.trim(),
            gstin: dto.gstin,
            pan: panFromGstin(dto.gstin),
            stateCode: dto.stateCode,
            ...contactData(dto),
            booksStartDate: new Date(`${dto.booksStartDate}T00:00:00Z`),
            createdById: actorId,
          },
        });
        await this.outbox.enqueue(tx, {
          tenantId: c.id,
          entityType: COMPANY_ENTITY,
          entityId: c.id,
          operation: COMPANY_SETUP,
          idempotencyKey: `company-setup:${c.id}`,
          payload: setupPayload(c),
          correlationId: ctx.correlationId,
          createdById: actorId,
        });
        return c;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new AppError(
          ErrorCode.DUPLICATE,
          'A company with this name or GSTIN already exists',
          HttpStatus.CONFLICT,
        );
      throw e;
    }
    this.audit.record({
      action: AuditAction.COMPANY_CREATED,
      actorUserId: actorId,
      correlationId: ctx.correlationId,
      details: { companyId: company.id },
    });
    this.worker.nudge();
    return toView(company);
  }

  /** Every company, for the company picker shown after sign-in. */
  async list(): Promise<CompanyView[]> {
    const rows = await this.prisma.company.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map(toView);
  }

  async current(): Promise<CompanyView> {
    return toView(await this.require());
  }

  /** REQ-COM-006: only address, phone and email. Saved now; sent to accounting in the background. */
  async updateContact(
    actorId: string,
    dto: CompanyContactDto,
    ctx: RequestContext,
  ): Promise<CompanyView> {
    const company = await this.require();
    const data = contactData(dto);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.company.update({
        where: { id: company.id },
        data: { ...data, syncStatus: 'PENDING', syncError: null },
      });
      await this.outbox.enqueue(tx, {
        tenantId: company.id,
        entityType: COMPANY_ENTITY,
        entityId: company.id,
        operation: COMPANY_CONTACT_UPDATE,
        payload: contactPayload(data),
        correlationId: ctx.correlationId,
        createdById: actorId,
        coalesce: true,
      });
      // Status mirrors the oldest unfinished job (e.g. a setup still retrying).
      const head = await tx.syncJob.findFirst({
        where: { entityType: COMPANY_ENTITY, entityId: company.id, status: { not: 'SUCCESS' } },
        orderBy: { createdAt: 'asc' },
      });
      return tx.company.update({
        where: { id: company.id },
        data: { syncStatus: head?.status ?? 'PENDING', syncError: head?.lastError ?? null },
      });
    });
    this.audit.record({
      action: AuditAction.COMPANY_CONTACT_UPDATED,
      actorUserId: actorId,
      correlationId: ctx.correlationId,
      details: { companyId: company.id },
    });
    this.worker.nudge();
    return toView(updated);
  }

  /** REQ-COM-007: retry the company's FAILED sync jobs now. */
  async retrySync(): Promise<CompanyView> {
    const company = await this.require();
    const failed = await this.prisma.syncJob.findMany({
      where: {
        entityType: COMPANY_ENTITY,
        entityId: company.id,
        status: { in: ['FAILED', 'RETRY_REQUIRED'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (failed.length === 0) {
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'Nothing to retry: no failed sync for this company',
        HttpStatus.CONFLICT,
      );
    }
    for (const job of failed) await this.worker.retry(job.id);
    return this.current();
  }

  private async require(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
    if (!company)
      throw new AppError(
        ErrorCode.NOT_FOUND,
        'No company has been set up yet',
        HttpStatus.NOT_FOUND,
      );
    return company;
  }
}

function contactData(dto: CompanyContactDto) {
  return {
    addressLine1: dto.addressLine1.trim(),
    addressLine2: dto.addressLine2?.trim() || null,
    city: dto.city.trim(),
    pincode: dto.pincode,
    phone: dto.phone?.trim() || null,
    email: dto.email?.trim().toLowerCase() || null,
  };
}

function contactPayload(c: ReturnType<typeof contactData>) {
  return {
    addressLine1: c.addressLine1,
    ...(c.addressLine2 ? { addressLine2: c.addressLine2 } : {}),
    city: c.city,
    pincode: c.pincode,
    ...(c.phone ? { phone: c.phone } : {}),
    ...(c.email ? { email: c.email } : {}),
  };
}

function setupPayload(c: Company) {
  return {
    companyName: c.name,
    abbreviation: c.abbreviation,
    legalName: c.legalName,
    gstin: c.gstin,
    pan: c.pan,
    stateCode: c.stateCode,
    booksStartDate: c.booksStartDate.toISOString().slice(0, 10),
    ...contactPayload(c),
  };
}

function toView(c: Company): CompanyView {
  return {
    id: c.id,
    name: c.name,
    abbreviation: c.abbreviation,
    legalName: c.legalName,
    gstin: c.gstin,
    pan: c.pan,
    stateCode: c.stateCode,
    addressLine1: c.addressLine1,
    addressLine2: c.addressLine2,
    city: c.city,
    pincode: c.pincode,
    phone: c.phone,
    email: c.email,
    booksStartDate: c.booksStartDate.toISOString().slice(0, 10),
    currency: c.currency,
    syncStatus: c.syncStatus,
    syncError: c.syncError,
    accountingReady: c.accountingReadyAt !== null,
    accountingReadyAt: c.accountingReadyAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
