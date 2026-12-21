import { Injectable } from '@nestjs/common';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PartyLinksService, type LinkedRef } from '../parties/party-links.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import type { CustomerBankAccountDto, CustomerDto } from './dto/customers.dto.js';

interface ErpCustomer {
  name: string;
  customer_name?: string;
  customer_type?: string;
  customer_group?: string;
  territory?: string;
  default_currency?: string;
  payment_terms?: string | null;
  gst_category?: string;
  gstin?: string | null;
  pan?: string | null;
  credit_limits?: { company: string; credit_limit?: number }[];
  customer_primary_address?: string | null;
  customer_primary_contact?: string | null;
  disabled?: 0 | 1;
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

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
    private readonly partyLinks: PartyLinksService,
  ) {}

  /** REQ-CUS-001..008: idempotent upsert of a Customer with credit limit, addresses, and contacts. */
  async upsertCustomer(
    tenantId: string,
    dto: CustomerDto,
  ): Promise<{ erpName: string; addresses: LinkedRef[]; contacts: LinkedRef[] }> {
    const company = await this.company(tenantId);
    const want: Record<string, unknown> = {
      customer_name: dto.name,
      customer_type: dto.customerType,
      customer_group: dto.customerGroup,
      territory: dto.territory,
      default_currency: 'INR',
      payment_terms: dto.paymentTerms ?? '',
      gst_category: dto.gstCategory,
      gstin: dto.gstin ?? '',
      pan: dto.pan ?? '',
      disabled: dto.isActive ? 0 : 1,
    };

    let current = dto.erpName ? await this.erp.getDoc<ErpCustomer>('Customer', dto.erpName) : null;
    if (!current) {
      const found = await this.erp.listDocs<{ name: string }>('Customer', {
        filters: [['customer_name', '=', dto.name]],
        limit: 1,
      });
      if (found[0]) current = await this.erp.getDoc<ErpCustomer>('Customer', found[0].name);
    }

    const wantCredit =
      dto.creditLimit !== undefined && dto.creditLimit !== null
        ? [{ company, credit_limit: dto.creditLimit }]
        : [];

    let customerName: string;
    if (!current) {
      const created = await this.erp.insertDoc<{ name: string }>('Customer', {
        ...want,
        ...(wantCredit.length ? { credit_limits: wantCredit } : {}),
      });
      customerName = created.name;
    } else {
      customerName = current.name;
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(want)) {
        const cur = (current as unknown as Record<string, unknown>)[k] ?? (typeof v === 'number' ? 0 : '');
        if (cur !== v) patch[k] = v;
      }
      const curLimits = current.credit_limits ?? [];
      const curRow = curLimits.find((r) => r.company === company);
      const curVal = curRow ? Number(curRow.credit_limit ?? 0) : null;
      const wantVal = dto.creditLimit ?? null;
      if (curVal !== wantVal) {
        const others = curLimits.filter((r) => r.company !== company);
        patch.credit_limits = wantVal !== null ? [...others, { company, credit_limit: wantVal }] : others;
      }
      if (Object.keys(patch).length) await this.erp.updateDoc('Customer', customerName, patch);
    }

    const links = await this.partyLinks.sync(
      'Customer',
      customerName,
      dto.gstCategory,
      dto.addresses,
      dto.contacts,
    );

    const primaryPatch: Record<string, unknown> = {};
    if ((current?.customer_primary_address ?? null) !== links.primaryAddress)
      primaryPatch.customer_primary_address = links.primaryAddress ?? '';
    if ((current?.customer_primary_contact ?? null) !== links.primaryContact)
      primaryPatch.customer_primary_contact = links.primaryContact ?? '';
    if (Object.keys(primaryPatch).length)
      await this.erp.updateDoc('Customer', customerName, primaryPatch);

    return {
      erpName: customerName,
      addresses: links.addresses,
      contacts: links.contacts,
    };
  }

  /** REQ-CUS-004, 008: idempotent upsert of a Customer's Bank Account in ERPNext. */
  async upsertBankAccount(
    tenantId: string,
    dto: CustomerBankAccountDto,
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
      party_type: 'Customer',
      party: dto.customerErpName,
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
