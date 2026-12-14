import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CompanyContactDto, CreateCompanyDto } from './dto/company.dto.js';
import { panFromGstin, validateGstin } from './gstin.js';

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
  setupStatus: string;
  setupError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Company setup (REQ-COM-001..007). The company id is the tenant id for every accounting call. */
@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingEngineClient,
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
        // REQ-COM-002: one company in the first release.
        if ((await tx.company.count()) > 0) {
          throw new AppError(
            ErrorCode.CONFLICT_STATE,
            'A company is already set up (first release allows one)',
            HttpStatus.CONFLICT,
          );
        }
        return tx.company.create({
          data: {
            name: dto.name.trim(),
            abbreviation: dto.abbreviation,
            legalName: dto.legalName.trim(),
            gstin: dto.gstin,
            pan: panFromGstin(dto.gstin),
            stateCode: dto.stateCode,
            addressLine1: dto.addressLine1.trim(),
            addressLine2: dto.addressLine2?.trim() || null,
            city: dto.city.trim(),
            pincode: dto.pincode,
            phone: dto.phone?.trim() || null,
            email: dto.email?.trim().toLowerCase() || null,
            booksStartDate: new Date(`${dto.booksStartDate}T00:00:00Z`),
            createdById: actorId,
          },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppError(
          ErrorCode.CONFLICT_STATE,
          'A company is already set up (first release allows one)',
          HttpStatus.CONFLICT,
        );
      }
      throw e;
    }
    this.audit.record({
      action: AuditAction.COMPANY_CREATED,
      actorUserId: actorId,
      correlationId: ctx.correlationId,
      details: { companyId: company.id },
    });
    return this.runAccountingSetup(company, actorId, ctx);
  }

  async current(): Promise<CompanyView> {
    return toView(await this.require());
  }

  /** REQ-COM-007: retry the accounting setup after a failure. Safe to repeat. */
  async retrySetup(actorId: string, ctx: RequestContext): Promise<CompanyView> {
    const company = await this.require();
    if (company.setupStatus === 'READY') {
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'Company setup is already complete',
        HttpStatus.CONFLICT,
      );
    }
    return this.runAccountingSetup(company, actorId, ctx);
  }

  /** REQ-COM-006: only address, phone and email. Sent to accounting first so both sides stay the same. */
  async updateContact(
    actorId: string,
    dto: CompanyContactDto,
    ctx: RequestContext,
  ): Promise<CompanyView> {
    const company = await this.require();
    const data = {
      addressLine1: dto.addressLine1.trim(),
      addressLine2: dto.addressLine2?.trim() || null,
      city: dto.city.trim(),
      pincode: dto.pincode,
      phone: dto.phone?.trim() || null,
      email: dto.email?.trim().toLowerCase() || null,
    };
    if (company.setupStatus === 'READY') {
      await this.accounting.request(
        'PUT',
        '/companies/current/contact',
        this.callCtx(company, actorId, ctx),
        {
          addressLine1: data.addressLine1,
          addressLine2: data.addressLine2 ?? undefined,
          city: data.city,
          pincode: data.pincode,
          phone: data.phone ?? undefined,
          email: data.email ?? undefined,
        },
      );
    }
    const updated = await this.prisma.company.update({ where: { id: company.id }, data });
    this.audit.record({
      action: AuditAction.COMPANY_CONTACT_UPDATED,
      actorUserId: actorId,
      correlationId: ctx.correlationId,
      details: { companyId: company.id },
    });
    return toView(updated);
  }

  private async runAccountingSetup(
    company: Company,
    actorId: string,
    ctx: RequestContext,
  ): Promise<CompanyView> {
    try {
      await this.accounting.request(
        'POST',
        '/companies',
        { ...this.callCtx(company, actorId, ctx), idempotencyKey: `company-setup:${company.id}` },
        {
          companyName: company.name,
          abbreviation: company.abbreviation,
          legalName: company.legalName,
          gstin: company.gstin,
          pan: company.pan,
          stateCode: company.stateCode,
          addressLine1: company.addressLine1,
          addressLine2: company.addressLine2 ?? undefined,
          city: company.city,
          pincode: company.pincode,
          phone: company.phone ?? undefined,
          email: company.email ?? undefined,
          booksStartDate: company.booksStartDate.toISOString().slice(0, 10),
        },
      );
      const ready = await this.prisma.company.update({
        where: { id: company.id },
        data: { setupStatus: 'READY', setupError: null },
      });
      this.audit.record({
        action: AuditAction.COMPANY_SETUP_READY,
        actorUserId: actorId,
        correlationId: ctx.correlationId,
        details: { companyId: company.id },
      });
      return toView(ready);
    } catch (e) {
      const reason = e instanceof AppError ? `${e.code}: ${e.message}` : 'Unexpected error';
      this.logger.warn(
        `Company accounting setup failed (${reason}) correlationId=${ctx.correlationId ?? '-'}`,
      );
      const failed = await this.prisma.company.update({
        where: { id: company.id },
        data: { setupStatus: 'FAILED', setupError: reason },
      });
      this.audit.record({
        action: AuditAction.COMPANY_SETUP_FAILED,
        actorUserId: actorId,
        correlationId: ctx.correlationId,
        details: { companyId: company.id },
      });
      return toView(failed);
    }
  }

  private callCtx(company: Company, actorId: string, ctx: RequestContext) {
    return { correlationId: ctx.correlationId ?? '', tenantId: company.id, actingUserId: actorId };
  }

  private async require(): Promise<Company> {
    const company = await this.prisma.company.findFirst();
    if (!company)
      throw new AppError(
        ErrorCode.NOT_FOUND,
        'No company has been set up yet',
        HttpStatus.NOT_FOUND,
      );
    return company;
  }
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
    setupStatus: c.setupStatus,
    setupError: c.setupError,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
