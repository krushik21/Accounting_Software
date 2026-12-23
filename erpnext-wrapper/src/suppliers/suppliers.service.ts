import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PartyLinksService, type LinkedRef } from '../parties/party-links.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { SupplierBankAccountDto, SupplierDto, TdsAccountDto } from './dto/suppliers.dto.js';

interface ErpSupplier {
  name: string;
  supplier_name?: string;
  supplier_type?: string;
  supplier_group?: string;
  country?: string;
  default_currency?: string;
  payment_terms?: string | null;
  gst_category?: string;
  gstin?: string | null;
  pan?: string | null;
  tax_withholding_category?: string | null;
  supplier_primary_address?: string | null;
  supplier_primary_contact?: string | null;
  disabled?: 0 | 1;
}

interface ErpTdsCategory {
  name: string;
  category_name?: string;
  rates?: {
    tax_withholding_rate?: number;
    single_threshold?: number;
    cumulative_threshold?: number;
    from_date?: string;
    to_date?: string;
  }[];
  accounts?: { company: string; account?: string | null }[];
}

interface ErpBankAccount {
  name: string;
  bank?: string;
  account_name?: string;
  bank_account_no?: string;
  branch_code?: string | null;
  is_default?: 0 | 1;
  disabled?: 0 | 1;
}

export interface TdsSectionView {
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
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
    private readonly partyLinks: PartyLinksService,
  ) {}

  /** REQ-SUP-007: list ERPNext's Tax Withholding Categories with their rates and thresholds. */
  async listTdsSections(
    tenantId: string,
  ): Promise<{ sections: TdsSectionView[]; payableAccount: string | null }> {
    const company = await this.company(tenantId);
    const [payable] = await this.erp.listDocs<{ name: string }>('Account', {
      filters: [
        ['company', '=', company],
        ['account_name', '=', 'TDS Payable'],
        ['is_group', '=', 0],
      ],
      fields: ['name'],
      limit: 1,
    });
    const rows = await this.erp.listDocs<{ name: string }>('Tax Withholding Category', {
      fields: ['name'],
      limit: 500,
      orderBy: 'name asc',
    });
    const sections: TdsSectionView[] = [];
    for (const r of rows) {
      const doc = await this.erp.getDoc<ErpTdsCategory>('Tax Withholding Category', r.name);
      if (!doc) continue;
      sections.push({
        name: doc.name,
        categoryName: doc.category_name ?? doc.name,
        rates: (doc.rates ?? []).map((x) => ({
          rate: Number(x.tax_withholding_rate ?? 0),
          singleThreshold: Number(x.single_threshold ?? 0),
          cumulativeThreshold: Number(x.cumulative_threshold ?? 0),
          fromDate: x.from_date ?? null,
          toDate: x.to_date ?? null,
        })),
      });
    }
    return { sections, payableAccount: payable?.name ?? null };
  }

  /** REQ-SUP-007: ensure the company's TDS payable ledger row exists on this Tax Withholding Category. */
  async linkTdsAccount(
    tenantId: string,
    sectionName: string,
    dto: TdsAccountDto,
  ): Promise<{ erpName: string }> {
    const company = await this.company(tenantId);
    const doc = await this.erp.getDoc<ErpTdsCategory>('Tax Withholding Category', sectionName);
    if (!doc)
      throw new WrapperError(
        ErrorCode.NOT_FOUND,
        `TDS section ${sectionName} not found in accounting`,
        HttpStatus.NOT_FOUND,
      );
    const rows = doc.accounts ?? [];
    const mine = rows.find((r) => r.company === company);
    if (mine?.account === dto.account) return { erpName: doc.name };
    const accounts = mine
      ? rows.map((r) => (r.company === company ? { ...r, account: dto.account } : r))
      : [...rows, { company, account: dto.account }];
    await this.erp.updateDoc('Tax Withholding Category', doc.name, { accounts });
    return { erpName: doc.name };
  }

  /** REQ-SUP-001..003, 011: idempotent upsert of Supplier + Addresses + Contacts. */
  async upsertSupplier(
    tenantId: string,
    dto: SupplierDto,
  ): Promise<{
    erpName: string;
    addresses: LinkedRef[];
    contacts: LinkedRef[];
  }> {
    await this.company(tenantId);
    const want: Record<string, unknown> = {
      supplier_name: dto.name,
      supplier_type: dto.supplierType,
      supplier_group: dto.supplierGroup,
      country: 'India',
      default_currency: 'INR',
      payment_terms: dto.paymentTerms ?? '',
      gst_category: dto.gstCategory,
      gstin: dto.gstin ?? '',
      pan: dto.pan ?? '',
      tax_withholding_category: dto.tdsCategory ?? '',
      disabled: dto.isActive ? 0 : 1,
    };

    let current = dto.erpName ? await this.erp.getDoc<ErpSupplier>('Supplier', dto.erpName) : null;
    if (!current) {
      const found = await this.erp.listDocs<{ name: string }>('Supplier', {
        filters: [['supplier_name', '=', dto.name]],
        limit: 1,
      });
      if (found[0]) current = await this.erp.getDoc<ErpSupplier>('Supplier', found[0].name);
    }

    let supplierName: string;
    if (!current) {
      const created = await this.erp.insertDoc<{ name: string }>('Supplier', want);
      supplierName = created.name;
    } else {
      supplierName = current.name;
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(want)) {
        const cur = (current as unknown as Record<string, unknown>)[k] ?? (typeof v === 'number' ? 0 : '');
        if (cur !== v) patch[k] = v;
      }
      if (Object.keys(patch).length) await this.erp.updateDoc('Supplier', supplierName, patch);
    }

    const links = await this.partyLinks.sync(
      'Supplier',
      supplierName,
      dto.gstCategory,
      dto.addresses,
      dto.contacts,
    );

    const primaryPatch: Record<string, unknown> = {};
    if ((current?.supplier_primary_address ?? null) !== links.primaryAddress)
      primaryPatch.supplier_primary_address = links.primaryAddress ?? '';
    if ((current?.supplier_primary_contact ?? null) !== links.primaryContact)
      primaryPatch.supplier_primary_contact = links.primaryContact ?? '';
    if (Object.keys(primaryPatch).length)
      await this.erp.updateDoc('Supplier', supplierName, primaryPatch);

    return {
      erpName: supplierName,
      addresses: links.addresses,
      contacts: links.contacts,
    };
  }

  /** REQ-SUP-004, 011: idempotent upsert of a Supplier's Bank Account in ERPNext. */
  async upsertBankAccount(
    tenantId: string,
    dto: SupplierBankAccountDto,
  ): Promise<{ erpBankAccount: string }> {
    await this.company(tenantId);
    if (!(await this.erp.getDoc('Bank', dto.bankName))) {
      await this.erp.insertDoc('Bank', { bank_name: dto.bankName });
    }
    const want = {
      account_name: dto.accountHolderName,
      bank: dto.bankName,
      bank_account_no: dto.accountNumber,
      branch_code: dto.ifsc,
      is_company_account: 0 as const,
      party_type: 'Supplier',
      party: dto.supplierErpName,
      is_default: dto.isDefault ? 1 : 0,
      disabled: dto.isActive ? 0 : 1,
    };
    const docName = dto.erpBankAccount ?? `${dto.accountHolderName} - ${dto.bankName}`;
    const existing = await this.erp.getDoc<ErpBankAccount>('Bank Account', docName);
    if (!existing) {
      const created = await this.erp.insertDoc<{ name: string }>('Bank Account', want);
      return { erpBankAccount: created.name };
    }
    const patch: Record<string, unknown> = {};
    if ((existing.bank_account_no ?? '') !== want.bank_account_no)
      patch.bank_account_no = want.bank_account_no;
    if ((existing.branch_code ?? '') !== want.branch_code) patch.branch_code = want.branch_code;
    if ((existing.is_default ?? 0) !== want.is_default) patch.is_default = want.is_default;
    if ((existing.disabled ?? 0) !== want.disabled) patch.disabled = want.disabled;
    if (Object.keys(patch).length) await this.erp.updateDoc('Bank Account', existing.name, patch);
    return { erpBankAccount: existing.name };
  }

  private async company(tenantId: string): Promise<string> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    return tenant.erpCompany;
  }
}
