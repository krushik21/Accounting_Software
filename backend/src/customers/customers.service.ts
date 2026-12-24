import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode, type ErrorDetail } from '../common/error-codes.js';
import {
  checkAddress,
  checkAddressSet,
  checkContactSet,
  checkPartyGst,
  defaultPrimaries,
  partyPan,
  type GstCategory,
} from '../common/party/party-rules.js';
import { AddressInput } from '../common/party/party-address.dto.js';
import { ContactInput } from '../common/party/party-contact.dto.js';
import { Prisma, type Company } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import type {
  CreateCustomerBankAccountDto,
  CreateCustomerDto,
  ListCustomersQuery,
  UpdateCustomerAddressDto,
  UpdateCustomerBankAccountDto,
  UpdateCustomerContactDto,
  UpdateCustomerDto,
} from './dto/customers.dto.js';
import {
  CUSTOMER_BANK_ENTITY,
  CUSTOMER_ENTITY,
  CUSTOMER_UPSERT,
} from './customers-sync.handler.js';
import { selectedCompany } from '../common/company-context.js';
import { checkCustomerTdsConfig, checkTcsConfig } from '../common/tax/tax-rules.js';
import { DryRun, type SaveOptions } from '../common/dry-run.js';

type Tx = Prisma.TransactionClient;

const CUSTOMER_INCLUDE = {
  customerGroup: { select: { id: true, name: true, erpName: true } },
  territory: { select: { id: true, name: true, erpName: true } },
  paymentTerms: { select: { id: true, name: true, creditDays: true, erpName: true } },
  addresses: { orderBy: [{ isActive: 'desc' as const }, { isPrimary: 'desc' as const }, { createdAt: 'asc' as const }] },
  contacts: { orderBy: [{ isActive: 'desc' as const }, { isPrimary: 'desc' as const }, { createdAt: 'asc' as const }] },
  bankAccounts: { orderBy: [{ isActive: 'desc' as const }, { isDefault: 'desc' as const }, { createdAt: 'asc' as const }] },
};

@Injectable()
export class CustomersService {
  private readonly logger = new Logger(CustomersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
  ) {}

  async list(q: ListCustomersQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    const where: Prisma.CustomerWhereInput = {
      ...(q.search
        ? {
            OR: [
              { code: { contains: q.search, mode: 'insensitive' } },
              { name: { contains: q.search, mode: 'insensitive' } },
              { gstin: { contains: q.search, mode: 'insensitive' } },
              { pan: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(q.customerGroupId ? { customerGroupId: q.customerGroupId } : {}),
      ...(q.territoryId ? { territoryId: q.territoryId } : {}),
      ...(q.gstCategory ? { gstCategory: q.gstCategory } : {}),
      ...(q.active !== undefined ? { isActive: q.active === 'true' } : {}),
      ...(q.syncStatus ? { syncStatus: q.syncStatus as Prisma.EnumSyncStatusFilter } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        include: CUSTOMER_INCLUDE,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return { customers: items.map(serializeCustomer), total, page, pageSize };
  }

  async get(id: string) {
    return serializeCustomer(await this.requireCustomer(this.prisma, id));
  }

  async create(actorId: string, dto: CreateCustomerDto, ctx: RequestContext, opts: SaveOptions = {}) {
    const company = await this.readyCompany();
    const gstProblems = checkPartyGst(dto.gstCategory, dto.gstin, dto.pan);
    const pan = partyPan(dto.gstin, dto.pan);
    const addrs = defaultPrimaries(dto.addresses);
    const contacts = dto.contacts ?? [];

    const problems: ErrorDetail[] = [
      ...gstProblems,
      ...checkAddressSet(addrs),
      ...addrs.flatMap((a, idx) => checkAddress(a, pan, `addresses[${idx}]`)),
      ...checkContactSet(contacts),
    ];
    problems.push(
      ...checkTcsConfig({
        applicable: !!dto.tcsApplicable,
        section: dto.tcsSection ?? null,
        rate: dto.tcsRate ?? null,
      }),
      ...checkCustomerTdsConfig(!!dto.deductsTds, dto.deductsTdsSection ?? null),
    );
    if (problems.length) throw invalidDetails('Invalid customer details', problems);

    const created = await this.write(async (tx) => {
      const settings = await tx.companySettings.findUnique({ where: { companyId: company.id } });
      const groupId = dto.customerGroupId ?? settings?.defaultCustomerGroupId ?? null;
      const territoryId = dto.territoryId ?? settings?.defaultTerritoryId ?? null;
      if (!groupId) throw invalid('Select a customer group (no company default is set)');
      if (!territoryId) throw invalid('Select a territory (no company default is set)');

      await this.requireActiveList(tx, groupId, 'CUSTOMER_GROUP', 'Customer group');
      await this.requireActiveList(tx, territoryId, 'TERRITORY', 'Territory');
      if (dto.paymentTermsId) await this.requireActiveTerms(tx, dto.paymentTermsId);

      const code = await this.nextCode(tx, company.id);
      await this.refuseGroupName(tx, dto.name);
      const customer = await tx.customer.create({
        data: {
          companyId: company.id,
          code,
          name: dto.name,
          customerType: dto.customerType,
          customerGroupId: groupId,
          territoryId,
          gstCategory: dto.gstCategory,
          gstin: dto.gstin ?? null,
          pan,
          paymentTermsId: dto.paymentTermsId ?? null,
          creditLimit: dto.creditLimit ?? null,
          tcsApplicable: !!dto.tcsApplicable,
          tcsSection: dto.tcsSection ?? null,
          tcsRate: dto.tcsRate ?? null,
          deductsTds: !!dto.deductsTds,
          deductsTdsSection: dto.deductsTdsSection ?? null,
          notes: dto.notes ?? null,
          createdById: actorId,
          addresses: {
            create: addrs.map((a) => ({
              addressType: a.addressType,
              title: a.addressTitle ?? dto.name,
              line1: a.line1,
              line2: a.line2 ?? null,
              city: a.city,
              stateCode: a.stateCode,
              pincode: a.pincode,
              country: a.country ?? 'India',
              gstin: a.gstin ?? null,
              isPrimary: !!a.isPrimary,
            })),
          },
          contacts: {
            create: contacts.map((c) => ({
              firstName: c.firstName,
              lastName: c.lastName ?? null,
              email: c.email ?? null,
              mobile: c.mobile ?? null,
              phone: c.phone ?? null,
              isPrimary: !!c.isPrimary,
            })),
          },
        },
      });
      await this.enqueueCustomer(tx, company.id, customer.id, actorId, ctx);
      if (opts.dryRun) throw new DryRun();
      return this.requireCustomer(tx, customer.id);
    }, 'A customer with this name already exists');

    this.logger.log(`CUSTOMER_CREATED id=${created.id} code=${created.code} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`);
    this.worker.nudge();
    return serializeCustomer(created);
  }

  async update(actorId: string, id: string, dto: UpdateCustomerDto, ctx: RequestContext) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      const cur = await this.requireCustomer(tx, id);
      if (dto.name !== undefined && dto.name !== cur.name)
        await this.refuseGroupName(tx, dto.name);
      if (cur.isUsed) {
        const locked = (['customerType', 'gstCategory', 'gstin', 'pan'] as const).filter(
          (f) => dto[f] !== undefined && dto[f] !== cur[f],
        );
        if (locked.length)
          throw conflict(`This customer is already used on documents: ${locked.join(', ')} cannot change`);
      }

      const category = (dto.gstCategory ?? cur.gstCategory) as GstCategory;
      const gstin = dto.gstin !== undefined ? dto.gstin : cur.gstin;
      const rawPan = dto.pan !== undefined ? dto.pan : cur.pan;
      const gstProblems = checkPartyGst(category, gstin, rawPan);
      const tcs = {
        applicable: dto.tcsApplicable ?? cur.tcsApplicable,
        section: dto.tcsSection !== undefined ? dto.tcsSection : cur.tcsSection,
        rate: dto.tcsRate !== undefined ? dto.tcsRate : cur.tcsRate === null ? null : Number(cur.tcsRate),
      };
      const deducts = {
        flag: dto.deductsTds ?? cur.deductsTds,
        section: dto.deductsTdsSection !== undefined ? dto.deductsTdsSection : cur.deductsTdsSection,
      };
      const taxProblems = [
        ...gstProblems,
        ...checkTcsConfig(tcs),
        ...checkCustomerTdsConfig(deducts.flag, deducts.section),
      ];
      if (taxProblems.length) throw invalidDetails('Invalid customer details', taxProblems);
      const pan = partyPan(gstin, rawPan);

      if (dto.customerGroupId) await this.requireActiveList(tx, dto.customerGroupId, 'CUSTOMER_GROUP', 'Customer group');
      if (dto.territoryId) await this.requireActiveList(tx, dto.territoryId, 'TERRITORY', 'Territory');
      if (dto.paymentTermsId) await this.requireActiveTerms(tx, dto.paymentTermsId);

      await tx.customer.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.customerType !== undefined ? { customerType: dto.customerType } : {}),
          ...(dto.customerGroupId !== undefined ? { customerGroupId: dto.customerGroupId } : {}),
          ...(dto.territoryId !== undefined ? { territoryId: dto.territoryId } : {}),
          ...(dto.gstCategory !== undefined ? { gstCategory: dto.gstCategory } : {}),
          ...(dto.gstin !== undefined ? { gstin } : {}),
          pan,
          ...(dto.paymentTermsId !== undefined ? { paymentTermsId: dto.paymentTermsId } : {}),
          ...(dto.creditLimit !== undefined ? { creditLimit: dto.creditLimit } : {}),
          tcsApplicable: tcs.applicable,
          tcsSection: tcs.applicable ? tcs.section : null,
          tcsRate: tcs.applicable ? tcs.rate : null,
          deductsTds: deducts.flag,
          deductsTdsSection: deducts.flag ? deducts.section : null,
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          syncStatus: 'PENDING',
          syncError: null,
        },
      });
      await this.enqueueCustomer(tx, company.id, id, actorId, ctx);
      return this.requireCustomer(tx, id);
    }, 'A customer with this name already exists');

    this.worker.nudge();
    return serializeCustomer(updated);
  }

  async setActive(actorId: string, id: string, isActive: boolean, ctx: RequestContext) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      await this.requireCustomer(tx, id);
      await tx.customer.update({
        where: { id },
        data: { isActive, syncStatus: 'PENDING', syncError: null },
      });
      await this.enqueueCustomer(tx, company.id, id, actorId, ctx);
      return this.requireCustomer(tx, id);
    });
    this.worker.nudge();
    return serializeCustomer(updated);
  }

  async retrySync(id: string) {
    await this.requireCustomer(this.prisma, id);
    await this.retry(CUSTOMER_ENTITY, id);
    return this.get(id);
  }

  // ---- Addresses ----

  async addAddress(actorId: string, customerId: string, dto: AddressInput, ctx: RequestContext) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      const c = await this.requireCustomer(tx, customerId);
      const problems = checkAddress(dto, c.pan, 'address');
      if (problems.length) throw invalidDetails('Invalid address', problems);
      if (dto.isPrimary) {
        await tx.customerAddress.updateMany({
          where: { customerId, addressType: dto.addressType, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      await tx.customerAddress.create({
        data: {
          customerId,
          addressType: dto.addressType,
          title: dto.addressTitle ?? c.name,
          line1: dto.line1,
          line2: dto.line2 ?? null,
          city: dto.city,
          stateCode: dto.stateCode,
          pincode: dto.pincode,
          country: dto.country ?? 'India',
          gstin: dto.gstin ?? null,
          isPrimary: !!dto.isPrimary,
        },
      });
      await tx.customer.update({ where: { id: customerId }, data: { syncStatus: 'PENDING', syncError: null } });
      await this.enqueueCustomer(tx, company.id, customerId, actorId, ctx);
      return this.requireCustomer(tx, customerId);
    });
    this.worker.nudge();
    return serializeCustomer(updated);
  }

  async updateAddress(
    actorId: string,
    customerId: string,
    addressId: string,
    dto: UpdateCustomerAddressDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      const c = await this.requireCustomer(tx, customerId);
      const cur = c.addresses.find((a) => a.id === addressId);
      if (!cur) throw notFound('Customer address');
      const next = {
        ...cur,
        addressType: dto.addressType ?? cur.addressType,
        addressTitle: dto.addressTitle ?? cur.title,
        line1: dto.line1 ?? cur.line1,
        line2: dto.line2 !== undefined ? dto.line2 : cur.line2,
        city: dto.city ?? cur.city,
        stateCode: dto.stateCode ?? cur.stateCode,
        pincode: dto.pincode ?? cur.pincode,
        country: dto.country ?? cur.country,
        gstin: dto.gstin !== undefined ? dto.gstin : cur.gstin,
        isPrimary: dto.isPrimary !== undefined ? dto.isPrimary : cur.isPrimary,
        isActive: dto.isActive !== undefined ? dto.isActive : cur.isActive,
      };
      const nextSet = c.addresses.map((a) =>
        a.id === addressId
          ? next
          : dto.isPrimary && a.addressType === next.addressType
            ? { ...a, isPrimary: false }
            : a,
      );
      const problems = [
        ...checkAddress(next, c.pan, 'address'),
        ...checkAddressSet(nextSet.filter((a) => a.isActive)),
      ];
      if (problems.length) throw invalidDetails('Invalid address change', problems);

      if (dto.isPrimary) {
        await tx.customerAddress.updateMany({
          where: { customerId, addressType: next.addressType, id: { not: addressId }, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      await tx.customerAddress.update({
        where: { id: addressId },
        data: {
          addressType: next.addressType,
          title: next.addressTitle,
          line1: next.line1,
          line2: next.line2,
          city: next.city,
          stateCode: next.stateCode,
          pincode: next.pincode,
          country: next.country,
          gstin: next.gstin,
          isPrimary: next.isPrimary,
          isActive: next.isActive,
        },
      });
      await tx.customer.update({ where: { id: customerId }, data: { syncStatus: 'PENDING', syncError: null } });
      await this.enqueueCustomer(tx, company.id, customerId, actorId, ctx);
      return this.requireCustomer(tx, customerId);
    });
    this.worker.nudge();
    return serializeCustomer(updated);
  }

  // ---- Contacts ----

  async addContact(actorId: string, customerId: string, dto: ContactInput, ctx: RequestContext) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      await this.requireCustomer(tx, customerId);
      if (dto.isPrimary) {
        await tx.customerContact.updateMany({
          where: { customerId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      await tx.customerContact.create({
        data: {
          customerId,
          firstName: dto.firstName,
          lastName: dto.lastName ?? null,
          email: dto.email ?? null,
          mobile: dto.mobile ?? null,
          phone: dto.phone ?? null,
          isPrimary: !!dto.isPrimary,
        },
      });
      await tx.customer.update({ where: { id: customerId }, data: { syncStatus: 'PENDING', syncError: null } });
      await this.enqueueCustomer(tx, company.id, customerId, actorId, ctx);
      return this.requireCustomer(tx, customerId);
    });
    this.worker.nudge();
    return serializeCustomer(updated);
  }

  async updateContact(
    actorId: string,
    customerId: string,
    contactId: string,
    dto: UpdateCustomerContactDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      const c = await this.requireCustomer(tx, customerId);
      const cur = c.contacts.find((x) => x.id === contactId);
      if (!cur) throw notFound('Customer contact');
      if (dto.isPrimary) {
        await tx.customerContact.updateMany({
          where: { customerId, id: { not: contactId }, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      await tx.customerContact.update({
        where: { id: contactId },
        data: {
          ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
          ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
          ...(dto.email !== undefined ? { email: dto.email } : {}),
          ...(dto.mobile !== undefined ? { mobile: dto.mobile } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.isPrimary !== undefined ? { isPrimary: dto.isPrimary } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await tx.customer.update({ where: { id: customerId }, data: { syncStatus: 'PENDING', syncError: null } });
      await this.enqueueCustomer(tx, company.id, customerId, actorId, ctx);
      return this.requireCustomer(tx, customerId);
    });
    this.worker.nudge();
    return serializeCustomer(updated);
  }

  // ---- Bank Accounts ----

  async listBankAccounts(customerId: string) {
    const c = await this.requireCustomer(this.prisma, customerId);
    return c.bankAccounts;
  }

  async addBankAccount(
    actorId: string,
    customerId: string,
    dto: CreateCustomerBankAccountDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const bank = await this.write(async (tx) => {
      await this.requireCustomer(tx, customerId);
      if (dto.isDefault) {
        await tx.customerBankAccount.updateMany({
          where: { customerId, isDefault: true },
          data: { isDefault: false },
        });
      }
      const created = await tx.customerBankAccount.create({
        data: {
          customerId,
          bankName: dto.bankName,
          accountHolderName: dto.accountHolderName,
          accountNumber: dto.accountNumber,
          ifsc: dto.ifsc,
          branch: dto.branch ?? null,
          isDefault: !!dto.isDefault,
          createdById: actorId,
        },
      });
      await this.enqueueBank(tx, company.id, created.id, actorId, ctx);
      return created;
    }, 'This bank account number already exists for this customer');
    this.worker.nudge();
    return bank;
  }

  async updateBankAccount(
    actorId: string,
    customerId: string,
    bankAccountId: string,
    dto: UpdateCustomerBankAccountDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      const c = await this.requireCustomer(tx, customerId);
      const cur = c.bankAccounts.find((b) => b.id === bankAccountId);
      if (!cur) throw notFound('Customer bank account');
      if (dto.isDefault) {
        await tx.customerBankAccount.updateMany({
          where: { customerId, id: { not: bankAccountId }, isDefault: true },
          data: { isDefault: false },
        });
      }
      const saved = await tx.customerBankAccount.update({
        where: { id: bankAccountId },
        data: {
          ...(dto.bankName !== undefined ? { bankName: dto.bankName } : {}),
          ...(dto.accountHolderName !== undefined ? { accountHolderName: dto.accountHolderName } : {}),
          ...(dto.accountNumber !== undefined ? { accountNumber: dto.accountNumber } : {}),
          ...(dto.ifsc !== undefined ? { ifsc: dto.ifsc } : {}),
          ...(dto.branch !== undefined ? { branch: dto.branch } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          syncStatus: 'PENDING',
          syncError: null,
        },
      });
      await this.enqueueBank(tx, company.id, bankAccountId, actorId, ctx);
      return saved;
    }, 'This bank account number already exists for this customer');
    this.worker.nudge();
    return updated;
  }

  async retryBankAccount(customerId: string, bankAccountId: string) {
    const c = await this.requireCustomer(this.prisma, customerId);
    if (!c.bankAccounts.some((x) => x.id === bankAccountId)) throw notFound('Customer bank account');
    await this.retry(CUSTOMER_BANK_ENTITY, bankAccountId);
    const updated = await this.requireCustomer(this.prisma, customerId);
    return updated.bankAccounts.find((x) => x.id === bankAccountId);
  }

  // ---- Helpers ----

  private async readyCompany(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
    if (!company) throw notFound('Company (none set up yet)');
    if (!company.accountingReadyAt) {
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    }
    return company;
  }

  private async nextCode(tx: Tx, companyId: string): Promise<string> {
    const count = await tx.customer.count({ where: { companyId } });
    return `CUST-${String(count + 1).padStart(4, '0')}`;
  }

  private async requireCustomer(db: PrismaService | Tx, id: string) {
    const row = await db.customer.findUnique({ where: { id }, include: CUSTOMER_INCLUDE });
    if (!row) throw notFound('Customer');
    return row;
  }

  private async requireActiveList(
    tx: Tx,
    id: string,
    listType: 'CUSTOMER_GROUP' | 'TERRITORY',
    label: string,
  ) {
    const row = await tx.masterListEntry.findUnique({ where: { id } });
    if (!row || row.listType !== listType) throw notFound(label);
    if (!row.isActive) throw conflict(`${label} "${row.name}" is disabled`);
    return row;
  }

  private async requireActiveTerms(tx: Tx, id: string) {
    const row = await tx.paymentTermsTemplate.findUnique({ where: { id } });
    if (!row) throw notFound('Payment terms');
    if (!row.isActive) throw conflict(`Payment terms "${row.name}" is disabled`);
    return row;
  }

  private enqueueCustomer(tx: Tx, companyId: string, customerId: string, actorId: string, ctx: RequestContext) {
    return this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType: CUSTOMER_ENTITY,
      entityId: customerId,
      operation: CUSTOMER_UPSERT,
      payload: {},
      coalesce: true,
      createdById: actorId,
      correlationId: ctx.correlationId,
    });
  }

  private enqueueBank(tx: Tx, companyId: string, bankAccountId: string, actorId: string, ctx: RequestContext) {
    return this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType: CUSTOMER_BANK_ENTITY,
      entityId: bankAccountId,
      operation: CUSTOMER_UPSERT,
      payload: {},
      coalesce: true,
      createdById: actorId,
      correlationId: ctx.correlationId,
    });
  }

  private async retry(entityType: string, entityId: string) {
    const jobs = await this.prisma.syncJob.findMany({
      where: { entityType, entityId, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
      select: { id: true },
    });
    if (!jobs.length) throw conflict('Nothing to retry: no failed sync for this record');
    for (const j of jobs) await this.worker.retry(j.id);
  }

  /** Accounting refuses a customer named like a customer group. */
  private async refuseGroupName(tx: Tx, name: string) {
    const group = await tx.masterListEntry.findFirst({
      where: { listType: 'CUSTOMER_GROUP', name: { equals: name, mode: 'insensitive' } },
    });
    if (group)
      throw conflict(`A customer group is already called "${group.name}". Use a different name.`);
  }

  private async write<T>(fn: (tx: Tx) => Promise<T>, duplicateMessage?: string): Promise<T> {
    try {
      return await this.prisma.$transaction(fn);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw conflict(duplicateMessage ?? 'Duplicate record');
      }
      throw e;
    }
  }
}

function serializeCustomer<T extends { creditLimit: Prisma.Decimal | null; tcsRate: Prisma.Decimal | null }>(c: T) {
  return {
    ...c,
    creditLimit: c.creditLimit === null ? null : Number(c.creditLimit),
    tcsRate: c.tcsRate === null ? null : Number(c.tcsRate),
  };
}

function notFound(what: string): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

function conflict(message: string): AppError {
  return new AppError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);
}

function invalid(message: string): AppError {
  return new AppError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST);
}

function invalidDetails(message: string, details: ErrorDetail[]): AppError {
  return new AppError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST, false, details);
}
