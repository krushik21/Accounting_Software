import { advanceGstFields, syncAdvanceUses, syncOpeningAdvance } from '../erpnext/advance.js';
import { applyRateNote, splitCredit, syncCredit, undoRateNote } from '../erpnext/credit.js';
import { extraLedgers, extraOn, syncNoMoney } from '../erpnext/settle.js';
import { appRefTag, findPosted, withAppRef } from '../erpnext/app-ref.js';
import { ensureFiscalYear, openingBillFields, temporaryAccount } from '../erpnext/opening.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import { placeOfSupplyLabel } from '../companies/india-states.js';
import { onePageLayout, withoutNumberLine, type PrintBlock } from './print-layout.js';
import type { CreditNoteDto, CustomerPaymentDto, SalesInvoiceDto } from './dto/sales.dto.js';

interface ErpCompany {
  name: string;
  abbr: string;
  gstin?: string | null;
  default_receivable_account?: string | null;
  default_cash_account?: string | null;
  cost_center?: string | null;
  company_logo?: string | null;
}

interface ErpVoucher {
  name: string;
  docstatus: 0 | 1 | 2;
}

interface ErpSalesInvoice extends ErpVoucher {
  net_total?: number;
  total?: number;
  grand_total?: number;
  rounded_total?: number;
  taxes?: { account_head?: string; tax_amount?: number }[];
}

export interface SyncedSalesInvoice {
  erpName: string;
  subtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

const NOTHING_TO_CANCEL: SyncedSalesInvoice = {
  erpName: '', subtotal: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalAmount: 0,
};

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  /** Removes a Sales Invoice or Credit Note draft from ERPNext (both are Sales Invoice documents there). */
  async discardDraft(erpName: string): Promise<{ deleted: true }> {
    await this.erp.deleteDraft('Sales Invoice', erpName);
    return { deleted: true };
  }

  /** The invoice or credit note as a PDF; only one of this tenant's own company. */
  /**
   * ERPNext's own letterheads label every page with the document type, so a credit note reads
   * "Sales Invoice". This copy of the plain one leaves that line out, and unlike the default grey
   * box it leaves a short invoice on one page. A changed layout gets a new name (v2, v3…), so
   * sites that already have the old copy pick it up.
   */
  private async printLetterHead(): Promise<string | undefined> {
    const name = 'App Print Letterhead v2';
    if (await this.erp.getDoc('Letter Head', name)) return name;
    const base = await this.erp.getDoc<{ content?: string }>('Letter Head', 'Company Letterhead');
    if (!base?.content) return undefined;
    await this.erp.insertDoc('Letter Head', {
      letter_head_name: name,
      source: 'HTML',
      content: withoutNumberLine(base.content),
    });
    return name;
  }

  /**
   * ERPNext's "GST Tax Invoice" works the paid amount in whole rupees (223.46 shows as 223.00) and
   * prints "Rounded Total 0.00" when, as here, nothing is rounded. This copy of it does neither, and
   * is laid out to fit a short invoice on one page.
   */
  private async printFormat(): Promise<string> {
    const standard = 'GST Tax Invoice';
    const name = 'App GST Tax Invoice v2';
    if (await this.erp.getDoc('Print Format', name)) return name;
    const base = await this.erp.getDoc<Record<string, unknown>>('Print Format', standard);
    const layout = base?.format_data;
    if (!base || typeof layout !== 'string') return standard;
    const fields = JSON.parse(
      layout.replaceAll('frappe.utils.cint(doc.', 'frappe.utils.flt(doc.'),
    ) as PrintBlock[];
    const omit = new Set(['name', 'owner', 'creation', 'modified', 'modified_by', 'standard']);
    await this.erp.insertDoc('Print Format', {
      ...Object.fromEntries(Object.entries(base).filter(([key]) => !omit.has(key))),
      name,
      standard: 'No',
      format_data: JSON.stringify(onePageLayout(fields)),
    });
    return name;
  }

  async invoicePdf(tenantId: string, erpName: string): Promise<{ contentBase64: string }> {
    const co = await this.companyDoc(tenantId);
    const doc = await this.erp.getDoc<{ company?: string }>('Sales Invoice', erpName);
    if (!doc || doc.company !== co.name)
      throw new WrapperError(
        ErrorCode.ENGINE_VALIDATION_ERROR,
        `Invoice ${erpName} is not in this company`,
        HttpStatus.NOT_FOUND,
      );
    // ERPNext's GST format draws a broken image when the logo is empty (null) rather than blank
    if (co.company_logo == null)
      await this.erp.updateDoc('Company', co.name, { company_logo: '' });
    const pdf = await this.erp.downloadPdf(
      'Sales Invoice',
      erpName,
      await this.printFormat(),
      await this.printLetterHead(),
    );
    return { contentBase64: pdf.toString('base64') };
  }

  async syncSalesInvoice(tenantId: string, dto: SalesInvoiceDto, appRef?: string): Promise<SyncedSalesInvoice> {
    const co = await this.companyDoc(tenantId);
    const known = dto.erpName || (await findPosted(this.erp, 'Sales Invoice', co.name, appRef));
    if (known) {
      const cur = await this.erp.getDoc<ErpSalesInvoice>('Sales Invoice', known);
      if (cur) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1) {
          await this.erp.updateDoc('Sales Invoice', cur.name, { docstatus: 2 });
        } else if (dto.status === 'CANCELLED' && (cur.docstatus ?? 0) === 0) {
          // A draft was never posted: remove it instead of cancelling it.
          await this.erp.deleteDoc('Sales Invoice', cur.name);
        } else if (dto.status === 'SUBMITTED' && (cur.docstatus ?? 0) === 0) {
          await this.erp.updateDoc('Sales Invoice', cur.name, { docstatus: 1 });
        }
        const fresh = (await this.erp.getDoc<ErpSalesInvoice>('Sales Invoice', cur.name)) ?? cur;
        return this.extractSiTotals(fresh, dto);
      }
    }
    // cancelled and never posted here (findPosted also clears a half-made draft): create nothing
    if (dto.status === 'CANCELLED') return NOTHING_TO_CANCEL;

    if (dto.opening) {
      await ensureFiscalYear(this.erp, dto.postingDate);
      const account = await temporaryAccount(this.erp, co.name);
      const made = await this.erp.insertDoc<ErpSalesInvoice>('Sales Invoice', {
        title: `${dto.code} - ${dto.customerErpName}`,
        remarks: withAppRef(`Opening bill ${dto.opening.reference ?? dto.code}`, appRef),
        company: co.name,
        customer: dto.customerErpName,
        debit_to: co.default_receivable_account || `Debtors - ${co.abbr}`,
        ...openingBillFields(dto.opening, dto.postingDate, account, 'income_account'),
      });
      if (dto.status === 'SUBMITTED') {
        await this.erp.updateDoc('Sales Invoice', made.name, { docstatus: 1 });
      }
      const posted = (await this.erp.getDoc<ErpSalesInvoice>('Sales Invoice', made.name)) ?? made;
      return this.extractSiTotals(posted, dto);
    }

    const cust = await this.erp.getDoc<{
      customer_primary_address?: string | null;
      gstin?: string | null;
    }>('Customer', dto.customerErpName);
    if (cust?.customer_primary_address && cust?.gstin) {
      const addr = await this.erp.getDoc<{ gstin?: string | null }>('Address', cust.customer_primary_address);
      if (addr && !addr.gstin) {
        await this.erp.updateDoc('Address', cust.customer_primary_address, { gstin: cust.gstin });
      }
    }

    const taxes = this.buildOutputGstTaxes(co.abbr, dto.cgstAmount, dto.sgstAmount, dto.igstAmount);
    const pos = placeOfSupplyLabel(dto.placeOfSupply);
    const doc = await this.erp.insertDoc<ErpSalesInvoice>('Sales Invoice', {
      // own sales and job work (majuri) are numbered apart
      naming_series: dto.series === 'JOBWORK' ? 'JW-.YY.-' : 'SINV-.YY.-',
      remarks: withAppRef(dto.code, appRef),
      title: `${dto.code} - ${dto.customerErpName}`,
      company: co.name,
      // the app keeps paise, so accounting must not round to the rupee
      disable_rounded_total: 1,
      customer: dto.customerErpName,
      ...(cust?.customer_primary_address ? { customer_address: cust.customer_primary_address } : {}),
      ...(cust?.gstin ? { billing_address_gstin: cust.gstin } : {}),
      ...(co.gstin ? { company_gstin: co.gstin } : {}),
      posting_date: dto.postingDate,
      set_posting_time: 1,
      currency: 'INR',
      conversion_rate: 1,
      update_stock: 0,
      debit_to: co.default_receivable_account || `Debtors - ${co.abbr}`,
      ...(dto.paymentTerms ? { payment_terms_template: dto.paymentTerms } : {}),
      ...(pos ? { place_of_supply: pos } : {}),
      items: dto.items.map((i) => ({
        item_code: i.itemCode,
        qty: i.qty,
        rate: i.rate,
        uom: i.uom,
      })),
      ...(taxes.length ? { taxes } : {}),
    });
    if (dto.status === 'SUBMITTED') {
      await this.erp.updateDoc('Sales Invoice', doc.name, { docstatus: 1 });
    }
    const fresh = (await this.erp.getDoc<ErpSalesInvoice>('Sales Invoice', doc.name)) ?? doc;
    return this.extractSiTotals(fresh, dto);
  }

  async syncCreditNote(tenantId: string, dto: CreditNoteDto, appRef?: string): Promise<SyncedSalesInvoice> {
    const co = await this.companyDoc(tenantId);
    const known = dto.erpName || (await findPosted(this.erp, 'Sales Invoice', co.name, appRef));
    // a rate difference stands on its own in accounting and is then set against the bill
    const setAgainstBill = (noteErpName: string) =>
      applyRateNote(this.erp, 'Sales Invoice', {
        noteErpName,
        billErpName: dto.returnAgainstErpName,
        company: co.name,
        postingDate: dto.postingDate,
        party: { type: 'Customer', name: dto.customerErpName },
        account: co.default_receivable_account || `Debtors - ${co.abbr}`,
        remarks: `${dto.code}: rate difference`,
      });
    if (known) {
      const cur = await this.erp.getDoc<ErpSalesInvoice>('Sales Invoice', known);
      if (cur) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1) {
          if (dto.rateOnly) await undoRateNote(this.erp, co.name, cur.name);
          await this.erp.updateDoc('Sales Invoice', cur.name, { docstatus: 2 });
        } else if (dto.status === 'CANCELLED' && (cur.docstatus ?? 0) === 0) {
          // A draft was never posted: remove it instead of cancelling it.
          await this.erp.deleteDoc('Sales Invoice', cur.name);
        } else if (dto.status === 'SUBMITTED' && (cur.docstatus ?? 0) === 0) {
          await this.erp.updateDoc('Sales Invoice', cur.name, { docstatus: 1 });
        }
        if (dto.status === 'SUBMITTED' && dto.rateOnly) await setAgainstBill(cur.name);
        const fresh = (await this.erp.getDoc<ErpSalesInvoice>('Sales Invoice', cur.name)) ?? cur;
        return this.extractReturnTotals(fresh, dto);
      }
    }
    // cancelled and never posted here (findPosted also clears a half-made draft): create nothing
    if (dto.status === 'CANCELLED') return NOTHING_TO_CANCEL;

    const cust = await this.erp.getDoc<{
      customer_primary_address?: string | null;
      gstin?: string | null;
    }>('Customer', dto.customerErpName);
    const origSi = await this.erp.getDoc<{ items?: { name: string; item_code: string }[] }>(
      'Sales Invoice',
      dto.returnAgainstErpName,
    );
    const taxes = this.buildOutputGstTaxes(
      co.abbr,
      -Math.abs(dto.cgstAmount),
      -Math.abs(dto.sgstAmount),
      -Math.abs(dto.igstAmount),
    );
    const doc = await this.erp.insertDoc<ErpSalesInvoice>('Sales Invoice', {
      title: `${dto.code} - ${dto.customerErpName}`,
      is_return: 1,
      // the printed copy is titled by this, else ERPNext calls a return "Tax Invoice"
      select_print_heading: 'Credit Note',
      ...(dto.rateOnly
        ? { update_outstanding_for_self: 1 }
        : { return_against: dto.returnAgainstErpName, update_outstanding_for_self: 0 }),
      company: co.name,
      // the app keeps paise, so accounting must not round to the rupee
      disable_rounded_total: 1,
      customer: dto.customerErpName,
      ...(cust?.customer_primary_address ? { customer_address: cust.customer_primary_address } : {}),
      ...(cust?.gstin ? { billing_address_gstin: cust.gstin } : {}),
      ...(co.gstin ? { company_gstin: co.gstin } : {}),
      posting_date: dto.postingDate,
      set_posting_time: 1,
      currency: 'INR',
      conversion_rate: 1,
      update_stock: 0,
      debit_to: co.default_receivable_account || `Debtors - ${co.abbr}`,
      remarks: withAppRef(dto.reason, appRef),
      ...(placeOfSupplyLabel(dto.placeOfSupply) ? { place_of_supply: placeOfSupplyLabel(dto.placeOfSupply) } : {}),
      items: dto.items.map((i) => {
        const siRow = origSi?.items?.find((r) => r.item_code === i.itemCode);
        return {
          item_code: i.itemCode,
          qty: -Math.abs(i.qty),
          rate: i.rate,
          uom: i.uom,
          ...(siRow && !dto.rateOnly ? { sales_invoice_item: siRow.name } : {}),
        };
      }),
      ...(taxes.length ? { taxes } : {}),
    });
    if (dto.status === 'SUBMITTED') {
      await this.erp.updateDoc('Sales Invoice', doc.name, { docstatus: 1 });
      if (dto.rateOnly) await setAgainstBill(doc.name);
    }
    const fresh = (await this.erp.getDoc<ErpSalesInvoice>('Sales Invoice', doc.name)) ?? doc;
    return this.extractReturnTotals(fresh, dto);
  }

  async syncCustomerPayment(
    tenantId: string,
    dto: CustomerPaymentDto, appRef?: string
  ): Promise<{ erpName: string }> {
    const co = await this.companyDoc(tenantId);
    const books = {
      company: co.name,
      party: { type: 'Customer' as const, name: dto.customerErpName },
      account: co.default_receivable_account || `Debtors - ${co.abbr}`,
    };
    if (dto.advances?.length) {
      await syncAdvanceUses(this.erp, { ...books, status: dto.status, uses: dto.advances });
      // setting an earlier advance against bills moves no money and makes no document of its own
      if (!dto.allocations.length && dto.amount === 0) return { erpName: 'ADVANCE-USE' };
    }
    const extra = dto.allocations.reduce((sum, a) => sum + extraOn(a), 0);
    // no money changed hands: TDS, kasar or discount alone closes the bill
    if (dto.amount === 0 && extra > 0) {
      return syncNoMoney(this.erp, {
        company: co.name,
        abbr: co.abbr,
        costCenter: co.cost_center,
        account: books.account,
        party: books.party,
        postingDate: dto.postingDate,
        allocations: dto.allocations,
        code: dto.code,
        status: dto.status,
        erpName: dto.erpName,
        appRef,
      });
    }
    if (dto.isOpening) {
      return syncOpeningAdvance(this.erp, {
        ...books,
        postingDate: dto.postingDate,
        amount: dto.amount,
        code: dto.code,
        status: dto.status,
        erpName: dto.erpName,
        appRef,
      });
    }
    // ERPNext takes no credit line in a payment, so credit used is a journal entry of its own
    if (dto.allocations.some((a) => a.allocatedAmount < 0)) {
      const { credit, money } = splitCredit(dto.allocations);
      const entry = await syncCredit(this.erp, {
        company: co.name,
        postingDate: dto.postingDate,
        party: { type: 'Customer', name: dto.customerErpName },
        account: co.default_receivable_account || `Debtors - ${co.abbr}`,
        allocations: credit,
        code: dto.code,
        status: dto.status,
        erpName: dto.amount === 0 ? dto.erpName : null,
        appRef,
      });
      if (dto.amount === 0) return entry;
      dto = { ...dto, allocations: money };
    }
    const known = dto.erpName || (await findPosted(this.erp, 'Payment Entry', co.name, appRef));
    if (known) {
      const cur = await this.erp.getDoc<ErpVoucher>('Payment Entry', known);
      if (cur) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1) {
          await this.erp.updateDoc('Payment Entry', cur.name, { docstatus: 2 });
        } else if (dto.status === 'CANCELLED' && (cur.docstatus ?? 0) === 0) {
          // A draft was never posted: remove it instead of cancelling it.
          await this.erp.deleteDoc('Payment Entry', cur.name);
        }
        return { erpName: cur.name };
      }
    }
    // cancelled and never posted here (findPosted also clears a half-made draft): create nothing
    if (dto.status === 'CANCELLED') return { erpName: '' };

    const ledgers = await extraLedgers(this.erp, co.name, co.abbr, dto.allocations);
    const paidFrom = co.default_receivable_account || `Debtors - ${co.abbr}`;
    const paidTo = dto.bankLedger || co.default_cash_account || `Cash - ${co.abbr}`;
    const doc = await this.erp.insertDoc<{ name: string }>('Payment Entry', {
      payment_type: 'Receive',
      company: co.name,
      posting_date: dto.postingDate,
      mode_of_payment: dto.modeOfPayment,
      ...(appRef ? { custom_remarks: 1, remarks: appRefTag(appRef) } : {}),
      party_type: 'Customer',
      party: dto.customerErpName,
      paid_from: paidFrom,
      paid_to: paidTo,
      paid_amount: dto.amount,
      received_amount: dto.amount,
      source_exchange_rate: 1,
      target_exchange_rate: 1,
      ...(dto.referenceNo ? { reference_no: dto.referenceNo } : {}),
      ...(dto.referenceDate ? { reference_date: dto.referenceDate } : {}),
      // Each invoice is settled by cash plus what was kept back or written off (TDS, kasar, discount);
      // those go to their own ledgers through deduction rows.
      ...(dto.advanceGst ? await this.advanceGstOf(dto, co) : {}),
      references: dto.allocations.map((a) => ({
        reference_doctype: 'Sales Invoice',
        reference_name: a.invoiceErpName,
        allocated_amount: Math.round((a.allocatedAmount + extraOn(a)) * 100) / 100,
      })),
      ...(ledgers.length
        ? {
            deductions: ledgers.map((l) => ({
              account: l.account,
              amount: l.amount,
              ...(co.cost_center ? { cost_center: co.cost_center } : {}),
            })),
          }
        : {}),
    });
    if (dto.status === 'SUBMITTED') {
      await this.erp.updateDoc('Payment Entry', doc.name, { docstatus: 1 });
    }
    return { erpName: doc.name };
  }

  private extractSiTotals(doc: ErpSalesInvoice, dto: SalesInvoiceDto): SyncedSalesInvoice {
    const taxes = doc.taxes ?? [];
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    for (const t of taxes) {
      const head = (t.account_head ?? '').toUpperCase();
      const amt = Number(t.tax_amount ?? 0);
      if (head.includes('CGST')) cgst += amt;
      else if (head.includes('SGST')) sgst += amt;
      else if (head.includes('IGST')) igst += amt;
    }
    const subtotal = Number(doc.net_total ?? doc.total ?? dto.items.reduce((s, i) => s + i.qty * i.rate, 0));
    const cgstAmount = taxes.length ? cgst : dto.cgstAmount;
    const sgstAmount = taxes.length ? sgst : dto.sgstAmount;
    const igstAmount = taxes.length ? igst : dto.igstAmount;
    const totalAmount = Number(doc.grand_total ?? doc.rounded_total ?? subtotal + cgstAmount + sgstAmount + igstAmount);
    return { erpName: doc.name, subtotal, cgstAmount, sgstAmount, igstAmount, totalAmount };
  }

  private extractReturnTotals(doc: ErpSalesInvoice, dto: CreditNoteDto): SyncedSalesInvoice {
    const taxes = doc.taxes ?? [];
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    for (const t of taxes) {
      const head = (t.account_head ?? '').toUpperCase();
      const amt = Math.abs(Number(t.tax_amount ?? 0));
      if (head.includes('CGST')) cgst += amt;
      else if (head.includes('SGST')) sgst += amt;
      else if (head.includes('IGST')) igst += amt;
    }
    const subtotal = Math.abs(Number(doc.net_total ?? doc.total ?? dto.items.reduce((s, i) => s + i.qty * i.rate, 0)));
    const cgstAmount = taxes.length ? cgst : dto.cgstAmount;
    const sgstAmount = taxes.length ? sgst : dto.sgstAmount;
    const igstAmount = taxes.length ? igst : dto.igstAmount;
    const totalAmount = Math.abs(Number(doc.grand_total ?? doc.rounded_total ?? subtotal + cgstAmount + sgstAmount + igstAmount));
    return { erpName: doc.name, subtotal, cgstAmount, sgstAmount, igstAmount, totalAmount };
  }

  /** Tax rows of a service advance, with the customer's GST details India Compliance asks for. */
  private async advanceGstOf(dto: CustomerPaymentDto, co: ErpCompany) {
    const cust = await this.erp.getDoc<{ gst_category?: string; customer_primary_address?: string | null }>(
      'Customer',
      dto.customerErpName,
    );
    return {
      ...advanceGstFields(dto.advanceGst!, co.abbr, co.gstin),
      ...(cust?.gst_category ? { gst_category: cust.gst_category } : {}),
      ...(cust?.customer_primary_address ? { customer_address: cust.customer_primary_address } : {}),
    };
  }

  private buildOutputGstTaxes(abbr: string, cgst: number, sgst: number, igst: number) {
    const rows: Record<string, unknown>[] = [];
    if (cgst !== 0) {
      rows.push({
        charge_type: 'Actual',
        account_head: `Output Tax CGST - ${abbr}`,
        description: 'Output Tax CGST',
        tax_amount: cgst,
      });
    }
    if (sgst !== 0) {
      rows.push({
        charge_type: 'Actual',
        account_head: `Output Tax SGST - ${abbr}`,
        description: 'Output Tax SGST',
        tax_amount: sgst,
      });
    }
    if (igst !== 0) {
      rows.push({
        charge_type: 'Actual',
        account_head: `Output Tax IGST - ${abbr}`,
        description: 'Output Tax IGST',
        tax_amount: igst,
      });
    }
    return rows;
  }

  private async companyDoc(tenantId: string): Promise<ErpCompany> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    const co = await this.erp.getDoc<ErpCompany>('Company', tenant.erpCompany);
    if (!co) throw new Error(`ERPNext Company not found: ${tenant.erpCompany}`);
    return co;
  }
}
