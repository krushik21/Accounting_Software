import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountingEngineClient } from '../accounting-engine/accounting-engine.client.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import { COMPANY_CONTACT_UPDATE, COMPANY_ENTITY, COMPANY_SETUP } from './company-sync.handler.js';
import type {
  CompanyContactDto,
  CreateCompanyDto,
  DeleteCompanyDto,
  ErpConnectionDto,
} from './dto/company.dto.js';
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
  /**
   * True while the company is saved but its ERPNext address and key have not been given yet
   * (REQ-COM-013). Setup in accounting starts only after they are.
   */
  awaitingConnection: boolean;
  /**
   * The company's own ERPNext site; no address and no site name means the shared default site
   * (companies made before own sites). While awaiting the connection, only the site name is known.
   */
  connection: {
    own: boolean;
    baseUrl: string | null;
    siteName: string | null;
    keyHint: string | null;
    checkedAt: Date | null;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface SiteStatus {
  /** False when this server cannot create sites: the admin pastes a key instead. */
  available: boolean;
  state: 'none' | 'creating' | 'ready' | 'failed' | 'connected';
}

interface SavedConnection {
  baseUrl: string;
  siteName: string;
  keyHint: string;
}

/** ERPNext site names are created in lower case. */
const siteNameOf = (company: Company) => (company.erpSiteName ?? '').toLowerCase();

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
    private readonly engine: AccountingEngineClient,
  ) {}

  private readonly logger = new Logger(CompaniesService.name);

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
    // Cheap checks first, so a clash is reported before anything is sent to accounting.
    const sameCode = await this.prisma.company.findFirst({
      where: { abbreviation: { equals: dto.abbreviation, mode: 'insensitive' } },
    });
    if (sameCode) {
      throw new AppError(
        ErrorCode.DUPLICATE,
        `The short code "${dto.abbreviation}" is already used by "${sameCode.name}". Choose a different one.`,
        HttpStatus.CONFLICT,
      );
    }
    // Saved first and connected afterwards, unless the site and key are already at hand.
    if (!dto.connection) return this.createAwaitingConnection(actorId, dto, ctx);

    // The company gets its own ERPNext site: test and save the pasted key (kept only by the accounting
    // service, encrypted) before the company exists. The id is made here so the key belongs to it.
    const id = randomUUID();
    const saved = await this.engine.request<{ baseUrl: string; siteName: string; keyHint: string }>(
      'PUT',
      '/connection',
      { correlationId: ctx.correlationId ?? randomUUID(), tenantId: id, actingUserId: actorId },
      dto.connection,
    );
    let company: Company;
    try {
      company = await this.prisma.$transaction(async (tx) => {
        const c = await tx.company.create({
          data: {
            id,
            erpBaseUrl: saved.baseUrl,
            erpSiteName: saved.siteName,
            erpKeyHint: saved.keyHint,
            connectionCheckedAt: new Date(),
            ...identityData(dto, actorId),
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
      // The company was not created: forget the key that was saved for it.
      await this.engine
        .request('DELETE', '/connection', { correlationId: ctx.correlationId ?? randomUUID(), tenantId: id })
        .catch((err) => this.logger.warn(`Could not remove the unused connection: ${(err as Error).message}`));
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

  /**
   * REQ-COM-013: save the company now. Its ERPNext address and key are added on the next screen,
   * and only then does setup in accounting start (so nothing is sent while the site may not exist yet).
   */
  private async createAwaitingConnection(
    actorId: string,
    dto: CreateCompanyDto,
    ctx: RequestContext,
  ): Promise<CompanyView> {
    const siteName = (dto.erpSiteName ?? '').trim();
    if (!siteName) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'Enter the ERPNext site name',
        HttpStatus.BAD_REQUEST,
        false,
        [{ field: 'erpSiteName', issue: 'The ERPNext site name is required' }],
      );
    }
    await this.assertSiteNameFree(siteName);
    let company: Company;
    try {
      company = await this.prisma.company.create({
        data: { erpSiteName: siteName, ...identityData(dto, actorId) },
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
      details: { companyId: company.id, awaitingConnection: true },
    });
    return toView(company);
  }

  /** Two companies cannot be planned for the same ERPNext site name. */
  private async assertSiteNameFree(siteName: string, exceptCompanyId?: string): Promise<void> {
    const clash = await this.prisma.company.findFirst({
      where: {
        erpSiteName: { equals: siteName, mode: 'insensitive' },
        ...(exceptCompanyId ? { id: { not: exceptCompanyId } } : {}),
      },
      select: { name: true },
    });
    if (clash) {
      throw new AppError(
        ErrorCode.DUPLICATE,
        `The ERPNext site name "${siteName}" is already used by "${clash.name}". Each company needs its own site.`,
        HttpStatus.CONFLICT,
      );
    }
  }

  /** Tries a pasted ERPNext site and key before any company exists; saves nothing. */
  testConnection(actorId: string, dto: ErpConnectionDto, ctx: RequestContext) {
    return this.engine.request(
      'POST',
      '/connection/test',
      { correlationId: ctx.correlationId ?? randomUUID(), actingUserId: actorId },
      dto,
    );
  }

  /**
   * Tries a pasted site and key for the company being worked in; saves nothing. The company's own
   * id goes with it, so a site that already belongs to this company is not reported as taken.
   */
  async testCurrentConnection(actorId: string, dto: ErpConnectionDto, ctx: RequestContext) {
    const company = await this.require();
    return this.engine.request(
      'POST',
      '/connection/test',
      { correlationId: ctx.correlationId ?? randomUUID(), tenantId: company.id, actingUserId: actorId },
      dto,
    );
  }

  /**
   * Saves the company's ERPNext address and key. For a company still waiting for its connection this
   * is the first time (REQ-COM-013): setup in accounting starts now. Afterwards it only replaces the key
   * of the same site; moving a company to another site is not allowed.
   */
  async replaceConnection(
    actorId: string,
    dto: ErpConnectionDto,
    ctx: RequestContext,
  ): Promise<CompanyView> {
    const company = await this.require();
    if (awaitingConnection(company)) return this.connectFirstTime(actorId, company, dto, ctx);
    if (!company.erpBaseUrl || !company.erpSiteName)
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'This company still uses the shared accounting site. Moving it to its own site is a separate step.',
        HttpStatus.CONFLICT,
      );
    const same =
      dto.siteName.trim() === company.erpSiteName &&
      dto.baseUrl.trim().replace(/\/+$/, '') === company.erpBaseUrl;
    if (!same)
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'Only the key can be changed. A company cannot be moved to a different ERPNext site, because its documents are in the old one.',
        HttpStatus.CONFLICT,
      );
    const saved = await this.engine.request<{ keyHint: string }>(
      'PUT',
      '/connection',
      { correlationId: ctx.correlationId ?? randomUUID(), tenantId: company.id, actingUserId: actorId },
      dto,
    );
    const updated = await this.prisma.company.update({
      where: { id: company.id },
      data: { erpKeyHint: saved.keyHint, connectionCheckedAt: new Date() },
    });
    this.audit.record({
      action: AuditAction.COMPANY_CONNECTION_CHANGED,
      actorUserId: actorId,
      correlationId: ctx.correlationId,
      details: { companyId: company.id },
    });
    // Anything that was waiting on the old key can go through now.
    const waiting = await this.prisma.syncJob.findMany({
      where: { tenantId: company.id, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
      orderBy: { createdAt: 'asc' },
    });
    for (const job of waiting) await this.worker.retry(job.id);
    return toView(updated);
  }

  /**
   * REQ-COM-013: the first connection of a company that was saved without one. The key is tested and
   * kept by the accounting service (encrypted); here only its last 4 characters are stored. The setup
   * job is queued together with the saved address, so setup starts exactly once.
   */
  private async connectFirstTime(
    actorId: string,
    company: Company,
    dto: ErpConnectionDto,
    ctx: RequestContext,
  ): Promise<CompanyView> {
    const siteName = dto.siteName.trim();
    if (siteName.toLowerCase() !== (company.erpSiteName ?? '').toLowerCase())
      await this.assertSiteNameFree(siteName, company.id);
    const saved = await this.engine.request<{ baseUrl: string; siteName: string; keyHint: string }>(
      'PUT',
      '/connection',
      { correlationId: ctx.correlationId ?? randomUUID(), tenantId: company.id, actingUserId: actorId },
      dto,
    );
    return this.startSetup(actorId, company, saved, ctx);
  }

  /** Where creating the company's ERPNext site stands (REQ-COM-017). */
  async siteStatus(actorId: string, ctx: RequestContext): Promise<SiteStatus> {
    const company = await this.requireAwaiting();
    return this.engine.request<SiteStatus>(
      'GET',
      `/connection/site?siteName=${encodeURIComponent(siteNameOf(company))}`,
      { correlationId: ctx.correlationId ?? randomUUID(), tenantId: company.id, actingUserId: actorId },
    );
  }

  /**
   * REQ-COM-017: create the company's ERPNext site from the app. Called to start, and again when the
   * site is ready: the accounting service then keeps the new key (it never comes here) and setup
   * starts, exactly as if a key had been pasted.
   */
  async createSite(actorId: string, ctx: RequestContext): Promise<SiteStatus> {
    const company = await this.requireAwaiting();
    const result = await this.engine.request<SiteStatus & { connection?: SavedConnection }>(
      'POST',
      '/connection/site',
      {
        correlationId: ctx.correlationId ?? randomUUID(),
        tenantId: company.id,
        actingUserId: actorId,
        // Making the key and checking it takes longer than an ordinary call.
        timeoutMs: 180_000,
      },
      { siteName: siteNameOf(company) },
    );
    if (result.state === 'connected' && result.connection)
      await this.startSetup(actorId, company, result.connection, ctx);
    else
      this.audit.record({
        action: AuditAction.COMPANY_SITE_REQUESTED,
        actorUserId: actorId,
        correlationId: ctx.correlationId,
        details: { companyId: company.id },
      });
    return { available: result.available, state: result.state };
  }

  private async requireAwaiting(): Promise<Company> {
    const company = await this.require();
    if (!awaitingConnection(company))
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'This company already has its ERPNext connection',
        HttpStatus.CONFLICT,
      );
    return company;
  }

  /** Records the company's connection and queues its setup in accounting, once. */
  private async startSetup(
    actorId: string,
    company: Company,
    saved: SavedConnection,
    ctx: RequestContext,
  ): Promise<CompanyView> {
    const updated = await this.prisma.$transaction(async (tx) => {
      // Only the first save starts the setup: a second click finds the address already stored.
      const claimed = await tx.company.updateMany({
        where: { id: company.id, erpBaseUrl: null },
        data: {
          erpBaseUrl: saved.baseUrl,
          erpSiteName: saved.siteName,
          erpKeyHint: saved.keyHint,
          connectionCheckedAt: new Date(),
          syncStatus: 'PENDING',
          syncError: null,
        },
      });
      const c = await tx.company.findUniqueOrThrow({ where: { id: company.id } });
      if (claimed.count === 1) {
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
      }
      return c;
    });
    this.audit.record({
      action: AuditAction.COMPANY_CONNECTED,
      actorUserId: actorId,
      correlationId: ctx.correlationId,
      details: { companyId: company.id },
    });
    this.worker.nudge();
    return toView(updated);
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
    if (awaitingConnection(company)) {
      // Nothing is in accounting yet: setup will send these details when the company is connected.
      const saved = await this.prisma.company.update({ where: { id: company.id }, data });
      this.audit.record({
        action: AuditAction.COMPANY_CONTACT_UPDATED,
        actorUserId: actorId,
        correlationId: ctx.correlationId,
        details: { companyId: company.id },
      });
      return toView(saved);
    }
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

  /**
   * REQ-COM-014: delete the company being worked in, but only when nothing has been saved in it yet
   * (no items, parties, documents or stock). Books are never thrown away: a company with records is
   * refused. Only the app's own copy goes; the company's ERPNext site is not touched.
   */
  async remove(
    actorId: string,
    dto: DeleteCompanyDto,
    ctx: RequestContext,
  ): Promise<{ deleted: true; name: string }> {
    const company = await this.require();
    if (dto.confirmName.trim().toLowerCase() !== company.name.trim().toLowerCase()) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'The name you typed is not the name of this company. Type it exactly to confirm.',
        HttpStatus.BAD_REQUEST,
        false,
        [{ field: 'confirmName', issue: 'does not match the company name' }],
      );
    }
    // A setup being sent right now would be left half done.
    const sending = await this.prisma.syncJob.count({
      where: { tenantId: company.id, status: 'PROCESSING' },
    });
    if (sending > 0) {
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        `${company.name} is being sent to ERPNext right now. Wait a minute, then try again.`,
        HttpStatus.CONFLICT,
      );
    }
    const records = await this.savedRecords(company.id);
    if (records.length > 0) {
      const what = records.map((r) => `${r.count} ${r.label}`).join(', ');
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        `${company.name} already has saved records (${what}), so it cannot be deleted. Books have to be kept. A company you no longer use can be left as it is.`,
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      // Setup rows first: the settings point at the bank accounts and lists.
      await tx.companySettings.deleteMany({ where: { companyId: company.id } });
      await tx.companyBankAccount.deleteMany({ where: { companyId: company.id } });
      await tx.paymentTermsTemplate.deleteMany({ where: { companyId: company.id } });
      await tx.masterListEntry.deleteMany({ where: { companyId: company.id } });
      await tx.documentCounter.deleteMany({ where: { companyId: company.id } });
      await tx.syncJob.deleteMany({ where: { tenantId: company.id } });
      await tx.company.delete({ where: { id: company.id } });
    });
    this.audit.record({
      action: AuditAction.COMPANY_DELETED,
      actorUserId: actorId,
      correlationId: ctx.correlationId,
      details: { companyId: company.id },
    });
    // The accounting service forgets the company's key and registration, so its ERPNext site can be
    // used by another company. A failure here leaves nothing wrong in the app, so it is only logged.
    await this.engine
      .request('DELETE', '/connection/forget', {
        correlationId: ctx.correlationId ?? randomUUID(),
        tenantId: company.id,
        actingUserId: actorId,
      })
      .catch((err) =>
        this.logger.warn(`Could not clear the deleted company in accounting: ${(err as Error).message}`),
      );
    return { deleted: true, name: company.name };
  }

  /**
   * What has been saved in the company beyond its own setup. Found from the database itself (every
   * table with a company_id), so a table added later counts as records without anyone remembering to
   * list it: the check fails safe.
   */
  private async savedRecords(companyId: string): Promise<{ count: number; label: string }[]> {
    const tables = await this.prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND column_name = 'company_id'`;
    const found: { count: number; label: string }[] = [];
    for (const { table_name: table } of tables) {
      if (SETUP_TABLES.has(table) || !/^[a-z_]+$/.test(table)) continue;
      const rows = await this.prisma.$queryRawUnsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM "${table}" WHERE company_id = $1::uuid`,
        companyId,
      );
      const count = rows[0]?.n ?? 0;
      if (count > 0) found.push({ count, label: RECORD_LABELS[table] ?? table.replace(/_/g, ' ') });
    }
    return found;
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

/** Tables that hold a company's own setup, not its books: they go with the company. */
const SETUP_TABLES = new Set([
  'company_bank_accounts',
  'payment_terms_templates',
  'master_list_entries',
  'company_settings',
  'document_counters',
]);

/** The words for what is stored in each table, shown when a company cannot be deleted. */
const RECORD_LABELS: Record<string, string> = {
  items: 'items',
  item_attributes: 'item attributes',
  suppliers: 'suppliers',
  customers: 'customers',
  purchase_orders: 'purchase orders',
  purchase_receipts: 'receipts',
  purchase_returns: 'purchase returns',
  purchase_invoices: 'bills',
  debit_notes: 'debit notes',
  supplier_payments: 'supplier payments',
  sales_orders: 'sales orders',
  delivery_notes: 'delivery notes',
  sales_returns: 'sales returns',
  sales_invoices: 'invoices',
  credit_notes: 'credit notes',
  customer_payments: 'customer payments',
  stock_ledger_entries: 'stock movements',
  opening_balances: 'opening balances',
  opening_stocks: 'opening stock',
  journal_entries: 'journal entries',
};

/**
 * True while a company is saved but its ERPNext address and key are not given yet: the site name was
 * chosen when it was created, the address comes with the key. Companies made before own sites have
 * neither, and use the shared site.
 */
export function awaitingConnection(c: Pick<Company, 'erpBaseUrl' | 'erpSiteName'>): boolean {
  return c.erpBaseUrl === null && c.erpSiteName !== null;
}

/** The fixed details of a new company (locked after setup), whichever way it is connected. */
function identityData(dto: CreateCompanyDto, actorId: string) {
  return {
    name: dto.name.trim(),
    abbreviation: dto.abbreviation,
    legalName: dto.legalName.trim(),
    gstin: dto.gstin,
    pan: panFromGstin(dto.gstin),
    stateCode: dto.stateCode,
    ...contactData(dto),
    booksStartDate: new Date(`${dto.booksStartDate}T00:00:00Z`),
    createdById: actorId,
  };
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
    awaitingConnection: awaitingConnection(c),
    connection: {
      own: c.erpBaseUrl !== null,
      baseUrl: c.erpBaseUrl,
      siteName: c.erpSiteName,
      keyHint: c.erpKeyHint,
      checkedAt: c.connectionCheckedAt,
    },
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
