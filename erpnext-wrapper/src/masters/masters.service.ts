import { Injectable } from '@nestjs/common';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import { HttpStatus } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import type {
  BankAccountDto,
  ListEntryDto,
  PaymentTermsDto,
  SettingsDto,
  UploadPrintFileDto,
} from './dto/masters.dto.js';

interface ErpCompany {
  name: string;
  abbr: string;
  default_bank_account?: string | null;
  payment_terms?: string | null;
  enable_perpetual_inventory?: 0 | 1;
  [field: string]: unknown;
}
interface ErpAccount {
  name: string;
  disabled?: 0 | 1;
}
interface ErpBankAccount {
  name: string;
  bank_account_no?: string | null;
  branch_code?: string | null;
  is_default?: 0 | 1;
  disabled?: 0 | 1;
}
interface ErpPaymentTerm {
  name: string;
  credit_days?: number;
}
interface ErpTermsTemplate {
  name: string;
  terms?: { payment_term: string; credit_days?: number; invoice_portion?: number }[];
}
interface ErpModeOfPayment {
  name: string;
  accounts?: { company: string; default_account?: string | null }[];
}

export interface ReadinessItem {
  key: string;
  label: string;
  ok: boolean;
  detail?: string;
}

const DUE_AFTER_INVOICE = 'Day(s) after invoice date';
/** Default ledgers the company needs before invoices and payments can post. */
const DEFAULT_LEDGERS: Record<string, string> = {
  default_receivable_account: 'Debtors (receivable)',
  default_payable_account: 'Creditors (payable)',
  default_income_account: 'Income',
  default_expense_account: 'Expense',
  default_cash_account: 'Cash',
  round_off_account: 'Round off',
  cost_center: 'Cost center',
};
/** REQ-MST-003: the payment modes we use, with their ERPNext type. Bank Transfer and UPI are created if missing. */
const PAYMENT_MODES: Record<string, 'Cash' | 'Bank'> = {
  Cash: 'Cash',
  'Bank Transfer': 'Bank',
  Cheque: 'Bank',
  UPI: 'Bank',
};
/** REQ-MST-005: our list type → ERPNext doctype, name field, parent field and root. */
const LISTS: Record<
  string,
  { doctype: string; nameField: string; parentField?: string; root?: string }
> = {
  CUSTOMER_GROUP: {
    doctype: 'Customer Group',
    nameField: 'customer_group_name',
    parentField: 'parent_customer_group',
    root: 'All Customer Groups',
  },
  SUPPLIER_GROUP: {
    doctype: 'Supplier Group',
    nameField: 'supplier_group_name',
    parentField: 'parent_supplier_group',
    root: 'All Supplier Groups',
  },
  ITEM_GROUP: {
    doctype: 'Item Group',
    nameField: 'item_group_name',
    parentField: 'parent_item_group',
    root: 'All Item Groups',
  },
  TERRITORY: {
    doctype: 'Territory',
    nameField: 'territory_name',
    parentField: 'parent_territory',
    root: 'All Territories',
  },
  UOM: { doctype: 'UOM', nameField: 'uom_name' },
};

/**
 * Default masters in ERPNext (REQ-MST-001, 002, 004). Each call receives the full state of one record
 * and makes ERPNext match it, checking before it creates, so a retry never creates anything twice.
 */
@Injectable()
export class MastersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  /** Bank → its own ledger under the company's bank group → company Bank Account (+ company default). */
  async upsertBankAccount(
    tenantId: string,
    dto: BankAccountDto,
  ): Promise<{ erpLedger: string; erpBankAccount: string }> {
    const company = await this.company(tenantId);

    if (!(await this.erp.getDoc('Bank', dto.bankName)))
      await this.erp.insertDoc('Bank', { bank_name: dto.bankName });

    const ledgerName = `${dto.accountName} - ${company.abbr}`;
    const bankAccountName = `${dto.accountName} - ${dto.bankName}`;
    // REQ-MST-002 (owner rule 2026-12-15): name fields may change while the account is unused;
    // rename the existing ERPNext records instead of creating new ones.
    if (
      dto.erpLedger &&
      dto.erpLedger !== ledgerName &&
      (await this.erp.getDoc('Account', dto.erpLedger))
    )
      await this.erp.renameAccount(dto.erpLedger, dto.accountName);
    if (
      dto.erpBankAccount &&
      dto.erpBankAccount !== bankAccountName &&
      (await this.erp.getDoc('Bank Account', dto.erpBankAccount))
    ) {
      await this.erp.renameDoc('Bank Account', dto.erpBankAccount, bankAccountName);
      await this.erp.updateDoc('Bank Account', bankAccountName, {
        account_name: dto.accountName,
        bank: dto.bankName,
        account: ledgerName,
      });
    }
    const ledger = await this.erp.getDoc<ErpAccount>('Account', ledgerName);
    if (!ledger) {
      await this.erp.insertDoc('Account', {
        account_name: dto.accountName,
        company: company.name,
        parent_account: await this.bankGroup(company),
        account_type: 'Bank',
        account_currency: 'INR',
        is_group: 0,
        disabled: dto.isActive ? 0 : 1,
      });
    } else if (!!ledger.disabled === dto.isActive) {
      await this.erp.updateDoc('Account', ledgerName, { disabled: dto.isActive ? 0 : 1 });
    }

    const isDefault = dto.isDefault && dto.isActive;
    if (isDefault) {
      // Only one company bank account is the default in ERPNext too.
      const others = await this.erp.listDocs<{ name: string }>('Bank Account', {
        filters: [
          ['company', '=', company.name],
          ['is_company_account', '=', 1],
          ['is_default', '=', 1],
        ],
        limit: 50,
      });
      for (const o of others)
        if (o.name !== bankAccountName)
          await this.erp.updateDoc('Bank Account', o.name, { is_default: 0 });
    }

    const want = {
      bank_account_no: dto.accountNumber,
      branch_code: dto.ifsc,
      is_default: isDefault ? 1 : 0,
      disabled: dto.isActive ? 0 : 1,
    };
    const existing = await this.erp.getDoc<ErpBankAccount>('Bank Account', bankAccountName);
    if (!existing) {
      await this.erp.insertDoc('Bank Account', {
        account_name: dto.accountName,
        bank: dto.bankName,
        account: ledgerName,
        company: company.name,
        is_company_account: 1,
        ...want,
      });
    } else if (
      existing.bank_account_no !== want.bank_account_no ||
      existing.branch_code !== want.branch_code ||
      (existing.is_default ?? 0) !== want.is_default ||
      (existing.disabled ?? 0) !== want.disabled
    ) {
      await this.erp.updateDoc('Bank Account', bankAccountName, want);
    }

    if (isDefault && company.default_bank_account !== ledgerName)
      await this.erp.updateDoc('Company', company.name, { default_bank_account: ledgerName });

    return { erpLedger: ledgerName, erpBankAccount: bankAccountName };
  }

  /** Payment Term (100% after N days) + Payment Terms Template of the same name (+ company default). */
  async upsertPaymentTerms(tenantId: string, dto: PaymentTermsDto): Promise<{ erpName: string }> {
    const company = await this.company(tenantId);
    const row = {
      payment_term: dto.name,
      invoice_portion: 100,
      due_date_based_on: DUE_AFTER_INVOICE,
      credit_days: dto.creditDays,
    };

    const term = await this.erp.getDoc<ErpPaymentTerm>('Payment Term', dto.name);
    if (!term) {
      await this.erp.insertDoc('Payment Term', {
        payment_term_name: dto.name,
        invoice_portion: 100,
        due_date_based_on: DUE_AFTER_INVOICE,
        credit_days: dto.creditDays,
      });
    } else if (term.credit_days !== dto.creditDays) {
      await this.erp.updateDoc('Payment Term', dto.name, { credit_days: dto.creditDays });
    }

    const template = await this.erp.getDoc<ErpTermsTemplate>('Payment Terms Template', dto.name);
    if (!template) {
      await this.erp.insertDoc('Payment Terms Template', { template_name: dto.name, terms: [row] });
    } else {
      const rows = template.terms ?? [];
      if (
        rows.length !== 1 ||
        rows[0].payment_term !== dto.name ||
        rows[0].credit_days !== dto.creditDays
      )
        await this.erp.updateDoc('Payment Terms Template', dto.name, { terms: [row] });
    }

    const isDefault = dto.isDefault && dto.isActive;
    if (isDefault && company.payment_terms !== dto.name)
      await this.erp.updateDoc('Company', company.name, { payment_terms: dto.name });
    else if (!isDefault && company.payment_terms === dto.name)
      await this.erp.updateDoc('Company', company.name, { payment_terms: '' });

    return { erpName: dto.name };
  }

  /** REQ-MST-005: ERPNext's existing leaf groups, territories and enabled units, for a one-time import. */
  async listDefaults(
    tenantId: string,
  ): Promise<Record<string, { name: string; wholeNumberOnly?: boolean }[]>> {
    await this.company(tenantId);
    const out: Record<string, { name: string; wholeNumberOnly?: boolean }[]> = {};
    for (const [type, l] of Object.entries(LISTS)) {
      if (type === 'UOM') {
        const rows = await this.erp.listDocs<{ name: string; must_be_whole_number?: 0 | 1 }>(
          'UOM',
          {
            filters: [['enabled', '=', 1]],
            fields: ['name', 'must_be_whole_number'],
            limit: 1000,
          },
        );
        out[type] = rows.map((r) => ({ name: r.name, wholeNumberOnly: !!r.must_be_whole_number }));
      } else {
        const rows = await this.erp.listDocs<{ name: string }>(l.doctype, {
          filters: [['is_group', '=', 0]],
          limit: 1000,
        });
        out[type] = rows.map((r) => ({ name: r.name }));
      }
    }
    return out;
  }

  /** REQ-MST-005: one group / territory / unit, made to match (check before create). */
  async upsertListEntry(
    tenantId: string,
    type: string,
    dto: ListEntryDto,
  ): Promise<{ erpName: string }> {
    await this.company(tenantId);
    const l = LISTS[type];
    if (!l)
      throw new WrapperError(
        ErrorCode.VALIDATION_FAILED,
        `List type ${type} is not kept in accounting`,
        HttpStatus.BAD_REQUEST,
      );
    const existing = await this.erp.getDoc<Record<string, unknown>>(l.doctype, dto.name);
    if (type === 'UOM') {
      const want = {
        must_be_whole_number: dto.wholeNumberOnly ? 1 : 0,
        enabled: dto.isActive ? 1 : 0,
      };
      if (!existing) await this.erp.insertDoc('UOM', { uom_name: dto.name, ...want });
      else if (
        (existing.must_be_whole_number ?? 0) !== want.must_be_whole_number ||
        (existing.enabled ?? 1) !== want.enabled
      )
        await this.erp.updateDoc('UOM', dto.name, want);
    } else if (!existing) {
      // Groups and territories have no "disabled" flag in ERPNext: inactive ones are simply not offered by our app.
      await this.erp.insertDoc(l.doctype, {
        [l.nameField]: dto.name,
        [l.parentField!]: dto.parentName || l.root,
        is_group: 0,
      });
    }
    return { erpName: dto.name };
  }

  /** REQ-MST-008: upload a logo or signature image to ERPNext's File store attached to Company. */
  async uploadPrintFile(tenantId: string, dto: UploadPrintFileDto): Promise<{ fileUrl: string }> {
    const company = await this.company(tenantId);
    const fileUrl = await this.erp.uploadFile({
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      contentBase64: dto.contentBase64,
      doctype: 'Company',
      docname: company.name,
    });
    return { fileUrl };
  }

  /**
   * REQ-MST-003, 005, 006, 007, 008: payment modes, sales defaults, business rules, T&C, and print details.
   * Only fields that are set are applied; retries are idempotent.
   */
  async applySettings(tenantId: string, dto: SettingsDto): Promise<{ applied: true }> {
    const company = await this.company(tenantId);
    const ledgers: Record<string, string | null | undefined> = {
      Cash: (company.default_cash_account as string | null) ?? null,
      'Bank Transfer': dto.paymentModes?.bankTransfer,
      Cheque: dto.paymentModes?.cheque,
      UPI: dto.paymentModes?.upi,
    };
    for (const [mode, ledger] of Object.entries(ledgers)) {
      if (!ledger) continue;
      await this.linkPaymentMode(company.name, mode, PAYMENT_MODES[mode], ledger);
    }

    const sd = dto.salesDefaults ?? {};
    const rules = dto.businessRules ?? {};
    await this.applySellingAndBuying(sd, rules);
    await this.applyAccountsAndGstRules(rules);

    const companyPatch: Record<string, unknown> = {};
    if (rules.perpetualInventoryOff !== false && company.enable_perpetual_inventory !== 0) {
      companyPatch.enable_perpetual_inventory = 0;
    }

    if (dto.termsAndConditions !== undefined) {
      const termsName = await this.upsertTerms(company.abbr, dto.termsAndConditions);
      if ((company.default_selling_terms ?? null) !== termsName)
        companyPatch.default_selling_terms = termsName;
      if ((company.default_buying_terms ?? null) !== termsName)
        companyPatch.default_buying_terms = termsName;
    }

    if (dto.printDetails) {
      const pd = dto.printDetails;
      if (pd.logoFile !== undefined && (company.company_logo ?? null) !== pd.logoFile)
        companyPatch.company_logo = pd.logoFile;
      if (pd.signatureEnabled !== undefined) {
        const wantSig = pd.signatureEnabled ? 1 : 0;
        if ((company.show_physical_signature ?? 0) !== wantSig)
          companyPatch.show_physical_signature = wantSig;
      }
      if (pd.msmeUdyamNo !== undefined || pd.lutNo !== undefined) {
        const regRows = [
          ...(pd.msmeUdyamNo
            ? [{ print_label: 'MSME / Udyam No', print_value: pd.msmeUdyamNo }]
            : []),
          ...(pd.lutNo ? [{ print_label: 'LUT No', print_value: pd.lutNo }] : []),
        ];
        if (printKey(company.registration_details_for_printing) !== printKey(regRows))
          companyPatch.registration_details_for_printing = regRows;
      }
      if (pd.bankDetails !== undefined) {
        const b = pd.bankDetails;
        const bankRows = b
          ? [
              { print_label: 'Bank Name', print_value: b.bankName },
              { print_label: 'Account Name', print_value: b.accountName },
              { print_label: 'Account Number', print_value: b.accountNumber },
              { print_label: 'IFSC', print_value: b.ifsc },
              ...(b.branch ? [{ print_label: 'Branch', print_value: b.branch }] : []),
            ]
          : [];
        if (printKey(company.bank_details_for_printing) !== printKey(bankRows))
          companyPatch.bank_details_for_printing = bankRows;
      }
    }

    if (Object.keys(companyPatch).length)
      await this.erp.updateDoc('Company', company.name, companyPatch);
    return { applied: true };
  }

  private async applySellingAndBuying(
    sd: NonNullable<SettingsDto['salesDefaults']>,
    rules: NonNullable<SettingsDto['businessRules']>,
  ) {
    if (sd.customerGroup || sd.territory || rules.soRequiredForSalesInvoice !== undefined) {
      const selling = await this.erp.getDoc<{
        customer_group?: string | null;
        territory?: string | null;
        so_required?: string | null;
      }>('Selling Settings', 'Selling Settings');
      const patch: Record<string, string> = {};
      if (sd.customerGroup && selling?.customer_group !== sd.customerGroup)
        patch.customer_group = sd.customerGroup;
      if (sd.territory && selling?.territory !== sd.territory) patch.territory = sd.territory;
      if (rules.soRequiredForSalesInvoice !== undefined && rules.soRequiredForSalesInvoice !== null) {
        const want = rules.soRequiredForSalesInvoice ? 'Yes' : 'No';
        if (selling?.so_required !== want) patch.so_required = want;
      }
      if (Object.keys(patch).length)
        await this.erp.updateDoc('Selling Settings', 'Selling Settings', patch);
    }

    if (rules.poRequiredForPurchaseInvoice !== undefined && rules.poRequiredForPurchaseInvoice !== null) {
      const buying = await this.erp.getDoc<{ po_required?: string | null }>(
        'Buying Settings',
        'Buying Settings',
      );
      const want = rules.poRequiredForPurchaseInvoice ? 'Yes' : 'No';
      if (buying?.po_required !== want)
        await this.erp.updateDoc('Buying Settings', 'Buying Settings', { po_required: want });
    }
  }

  private async applyAccountsAndGstRules(rules: NonNullable<SettingsDto['businessRules']>) {
    if (rules.supplierBillNoUnique !== undefined && rules.supplierBillNoUnique !== null) {
      const accounts = await this.erp.getDoc<{ check_supplier_invoice_uniqueness?: 0 | 1 }>(
        'Accounts Settings',
        'Accounts Settings',
      );
      const want = rules.supplierBillNoUnique ? 1 : 0;
      if ((accounts?.check_supplier_invoice_uniqueness ?? 0) !== want)
        await this.erp.updateDoc('Accounts Settings', 'Accounts Settings', {
          check_supplier_invoice_uniqueness: want,
        });
    }

    if (
      (rules.supplierBillNoUnique !== undefined && rules.supplierBillNoUnique !== null) ||
      (rules.gstRoundOffPerComponent !== undefined && rules.gstRoundOffPerComponent !== null)
    ) {
      const gst = await this.erp.getDoc<{
        require_supplier_invoice_no?: 0 | 1;
        round_off_gst_values?: 0 | 1;
      }>('GST Settings', 'GST Settings');
      const patch: Record<string, 0 | 1> = {};
      if (rules.supplierBillNoUnique !== undefined && rules.supplierBillNoUnique !== null) {
        const want = rules.supplierBillNoUnique ? 1 : 0;
        if ((gst?.require_supplier_invoice_no ?? 0) !== want)
          patch.require_supplier_invoice_no = want;
      }
      if (rules.gstRoundOffPerComponent !== undefined && rules.gstRoundOffPerComponent !== null) {
        const want = rules.gstRoundOffPerComponent ? 1 : 0;
        if ((gst?.round_off_gst_values ?? 0) !== want) patch.round_off_gst_values = want;
      }
      if (Object.keys(patch).length) await this.erp.updateDoc('GST Settings', 'GST Settings', patch);
    }
  }

  private async upsertTerms(abbr: string, terms: string | null): Promise<string | null> {
    const text = terms?.trim() ?? '';
    if (!text) return null;
    const title = `Standard Terms - ${abbr}`;
    const existing = await this.erp.getDoc<{
      name: string;
      terms?: string;
      selling?: 0 | 1;
      buying?: 0 | 1;
      disabled?: 0 | 1;
    }>('Terms and Conditions', title);
    const want = { terms: text, selling: 1 as const, buying: 1 as const, disabled: 0 as const };
    if (!existing) {
      await this.erp.insertDoc('Terms and Conditions', { title, ...want });
      return title;
    }
    if (
      existing.terms !== want.terms ||
      existing.selling !== 1 ||
      existing.buying !== 1 ||
      existing.disabled !== 0
    ) {
      await this.erp.updateDoc('Terms and Conditions', title, want);
    }
    return title;
  }

  private async linkPaymentMode(
    company: string,
    mode: string,
    type: 'Cash' | 'Bank',
    ledger: string,
  ) {
    const doc = await this.erp.getDoc<ErpModeOfPayment & { enabled?: 0 | 1 }>(
      'Mode of Payment',
      mode,
    );
    if (!doc) {
      await this.erp.insertDoc('Mode of Payment', {
        mode_of_payment: mode,
        type,
        enabled: 1,
        accounts: [{ company, default_account: ledger }],
      });
      return;
    }
    const rows = doc.accounts ?? [];
    const mine = rows.find((r) => r.company === company);
    if (mine?.default_account === ledger && doc.enabled !== 0) return;
    const accounts = mine
      ? rows.map((r) => (r.company === company ? { ...r, default_account: ledger } : r))
      : [...rows, { company, default_account: ledger }];
    await this.erp.updateDoc('Mode of Payment', mode, { accounts, enabled: 1 });
  }

  /** REQ-MST-001: what ERPNext still lacks for this company before the first invoice. */
  async readiness(tenantId: string): Promise<{ items: ReadinessItem[] }> {
    const company = await this.company(tenantId);
    const items: ReadinessItem[] = [];

    items.push({
      key: 'bank_account',
      label: 'Default company bank account',
      ok: !!company.default_bank_account,
      detail: company.default_bank_account ?? 'Add a bank account',
    });

    const modes: string[] = [];
    for (const m of Object.keys(PAYMENT_MODES)) {
      const doc = await this.erp.getDoc<ErpModeOfPayment>('Mode of Payment', m);
      const linked = doc?.accounts?.some((a) => a.company === company.name && !!a.default_account);
      if (!linked) modes.push(doc ? `${m} has no ledger` : `${m} missing`);
    }
    items.push({
      key: 'payment_modes',
      label: 'Payment modes linked to ledgers',
      ok: modes.length === 0,
      detail: modes.length ? modes.join('; ') : undefined,
    });

    items.push({
      key: 'payment_terms',
      label: 'Default payment terms',
      ok: !!company.payment_terms,
      detail: company.payment_terms ?? 'Add payment terms and mark one default',
    });

    const selling = await this.erp.getDoc<{
      customer_group?: string | null;
      territory?: string | null;
    }>('Selling Settings', 'Selling Settings');
    const salesMissing = [
      !selling?.customer_group && 'customer group',
      !selling?.territory && 'territory',
    ].filter(Boolean);
    items.push({
      key: 'sales_defaults',
      label: 'Default customer group and territory',
      ok: salesMissing.length === 0,
      detail: salesMissing.length ? `Missing: ${salesMissing.join(', ')}` : undefined,
    });

    const gst = await this.erp.getDoc<{
      gst_accounts?: {
        company: string;
        cgst_account?: string;
        sgst_account?: string;
        igst_account?: string;
      }[];
    }>('GST Settings', 'GST Settings');
    const gstRow = gst?.gst_accounts?.find((r) => r.company === company.name);
    items.push({
      key: 'gst_accounts',
      label: 'GST accounts (CGST, SGST, IGST)',
      ok: !!(gstRow?.cgst_account && gstRow.sgst_account && gstRow.igst_account),
      detail: gstRow ? undefined : 'No GST accounts for the company in GST Settings',
    });

    const missingLedgers = Object.entries(DEFAULT_LEDGERS)
      .filter(([field]) => !company[field])
      .map(([, label]) => label);
    items.push({
      key: 'default_ledgers',
      label: 'Company default ledgers',
      ok: missingLedgers.length === 0,
      detail: missingLedgers.length ? `Missing: ${missingLedgers.join(', ')}` : undefined,
    });

    items.push({
      key: 'perpetual_inventory_off',
      label: 'Stock kept out of accounting (perpetual inventory off, ADR-017)',
      ok: !company.enable_perpetual_inventory,
      detail: company.enable_perpetual_inventory
        ? 'Switched off by the business settings step (REQ-MST-006)'
        : undefined,
    });

    return { items };
  }

  private async company(tenantId: string): Promise<ErpCompany> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    const company = await this.erp.getDoc<ErpCompany>('Company', tenant.erpCompany);
    if (!company) throw new Error(`Company ${tenant.erpCompany} is missing in ERPNext`);
    return company;
  }

  /** The company's "Bank Accounts" group ledger (standard India chart), found by type if renamed. */
  private async bankGroup(company: ErpCompany): Promise<string> {
    const standard = `Bank Accounts - ${company.abbr}`;
    if (await this.erp.getDoc('Account', standard)) return standard;
    const groups = await this.erp.listDocs<{ name: string }>('Account', {
      filters: [
        ['company', '=', company.name],
        ['is_group', '=', 1],
        ['account_type', '=', 'Bank'],
      ],
      limit: 1,
    });
    if (!groups[0]) throw new Error(`No bank group ledger in ${company.name}`);
    return groups[0].name;
  }
}

function printKey(rows: unknown): string {
  return JSON.stringify(
    ((rows as { print_label?: string; print_value?: string }[] | undefined) ?? []).map((r) => [
      r.print_label ?? '',
      r.print_value ?? '',
    ]),
  );
}
