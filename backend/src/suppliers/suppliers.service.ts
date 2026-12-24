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
  CreateSupplierBankAccountDto,
  CreateSupplierDto,
  ListSuppliersQuery,
  UpdateSupplierAddressDto,
  UpdateSupplierBankAccountDto,
  UpdateSupplierContactDto,
  UpdateSupplierDto,
} from './dto/suppliers.dto.js';
import {
  SUPPLIER_BANK_ENTITY,
  SUPPLIER_ENTITY,
  SUPPLIER_UPSERT,
  TDS_CATEGORY_ENTITY,
} from './suppliers-sync.handler.js';
import { selectedCompany } from '../common/company-context.js';
import { checkLowerDeductionCert } from '../common/tax/tax-rules.js';
import { DryRun, type SaveOptions } from '../common/dry-run.js';

type Tx = Prisma.TransactionClient;

const SUPPLIER_INCLUDE = {
  supplierGroup: { select: { id: true, name: true, erpName: true } },
  paymentTerms: { select: { id: true, name: true, creditDays: true, erpName: true } },
  tdsCategory: { select: { id: true, name: true, erpName: true } },
  addresses: { orderBy: [{ isActive: 'desc' as const }, { isPrimary: 'desc' as const }, { createdAt: 'asc' as const }] },
  contacts: { orderBy: [{ isActive: 'desc' as const }, { isPrimary: 'desc' as const }, { createdAt: 'asc' as const }] },
  bankAccounts: { orderBy: [{ isActive: 'desc' as const }, { isDefault: 'desc' as const }, { createdAt: 'asc' as const }] },
};

@Injectable()
export class SuppliersService {
  private readonly logger = new Logger(SuppliersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
  ) {}

  async list(q: ListSuppliersQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 50;
    const where: Prisma.SupplierWhereInput = {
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
      ...(q.supplierGroupId ? { supplierGroupId: q.supplierGroupId } : {}),
      ...(q.gstCategory ? { gstCategory: q.gstCategory } : {}),
      ...(q.tdsCategoryId ? { tdsCategoryId: q.tdsCategoryId } : {}),
      ...(q.msmeType ? { msmeType: q.msmeType } : {}),
      ...(q.active !== undefined ? { isActive: q.active === 'true' } : {}),
      ...(q.syncStatus ? { syncStatus: q.syncStatus as Prisma.EnumSyncStatusFilter } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.supplier.findMany({
        where,
        include: SUPPLIER_INCLUDE,
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return { suppliers: items.map(serializeSupplier), total, page, pageSize };
  }

  async get(id: string) {
    return serializeSupplier(await this.requireSupplier(this.prisma, id));
  }

  async create(actorId: string, dto: CreateSupplierDto, ctx: RequestContext, opts: SaveOptions = {}) {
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
    if (dto.tdsCategoryId && !pan)
      problems.push({ field: 'pan', issue: 'pan is required when a TDS section is set' });
    const msme = dto.msmeType ?? 'NONE';
    if (msme !== 'NONE' && !dto.udyamNo)
      problems.push({ field: 'udyamNo', issue: 'udyamNo is required when msmeType is not NONE' });
    if (msme === 'NONE' && dto.udyamNo)
      problems.push({ field: 'udyamNo', issue: 'udyamNo is only allowed when msmeType is not NONE' });
    problems.push(
      ...checkLowerDeductionCert(
        {
          certNo: dto.tdsLowerCertNo ?? null,
          rate: dto.tdsLowerRate ?? null,
          validFrom: dto.tdsLowerValidFrom ?? null,
          validTo: dto.tdsLowerValidTo ?? null,
        },
        !!dto.tdsCategoryId,
      ),
    );
    if (problems.length) throw invalidDetails('Invalid supplier details', problems);

    const created = await this.write(async (tx) => {
      await this.requireActiveGroup(tx, dto.supplierGroupId);
      if (dto.paymentTermsId) await this.requireActiveTerms(tx, dto.paymentTermsId);
      if (dto.tdsCategoryId) await this.requireActiveTds(tx, company.id, dto.tdsCategoryId);

      const code = await this.nextCode(tx, company.id);
      const supplier = await tx.supplier.create({
        data: {
          companyId: company.id,
          code,
          name: dto.name,
          supplierType: dto.supplierType,
          supplierGroupId: dto.supplierGroupId,
          gstCategory: dto.gstCategory,
          gstin: dto.gstin ?? null,
          pan,
          paymentTermsId: dto.paymentTermsId ?? null,
          tdsCategoryId: dto.tdsCategoryId ?? null,
          tdsCategoryType: dto.tdsCategoryId ? 'TDS_CATEGORY' : null,
          reverseCharge: !!dto.reverseCharge,
          msmeType: msme,
          udyamNo: dto.udyamNo ?? null,
          tdsLowerCertNo: dto.tdsLowerCertNo ?? null,
          tdsLowerRate: dto.tdsLowerRate ?? null,
          tdsLowerValidFrom: dto.tdsLowerValidFrom ? new Date(dto.tdsLowerValidFrom) : null,
          tdsLowerValidTo: dto.tdsLowerValidTo ? new Date(dto.tdsLowerValidTo) : null,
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
      if (dto.tdsCategoryId) await this.enqueueTds(tx, company.id, dto.tdsCategoryId, actorId, ctx);
      await this.enqueueSupplier(tx, company.id, supplier.id, actorId, ctx);
      if (opts.dryRun) throw new DryRun();
      return serializeSupplier(await this.requireSupplier(tx, supplier.id));
    }, 'A supplier with this name already exists');

    this.logger.log(`SUPPLIER_CREATED id=${created.id} code=${created.code} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`);
    this.worker.nudge();
    return created;
  }

  async update(actorId: string, id: string, dto: UpdateSupplierDto, ctx: RequestContext) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      const cur = await this.requireSupplier(tx, id);
      if (cur.isUsed) {
        const locked = (['supplierType', 'gstCategory', 'gstin', 'pan'] as const).filter(
          (f) => dto[f] !== undefined && dto[f] !== cur[f],
        );
        if (locked.length)
          throw conflict(`This supplier is already used on documents: ${locked.join(', ')} cannot change`);
      }

      const category = (dto.gstCategory ?? cur.gstCategory) as GstCategory;
      const gstin = dto.gstin !== undefined ? dto.gstin : cur.gstin;
      const rawPan = dto.pan !== undefined ? dto.pan : cur.pan;
      const gstProblems = checkPartyGst(category, gstin, rawPan);
      const pan = partyPan(gstin, rawPan);
      const tdsId = dto.tdsCategoryId !== undefined ? dto.tdsCategoryId : cur.tdsCategoryId;
      const msme = dto.msmeType ?? cur.msmeType;
      const udyamNo = dto.udyamNo !== undefined ? dto.udyamNo : cur.udyamNo;

      const problems: ErrorDetail[] = [...gstProblems];
      if (tdsId && !pan) problems.push({ field: 'pan', issue: 'pan is required when a TDS section is set' });
      if (msme !== 'NONE' && !udyamNo)
        problems.push({ field: 'udyamNo', issue: 'udyamNo is required when msmeType is not NONE' });
      if (msme === 'NONE' && udyamNo)
        problems.push({ field: 'udyamNo', issue: 'udyamNo is only allowed when msmeType is not NONE' });
      const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
      const pick = <T,>(v: T | undefined, cur: T) => (v !== undefined ? v : cur);
      const cert = {
        certNo: pick(dto.tdsLowerCertNo, cur.tdsLowerCertNo),
        rate: pick(dto.tdsLowerRate, cur.tdsLowerRate === null ? null : Number(cur.tdsLowerRate)),
        validFrom: pick(dto.tdsLowerValidFrom, iso(cur.tdsLowerValidFrom)),
        validTo: pick(dto.tdsLowerValidTo, iso(cur.tdsLowerValidTo)),
      };
      problems.push(...checkLowerDeductionCert(cert, !!tdsId));
      if (problems.length) throw invalidDetails('Invalid supplier details', problems);

      if (dto.supplierGroupId) await this.requireActiveGroup(tx, dto.supplierGroupId);
      if (dto.paymentTermsId) await this.requireActiveTerms(tx, dto.paymentTermsId);
      if (dto.tdsCategoryId) await this.requireActiveTds(tx, company.id, dto.tdsCategoryId);

      await tx.supplier.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.supplierType !== undefined ? { supplierType: dto.supplierType } : {}),
          ...(dto.supplierGroupId !== undefined ? { supplierGroupId: dto.supplierGroupId } : {}),
          ...(dto.gstCategory !== undefined ? { gstCategory: dto.gstCategory } : {}),
          ...(dto.gstin !== undefined ? { gstin } : {}),
          pan,
          ...(dto.paymentTermsId !== undefined ? { paymentTermsId: dto.paymentTermsId } : {}),
          ...(dto.tdsCategoryId !== undefined
            ? { tdsCategoryId: tdsId, tdsCategoryType: tdsId ? 'TDS_CATEGORY' : null }
            : {}),
          ...(dto.reverseCharge !== undefined ? { reverseCharge: dto.reverseCharge } : {}),
          msmeType: msme,
          udyamNo: msme === 'NONE' ? null : udyamNo,
          tdsLowerCertNo: cert.certNo,
          tdsLowerRate: cert.rate,
          tdsLowerValidFrom: cert.validFrom ? new Date(cert.validFrom) : null,
          tdsLowerValidTo: cert.validTo ? new Date(cert.validTo) : null,
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        },
      });
      if (tdsId) await this.enqueueTds(tx, company.id, tdsId, actorId, ctx);
      await this.enqueueSupplier(tx, company.id, id, actorId, ctx);
      return serializeSupplier(await this.requireSupplier(tx, id));
    }, 'A supplier with this name already exists');

    this.logger.log(`SUPPLIER_UPDATED id=${id} actor=${actorId} correlationId=${ctx.correlationId ?? '-'}`);
    this.worker.nudge();
    return updated;
  }

  async setActive(actorId: string, id: string, isActive: boolean, ctx: RequestContext) {
    const company = await this.readyCompany();
    const updated = await this.write(async (tx) => {
      await this.requireSupplier(tx, id);
      await tx.supplier.update({ where: { id }, data: { isActive } });
      await this.enqueueSupplier(tx, company.id, id, actorId, ctx);
      return this.requireSupplier(tx, id);
    });
    this.worker.nudge();
    return updated;
  }

  async retrySync(id: string) {
    await this.requireSupplier(this.prisma, id);
    await this.retry(SUPPLIER_ENTITY, id);
    return this.get(id);
  }

  // ---------------- addresses (REQ-SUP-002) ----------------

  async addAddress(actorId: string, supplierId: string, dto: AddressInput, ctx: RequestContext) {
    const company = await this.readyCompany();
    const result = await this.write(async (tx) => {
      const s = await this.requireSupplier(tx, supplierId);
      const next = [
        ...s.addresses.map((a) =>
          dto.isPrimary && a.addressType === dto.addressType && a.isActive
            ? { ...a, isPrimary: false }
            : a,
        ),
        { ...dto, isPrimary: !!dto.isPrimary, isActive: true },
      ];
      const probs = [
        ...checkAddress(dto, s.pan, 'address'),
        ...checkAddressSet(next),
      ];
      if (probs.length) throw invalidDetails('Invalid address', probs);

      if (dto.isPrimary) {
        await tx.supplierAddress.updateMany({
          where: { supplierId, addressType: dto.addressType, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      await tx.supplierAddress.create({
        data: {
          supplierId,
          addressType: dto.addressType,
          title: dto.addressTitle ?? s.name,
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
      await this.enqueueSupplier(tx, company.id, supplierId, actorId, ctx);
      return this.requireSupplier(tx, supplierId);
    });
    this.worker.nudge();
    return result;
  }

  async updateAddress(
    actorId: string,
    supplierId: string,
    addressId: string,
    dto: UpdateSupplierAddressDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const result = await this.write(async (tx) => {
      const s = await this.requireSupplier(tx, supplierId);
      const cur = s.addresses.find((a) => a.id === addressId);
      if (!cur) throw notFound('Supplier address');
      const merged = {
        addressType: dto.addressType ?? cur.addressType,
        stateCode: dto.stateCode ?? cur.stateCode,
        gstin: dto.gstin !== undefined ? dto.gstin : cur.gstin,
        isPrimary: dto.isPrimary ?? cur.isPrimary,
        isActive: dto.isActive ?? cur.isActive,
      };
      const next = s.addresses.map((a) => {
        if (a.id === addressId) return merged;
        if (merged.isPrimary && merged.isActive && a.addressType === merged.addressType && a.isActive)
          return { ...a, isPrimary: false };
        return a;
      });
      const probs = [
        ...checkAddress(merged, s.pan, 'address'),
        ...checkAddressSet(next),
      ];
      if (probs.length) throw invalidDetails('Invalid address', probs);

      if (merged.isPrimary && merged.isActive) {
        await tx.supplierAddress.updateMany({
          where: { supplierId, addressType: merged.addressType, isPrimary: true, id: { not: addressId } },
          data: { isPrimary: false },
        });
      }
      await tx.supplierAddress.update({
        where: { id: addressId },
        data: {
          ...(dto.addressType !== undefined ? { addressType: dto.addressType } : {}),
          ...(dto.addressTitle !== undefined ? { title: dto.addressTitle } : {}),
          ...(dto.line1 !== undefined ? { line1: dto.line1 } : {}),
          ...(dto.line2 !== undefined ? { line2: dto.line2 } : {}),
          ...(dto.city !== undefined ? { city: dto.city } : {}),
          ...(dto.stateCode !== undefined ? { stateCode: dto.stateCode } : {}),
          ...(dto.pincode !== undefined ? { pincode: dto.pincode } : {}),
          ...(dto.country !== undefined ? { country: dto.country } : {}),
          ...(dto.gstin !== undefined ? { gstin: dto.gstin } : {}),
          ...(dto.isPrimary !== undefined ? { isPrimary: dto.isPrimary } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.enqueueSupplier(tx, company.id, supplierId, actorId, ctx);
      return this.requireSupplier(tx, supplierId);
    });
    this.worker.nudge();
    return result;
  }

  // ---------------- contacts (REQ-SUP-003) ----------------

  async addContact(actorId: string, supplierId: string, dto: ContactInput, ctx: RequestContext) {
    const company = await this.readyCompany();
    const result = await this.write(async (tx) => {
      await this.requireSupplier(tx, supplierId);
      if (dto.isPrimary) {
        await tx.supplierContact.updateMany({
          where: { supplierId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      await tx.supplierContact.create({
        data: {
          supplierId,
          firstName: dto.firstName,
          lastName: dto.lastName ?? null,
          email: dto.email ?? null,
          mobile: dto.mobile ?? null,
          phone: dto.phone ?? null,
          isPrimary: !!dto.isPrimary,
        },
      });
      await this.enqueueSupplier(tx, company.id, supplierId, actorId, ctx);
      return this.requireSupplier(tx, supplierId);
    });
    this.worker.nudge();
    return result;
  }

  async updateContact(
    actorId: string,
    supplierId: string,
    contactId: string,
    dto: UpdateSupplierContactDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const result = await this.write(async (tx) => {
      const s = await this.requireSupplier(tx, supplierId);
      const cur = s.contacts.find((c) => c.id === contactId);
      if (!cur) throw notFound('Supplier contact');
      if (dto.isPrimary && (dto.isActive ?? cur.isActive)) {
        await tx.supplierContact.updateMany({
          where: { supplierId, isPrimary: true, id: { not: contactId } },
          data: { isPrimary: false },
        });
      }
      await tx.supplierContact.update({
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
      await this.enqueueSupplier(tx, company.id, supplierId, actorId, ctx);
      return this.requireSupplier(tx, supplierId);
    });
    this.worker.nudge();
    return result;
  }

  // ---------------- bank accounts (REQ-SUP-004) ----------------

  async listBankAccounts(supplierId: string) {
    await this.requireSupplier(this.prisma, supplierId);
    return this.prisma.supplierBankAccount.findMany({
      where: { supplierId },
      orderBy: [{ isActive: 'desc' }, { isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async addBankAccount(
    actorId: string,
    supplierId: string,
    dto: CreateSupplierBankAccountDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const row = await this.write(async (tx) => {
      await this.requireSupplier(tx, supplierId);
      const count = await tx.supplierBankAccount.count({ where: { supplierId, isActive: true } });
      const isDefault = count === 0 ? true : !!dto.isDefault;
      if (isDefault) {
        await tx.supplierBankAccount.updateMany({
          where: { supplierId, isDefault: true },
          data: { isDefault: false },
        });
      }
      const created = await tx.supplierBankAccount.create({
        data: {
          supplierId,
          bankName: dto.bankName,
          accountHolderName: dto.accountHolderName,
          accountNumber: dto.accountNumber,
          ifsc: dto.ifsc,
          branch: dto.branch ?? null,
          isDefault,
          createdById: actorId,
        },
      });
      await this.enqueueBank(tx, company.id, created.id, actorId, ctx);
      return tx.supplierBankAccount.findUniqueOrThrow({ where: { id: created.id } });
    }, 'A bank account with this account number already exists for this supplier');
    this.worker.nudge();
    return row;
  }

  async updateBankAccount(
    actorId: string,
    supplierId: string,
    bankAccountId: string,
    dto: UpdateSupplierBankAccountDto,
    ctx: RequestContext,
  ) {
    const company = await this.readyCompany();
    const row = await this.write(async (tx) => {
      await this.requireSupplier(tx, supplierId);
      const cur = await tx.supplierBankAccount.findUnique({ where: { id: bankAccountId } });
      if (!cur || cur.supplierId !== supplierId) throw notFound('Supplier bank account');
      if (dto.isDefault === false && cur.isDefault)
        throw conflict('Make another bank account the default instead');
      if (dto.isActive === false && (dto.isDefault || cur.isDefault))
        throw conflict('The default bank account cannot be disabled: make another account default first');
      if (dto.isDefault && (dto.isActive === false || (!cur.isActive && dto.isActive !== true)))
        throw conflict('A disabled bank account cannot be the default');

      if (dto.isDefault && !cur.isDefault) {
        await tx.supplierBankAccount.updateMany({
          where: { supplierId, isDefault: true, id: { not: bankAccountId } },
          data: { isDefault: false },
        });
      }
      await tx.supplierBankAccount.update({
        where: { id: bankAccountId },
        data: {
          ...(dto.bankName !== undefined ? { bankName: dto.bankName } : {}),
          ...(dto.accountHolderName !== undefined ? { accountHolderName: dto.accountHolderName } : {}),
          ...(dto.accountNumber !== undefined ? { accountNumber: dto.accountNumber } : {}),
          ...(dto.ifsc !== undefined ? { ifsc: dto.ifsc } : {}),
          ...(dto.branch !== undefined ? { branch: dto.branch } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.enqueueBank(tx, company.id, bankAccountId, actorId, ctx);
      return tx.supplierBankAccount.findUniqueOrThrow({ where: { id: bankAccountId } });
    }, 'A bank account with this account number already exists for this supplier');
    this.worker.nudge();
    return row;
  }

  async retryBankAccount(supplierId: string, bankAccountId: string) {
    await this.requireSupplier(this.prisma, supplierId);
    const b = await this.prisma.supplierBankAccount.findUnique({ where: { id: bankAccountId } });
    if (!b || b.supplierId !== supplierId) throw notFound('Supplier bank account');
    await this.retry(SUPPLIER_BANK_ENTITY, bankAccountId);
    return this.prisma.supplierBankAccount.findUniqueOrThrow({ where: { id: bankAccountId } });
  }

  // ---------------- helpers ----------------

  private async nextCode(tx: Tx, companyId: string): Promise<string> {
    const rows = await tx.supplier.findMany({
      where: { companyId, code: { startsWith: 'SUPP-' } },
      select: { code: true },
    });
    const max = rows.reduce((m, r) => {
      const n = Number(r.code.slice(5));
      return Number.isInteger(n) && n > m ? n : m;
    }, 0);
    return `SUPP-${String(max + 1).padStart(4, '0')}`;
  }

  private async enqueueTds(
    tx: Tx,
    companyId: string,
    tdsId: string,
    actorId: string,
    ctx: RequestContext,
  ) {
    await this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType: TDS_CATEGORY_ENTITY,
      entityId: tdsId,
      operation: SUPPLIER_UPSERT,
      payload: { tdsCategoryId: tdsId },
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
  }

  private async enqueueSupplier(
    tx: Tx,
    companyId: string,
    supplierId: string,
    actorId: string,
    ctx: RequestContext,
  ) {
    await this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType: SUPPLIER_ENTITY,
      entityId: supplierId,
      operation: SUPPLIER_UPSERT,
      payload: { supplierId },
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    const s = await headStatus(tx, SUPPLIER_ENTITY, supplierId);
    await tx.supplier.update({ where: { id: supplierId }, data: s });
  }

  private async enqueueBank(
    tx: Tx,
    companyId: string,
    bankId: string,
    actorId: string,
    ctx: RequestContext,
  ) {
    await this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType: SUPPLIER_BANK_ENTITY,
      entityId: bankId,
      operation: SUPPLIER_UPSERT,
      payload: { bankAccountId: bankId },
      correlationId: ctx.correlationId,
      createdById: actorId,
      coalesce: true,
    });
    const s = await headStatus(tx, SUPPLIER_BANK_ENTITY, bankId);
    await tx.supplierBankAccount.update({ where: { id: bankId }, data: s });
  }

  private async requireActiveGroup(tx: Tx, id: string) {
    const e = await tx.masterListEntry.findUnique({ where: { id } });
    if (!e || e.listType !== 'SUPPLIER_GROUP') throw invalid('supplierGroupId', 'no such supplier group');
    if (!e.isActive) throw invalid('supplierGroupId', `"${e.name}" is disabled`);
  }

  private async requireActiveTerms(tx: Tx, id: string) {
    const t = await tx.paymentTermsTemplate.findUnique({ where: { id } });
    if (!t) throw invalid('paymentTermsId', 'no such payment terms template');
    if (!t.isActive) throw invalid('paymentTermsId', `"${t.name}" is disabled`);
  }

  private async requireActiveTds(tx: Tx, companyId: string, id: string) {
    const e = await tx.masterListEntry.findUnique({ where: { id } });
    if (!e || e.listType !== 'TDS_CATEGORY') throw invalid('tdsCategoryId', 'no such TDS section');
    if (!e.isActive) throw invalid('tdsCategoryId', `"${e.name}" is disabled`);
    const settings = await tx.companySettings.findUnique({ where: { companyId } });
    if (!settings?.tdsPayableLedger)
      throw conflict('TDS payable ledger is not set: configure it via PUT /api/tds-sections/ledger first');
  }

  private async requireSupplier(db: Tx | PrismaService, id: string) {
    const s = await db.supplier.findUnique({ where: { id }, include: SUPPLIER_INCLUDE });
    if (!s) throw notFound('Supplier');
    return s;
  }

  private async readyCompany(): Promise<Company> {
    const company = await selectedCompany(this.prisma);
    if (!company) throw notFound('Company (none set up yet)');
    if (!company.accountingReadyAt)
      throw conflict('The company is not ready in accounting yet: wait for its sync to succeed');
    return company;
  }

  private async write<T>(fn: (tx: Tx) => Promise<T>, duplicateMessage = 'Already exists'): Promise<T> {
    try {
      return await this.prisma.$transaction(fn, { timeout: 30_000 });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new AppError(ErrorCode.DUPLICATE, duplicateMessage, HttpStatus.CONFLICT);
      throw e;
    }
  }

  private async retry(entityType: string, entityId: string) {
    const jobs = await this.prisma.syncJob.findMany({
      where: { entityType, entityId, status: { in: ['FAILED', 'RETRY_REQUIRED'] } },
      orderBy: { createdAt: 'asc' },
    });
    if (!jobs.length) throw conflict('Nothing to retry: no failed sync for this record');
    for (const j of jobs) await this.worker.retry(j.id);
  }
}

async function headStatus(tx: Tx, entityType: string, entityId: string) {
  const head = await tx.syncJob.findFirst({
    where: { entityType, entityId, status: { not: 'SUCCESS' } },
    orderBy: { createdAt: 'asc' },
  });
  return { syncStatus: head?.status ?? 'PENDING', syncError: head?.lastError ?? null } as const;
}

function conflict(message: string): AppError {
  return new AppError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);
}

function notFound(what: string): AppError {
  return new AppError(ErrorCode.NOT_FOUND, `${what} not found`, HttpStatus.NOT_FOUND);
}

function invalid(field: string, issue: string): AppError {
  return invalidDetails(`Invalid ${field}`, [{ field, issue }]);
}

function invalidDetails(message: string, details: ErrorDetail[]): AppError {
  return new AppError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST, false, details);
}

/** Decimal columns go out as plain numbers. */
function serializeSupplier<T extends { tdsLowerRate: Prisma.Decimal | null }>(s: T) {
  return { ...s, tdsLowerRate: s.tdsLowerRate === null ? null : Number(s.tdsLowerRate) };
}
