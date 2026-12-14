import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CompanyContactDto, SetupCompanyDto } from './dto/company.dto.js';
import { financialYearFor, GST_STATES } from './india-states.js';

export interface CompanySetupResult {
  companyRef: string;
  financialYear: string;
  status: 'READY';
}

interface ErpCompany {
  name: string;
  abbr: string;
}

/**
 * Creates the company in ERPNext (REQ-COM-001, 004, 005). Every step checks before it creates,
 * so a retry after a failure finishes the job without creating anything twice (REQ-COM-007).
 */
@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  async setup(tenantId: string, dto: SetupCompanyDto): Promise<CompanySetupResult> {
    const stateName = GST_STATES[dto.stateCode];
    if (!stateName) throw validation('stateCode', 'unknown GST state code');

    const mine = await this.prisma.tenant.findUnique({ where: { tenantId } });
    if (mine && mine.erpCompany !== dto.companyName) {
      throw new WrapperError(
        ErrorCode.CONFLICT_STATE,
        'This tenant already has a different company',
        HttpStatus.CONFLICT,
      );
    }
    const other = await this.prisma.tenant.findUnique({ where: { erpCompany: dto.companyName } });
    if (other && other.tenantId !== tenantId) {
      throw new WrapperError(
        ErrorCode.DUPLICATE,
        'Company name is already used by another tenant',
        HttpStatus.CONFLICT,
      );
    }

    // 1. Company, with the standard chart of accounts for India (REQ-COM-004). ERPNext also creates default warehouses.
    const existing = await this.erp.getDoc<ErpCompany>('Company', dto.companyName);
    if (existing && existing.abbr !== dto.abbreviation) {
      throw new WrapperError(
        ErrorCode.CONFLICT_STATE,
        'A company with this name already exists in accounting',
        HttpStatus.CONFLICT,
      );
    }
    if (!existing) {
      await this.erp.insertDoc('Company', {
        company_name: dto.companyName,
        abbr: dto.abbreviation,
        default_currency: 'INR',
        country: 'India',
        create_chart_of_accounts_based_on: 'Standard Template',
        chart_of_accounts: 'Standard',
        pan: dto.pan,
        gstin: dto.gstin,
        gst_category: 'Registered Regular',
      });
      this.logger.log(`Created company tenant=${tenantId}`);
    }

    // 2. Financial year April–March covering the books start date (REQ-COM-004, 005).
    const fy = financialYearFor(dto.booksStartDate);
    if (!(await this.erp.getDoc('Fiscal Year', fy.name))) {
      await this.erp.insertDoc('Fiscal Year', {
        year: fy.name,
        year_start_date: fy.start,
        year_end_date: fy.end,
      });
    }

    // 3. Company address with GSTIN (India Compliance reads the company GSTIN from here).
    await this.upsertAddress(dto.companyName, {
      address_title: dto.legalName,
      address_type: 'Billing',
      address_line1: dto.addressLine1,
      address_line2: dto.addressLine2 ?? '',
      city: dto.city,
      state: stateName,
      pincode: dto.pincode,
      country: 'India',
      gstin: dto.gstin,
      gst_category: 'Registered Regular',
      phone: dto.phone ?? '',
      email_id: dto.email ?? '',
      is_your_company_address: 1,
    });

    // 4. Register the tenant last: it means "fully set up".
    await this.prisma.tenant.upsert({
      where: { tenantId },
      create: { tenantId, erpCompany: dto.companyName },
      update: { status: 'ACTIVE' },
    });
    return { companyRef: dto.companyName, financialYear: fy.name, status: 'READY' };
  }

  /** REQ-COM-006: only contact details change after setup. */
  async updateContact(
    tenantId: string,
    dto: CompanyContactDto,
  ): Promise<{ companyRef: string; updated: true }> {
    const tenant = await this.activeTenant(tenantId);
    await this.upsertAddress(tenant.erpCompany, {
      address_line1: dto.addressLine1,
      address_line2: dto.addressLine2 ?? '',
      city: dto.city,
      pincode: dto.pincode,
      phone: dto.phone ?? '',
      email_id: dto.email ?? '',
    });
    return { companyRef: tenant.erpCompany, updated: true };
  }

  async current(tenantId: string): Promise<{ companyRef: string; status: string }> {
    const tenant = await this.activeTenant(tenantId);
    return { companyRef: tenant.erpCompany, status: tenant.status };
  }

  private async activeTenant(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { tenantId } });
    if (!tenant)
      throw new WrapperError(
        ErrorCode.TENANT_NOT_FOUND,
        'Company is not set up in accounting',
        HttpStatus.NOT_FOUND,
      );
    if (tenant.status !== 'ACTIVE')
      throw new WrapperError(
        ErrorCode.TENANT_INACTIVE,
        'Company is inactive',
        HttpStatus.FORBIDDEN,
      );
    return tenant;
  }

  private async upsertAddress(company: string, fields: Record<string, unknown>): Promise<void> {
    const found = await this.erp.listDocs<{ name: string }>('Address', {
      filters: [
        ['Dynamic Link', 'link_doctype', '=', 'Company'],
        ['Dynamic Link', 'link_name', '=', company],
      ],
      limit: 1,
    });
    if (found[0]) {
      await this.erp.updateDoc('Address', found[0].name, fields);
    } else {
      await this.erp.insertDoc('Address', {
        ...fields,
        links: [{ link_doctype: 'Company', link_name: company }],
      });
    }
  }
}

function validation(field: string, issue: string): WrapperError {
  return new WrapperError(
    ErrorCode.VALIDATION_FAILED,
    `Invalid ${field}`,
    HttpStatus.BAD_REQUEST,
    false,
    [{ field, issue }],
  );
}
