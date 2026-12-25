import { syncAdvanceUses, syncOpeningAdvance } from '../erpnext/advance.js';
import { applyRateNote, splitCredit, syncCredit, undoRateNote } from '../erpnext/credit.js';
import { extraLedgers, extraOn, syncNoMoney } from '../erpnext/settle.js';
import { appRefTag, findPosted, withAppRef } from '../erpnext/app-ref.js';
import { ensureFiscalYear, openingBillFields, temporaryAccount } from '../erpnext/opening.js';
import { Injectable } from '@nestjs/common';
import { ErpNextClient } from '../erpnext/erpnext.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireActiveTenant } from '../tenants/active-tenant.js';
import { placeOfSupplyLabel } from '../companies/india-states.js';
import type { DebitNoteDto, PurchaseInvoiceDto, SupplierPaymentDto } from './dto/purchase.dto.js';

interface ErpCompany {
  name: string;
  abbr: string;
  gstin?: string | null;
  default_payable_account?: string | null;
  default_cash_account?: string | null;
  cost_center?: string | null;
}

interface ErpVoucher {
  name: string;
  docstatus: 0 | 1 | 2;
}

interface ErpPurchaseInvoice extends ErpVoucher {
  net_total?: number;
  total?: number;
  grand_total?: number;
  rounded_total?: number;
  taxes_and_charges_deducted?: number;
  taxes?: { account_head?: string; tax_amount?: number; add_deduct_tax?: string }[];
}

export interface SyncedPurchaseInvoice {
  erpName: string;
  subtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  tdsAmount: number;
  totalAmount: number;
}

type ErpPayment = ErpVoucher & { total_taxes_and_charges?: number };

/** What ERPNext cut as TDS on an advance. It shows as a minus on the payment. */
const tdsOf = (dto: SupplierPaymentDto, doc: ErpPayment) =>
  dto.tdsCategory ? { tdsAmount: Math.abs(Number(doc.total_taxes_and_charges ?? 0)) } : {};

const NOTHING_TO_CANCEL: SyncedPurchaseInvoice = {
  erpName: '', subtotal: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, tdsAmount: 0, totalAmount: 0,
};

@Injectable()
export class PurchaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly erp: ErpNextClient,
  ) {}

  /** Removes a Purchase Invoice or Debit Note draft from ERPNext (both are Purchase Invoice documents there). */
  async discardDraft(erpName: string): Promise<{ deleted: true }> {
    await this.erp.deleteDraft('Purchase Invoice', erpName);
    return { deleted: true };
  }

  async syncPurchaseInvoice(
    tenantId: string,
    dto: PurchaseInvoiceDto, appRef?: string
  ): Promise<SyncedPurchaseInvoice> {
    const co = await this.companyDoc(tenantId);
    const known = dto.erpName || (await findPosted(this.erp, 'Purchase Invoice', co.name, appRef));
    if (known) {
      const cur = await this.erp.getDoc<ErpPurchaseInvoice>('Purchase Invoice', known);
      if (cur) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1) {
          await this.erp.updateDoc('Purchase Invoice', cur.name, { docstatus: 2 });
        } else if (dto.status === 'CANCELLED' && (cur.docstatus ?? 0) === 0) {
          // A draft was never posted: remove it instead of cancelling it.
          await this.erp.deleteDoc('Purchase Invoice', cur.name);
        } else if (dto.status === 'SUBMITTED' && (cur.docstatus ?? 0) === 0) {
          await this.erp.updateDoc('Purchase Invoice', cur.name, {
            docstatus: 1,
            ...(await this.advancesOf(dto)),
            // The draft's TDS line was worked out without the advance and makes the total too small
            // for it. Without that line ERPNext works TDS out again on what the advance did not cover.
            ...(dto.advances?.length
              ? {
                  taxes: (cur.taxes ?? []).filter((t) => !/TDS/i.test(t.account_head ?? '')),
                  tax_withholding_entries: [],
                }
              : {}),
          });
        }
        const fresh = (await this.erp.getDoc<ErpPurchaseInvoice>('Purchase Invoice', cur.name)) ?? cur;
        return this.extractPiTotals(fresh, dto);
      }
    }
    // cancelled and never posted here (findPosted also clears a half-made draft): create nothing
    if (dto.status === 'CANCELLED') return NOTHING_TO_CANCEL;

    if (dto.opening) {
      await ensureFiscalYear(this.erp, dto.postingDate);
      const account = await temporaryAccount(this.erp, co.name);
      const made = await this.erp.insertDoc<ErpPurchaseInvoice>('Purchase Invoice', {
        title: `${dto.code} - ${dto.supplierErpName}`,
        remarks: withAppRef(`Opening bill ${dto.billNo}`, appRef),
        company: co.name,
        supplier: dto.supplierErpName,
        bill_no: dto.billNo,
        bill_date: dto.postingDate,
        credit_to: co.default_payable_account || `Creditors - ${co.abbr}`,
        ...openingBillFields(dto.opening, dto.postingDate, account, 'expense_account'),
      });
      if (dto.status === 'SUBMITTED') {
        await this.erp.updateDoc('Purchase Invoice', made.name, { docstatus: 1 });
      }
      const posted = (await this.erp.getDoc<ErpPurchaseInvoice>('Purchase Invoice', made.name)) ?? made;
      return this.extractPiTotals(posted, dto);
    }

    const sup = await this.erp.getDoc<{
      supplier_primary_address?: string | null;
      gstin?: string | null;
    }>('Supplier', dto.supplierErpName);
    if (sup?.supplier_primary_address && sup?.gstin) {
      const addr = await this.erp.getDoc<{ gstin?: string | null }>('Address', sup.supplier_primary_address);
      if (addr && !addr.gstin) {
        await this.erp.updateDoc('Address', sup.supplier_primary_address, { gstin: sup.gstin });
      }
    }
    const taxes = this.buildInputGstTaxes(
      co.abbr,
      dto.cgstAmount,
      dto.sgstAmount,
      dto.igstAmount,
      dto.isReverseCharge,
    );
    const pos = placeOfSupplyLabel(dto.placeOfSupply);
    const doc = await this.erp.insertDoc<ErpPurchaseInvoice>('Purchase Invoice', {
      remarks: withAppRef(`${dto.code}, supplier bill ${dto.billNo}`, appRef),
      title: `${dto.code} - ${dto.supplierErpName}`,
      company: co.name,
      // the app keeps paise, so accounting must not round to the rupee
      disable_rounded_total: 1,
      supplier: dto.supplierErpName,
      ...(sup?.supplier_primary_address ? { supplier_address: sup.supplier_primary_address } : {}),
      ...(sup?.gstin ? { supplier_gstin: sup.gstin } : {}),
      ...(co.gstin ? { company_gstin: co.gstin } : {}),
      bill_no: dto.billNo,
      bill_date: dto.billDate,
      posting_date: dto.postingDate,
      set_posting_time: 1,
      currency: 'INR',
      conversion_rate: 1,
      update_stock: 0,
      credit_to: co.default_payable_account || `Creditors - ${co.abbr}`,
      ...(dto.paymentTerms ? { payment_terms_template: dto.paymentTerms } : {}),
      apply_tds: dto.applyTds ? 1 : 0,
      ...(dto.status === 'SUBMITTED' ? await this.advancesOf(dto) : {}),
      ...(dto.isReverseCharge ? { is_reverse_charge: 1 } : {}),
      ...(pos ? { place_of_supply: pos } : {}),
      ...(dto.applyTds && dto.tdsCategory ? { tax_withholding_category: dto.tdsCategory } : {}),
      items: dto.items.map((i) => ({
        item_code: i.itemCode,
        qty: i.qty,
        rate: i.rate,
        uom: i.uom,
        ...(i.itcEligible === false ? { is_ineligible_for_itc: 1 } : {}),
      })),
      ...(taxes.length ? { taxes } : {}),
    });
    if (dto.status === 'SUBMITTED') {
      await this.erp.updateDoc('Purchase Invoice', doc.name, { docstatus: 1 });
    }
    const fresh = (await this.erp.getDoc<ErpPurchaseInvoice>('Purchase Invoice', doc.name)) ?? doc;
    return this.extractPiTotals(fresh, dto);
  }

  async syncDebitNote(tenantId: string, dto: DebitNoteDto, appRef?: string): Promise<SyncedPurchaseInvoice> {
    const co = await this.companyDoc(tenantId);
    const known = dto.erpName || (await findPosted(this.erp, 'Purchase Invoice', co.name, appRef));
    // a rate difference stands on its own in accounting and is then set against the bill
    const setAgainstBill = (noteErpName: string) =>
      applyRateNote(this.erp, 'Purchase Invoice', {
        noteErpName,
        billErpName: dto.returnAgainstErpName,
        company: co.name,
        postingDate: dto.postingDate,
        party: { type: 'Supplier', name: dto.supplierErpName },
        account: co.default_payable_account || `Creditors - ${co.abbr}`,
        remarks: `${dto.code}: rate difference`,
      });
    if (known) {
      const cur = await this.erp.getDoc<ErpPurchaseInvoice>('Purchase Invoice', known);
      if (cur) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1) {
          if (dto.rateOnly) await undoRateNote(this.erp, co.name, cur.name);
          await this.erp.updateDoc('Purchase Invoice', cur.name, { docstatus: 2 });
        } else if (dto.status === 'CANCELLED' && (cur.docstatus ?? 0) === 0) {
          // A draft was never posted: remove it instead of cancelling it.
          await this.erp.deleteDoc('Purchase Invoice', cur.name);
        } else if (dto.status === 'SUBMITTED' && (cur.docstatus ?? 0) === 0) {
          await this.erp.updateDoc('Purchase Invoice', cur.name, { docstatus: 1 });
        }
        if (dto.status === 'SUBMITTED' && dto.rateOnly) await setAgainstBill(cur.name);
        const fresh = (await this.erp.getDoc<ErpPurchaseInvoice>('Purchase Invoice', cur.name)) ?? cur;
        return this.extractReturnTotals(fresh, dto);
      }
    }
    // cancelled and never posted here (findPosted also clears a half-made draft): create nothing
    if (dto.status === 'CANCELLED') return NOTHING_TO_CANCEL;

    const sup = await this.erp.getDoc<{
      supplier_primary_address?: string | null;
      gstin?: string | null;
    }>('Supplier', dto.supplierErpName);
    const origPi = await this.erp.getDoc<{ items?: { name: string; item_code: string }[] }>(
      'Purchase Invoice',
      dto.returnAgainstErpName,
    );
    const taxes = this.buildInputGstTaxes(
      co.abbr,
      -Math.abs(dto.cgstAmount),
      -Math.abs(dto.sgstAmount),
      -Math.abs(dto.igstAmount),
      dto.isReverseCharge,
    );
    const doc = await this.erp.insertDoc<ErpPurchaseInvoice>('Purchase Invoice', {
      title: `${dto.code} - ${dto.supplierErpName}`,
      is_return: 1,
      ...(dto.rateOnly
        ? { update_outstanding_for_self: 1 }
        : { return_against: dto.returnAgainstErpName, update_outstanding_for_self: 0 }),
      company: co.name,
      // the app keeps paise, so accounting must not round to the rupee
      disable_rounded_total: 1,
      supplier: dto.supplierErpName,
      bill_no: dto.code,
      bill_date: dto.postingDate,
      ...(sup?.supplier_primary_address ? { supplier_address: sup.supplier_primary_address } : {}),
      ...(sup?.gstin ? { supplier_gstin: sup.gstin } : {}),
      ...(co.gstin ? { company_gstin: co.gstin } : {}),
      posting_date: dto.postingDate,
      set_posting_time: 1,
      currency: 'INR',
      conversion_rate: 1,
      update_stock: 0,
      // no TDS on a note that only corrects the price
      ...(dto.rateOnly ? { apply_tds: 0 } : {}),
      credit_to: co.default_payable_account || `Creditors - ${co.abbr}`,
      remarks: withAppRef(dto.reason, appRef),
      ...(dto.isReverseCharge ? { is_reverse_charge: 1 } : {}),
      ...(placeOfSupplyLabel(dto.placeOfSupply) ? { place_of_supply: placeOfSupplyLabel(dto.placeOfSupply) } : {}),
      items: dto.items.map((i) => {
        const piRow = origPi?.items?.find((r) => r.item_code === i.itemCode);
        return {
          item_code: i.itemCode,
          qty: -Math.abs(i.qty),
          rate: i.rate,
          uom: i.uom,
          ...(piRow && !dto.rateOnly ? { purchase_invoice_item: piRow.name } : {}),
        };
      }),
      ...(taxes.length ? { taxes } : {}),
    });
    if (dto.status === 'SUBMITTED') {
      await this.erp.updateDoc('Purchase Invoice', doc.name, { docstatus: 1 });
      if (dto.rateOnly) await setAgainstBill(doc.name);
    }
    const fresh = (await this.erp.getDoc<ErpPurchaseInvoice>('Purchase Invoice', doc.name)) ?? doc;
    return this.extractReturnTotals(fresh, dto);
  }

  async syncSupplierPayment(
    tenantId: string,
    dto: SupplierPaymentDto, appRef?: string
  ): Promise<{ erpName: string; tdsAmount?: number }> {
    const co = await this.companyDoc(tenantId);
    const books = {
      company: co.name,
      party: { type: 'Supplier' as const, name: dto.supplierErpName },
      account: co.default_payable_account || `Creditors - ${co.abbr}`,
    };
    if (dto.advances?.length) {
      await syncAdvanceUses(this.erp, { ...books, status: dto.status, uses: dto.advances });
      // setting an earlier advance against bills moves no money and makes no document of its own
      if (!dto.allocations.length && dto.amount === 0) return { erpName: 'ADVANCE-USE' };
    }
    // no money changed hands: kasar or discount alone closes the bill
    if (dto.amount === 0 && dto.allocations.some((a) => extraOn(a) > 0)) {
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
        party: { type: 'Supplier', name: dto.supplierErpName },
        account: co.default_payable_account || `Creditors - ${co.abbr}`,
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
      const cur = await this.erp.getDoc<ErpPayment>('Payment Entry', known);
      if (cur) {
        if (dto.status === 'CANCELLED' && cur.docstatus === 1) {
          await this.erp.updateDoc('Payment Entry', cur.name, { docstatus: 2 });
        } else if (dto.status === 'CANCELLED' && (cur.docstatus ?? 0) === 0) {
          // A draft was never posted: remove it instead of cancelling it.
          await this.erp.deleteDoc('Payment Entry', cur.name);
        }
        return { erpName: cur.name, ...tdsOf(dto, cur) };
      }
    }
    // cancelled and never posted here (findPosted also clears a half-made draft): create nothing
    if (dto.status === 'CANCELLED') return { erpName: '' };

    const paidFrom =
      dto.bankLedger || co.default_cash_account || `Cash - ${co.abbr}`;
    const paidTo = co.default_payable_account || `Creditors - ${co.abbr}`;
    const ledgers = await extraLedgers(this.erp, co.name, co.abbr, dto.allocations);
    const doc = await this.erp.insertDoc<ErpPayment>('Payment Entry', {
      payment_type: 'Pay',
      company: co.name,
      posting_date: dto.postingDate,
      mode_of_payment: dto.modeOfPayment,
      ...(appRef ? { custom_remarks: 1, remarks: appRefTag(appRef) } : {}),
      party_type: 'Supplier',
      party: dto.supplierErpName,
      paid_from: paidFrom,
      paid_to: paidTo,
      paid_amount: dto.amount,
      received_amount: dto.amount,
      source_exchange_rate: 1,
      target_exchange_rate: 1,
      ...(dto.referenceNo ? { reference_no: dto.referenceNo } : {}),
      ...(dto.referenceDate ? { reference_date: dto.referenceDate } : {}),
      ...(dto.tdsCategory ? { apply_tds: 1, tax_withholding_category: dto.tdsCategory } : {}),
      references: dto.allocations.map((a) => ({
        reference_doctype: 'Purchase Invoice',
        reference_name: a.invoiceErpName,
        allocated_amount: Math.round((a.allocatedAmount + extraOn(a)) * 100) / 100,
      })),
      // what a supplier lets us off is income against the same ledgers, hence the minus
      ...(ledgers.length
        ? {
            deductions: ledgers.map((l) => ({
              account: l.account,
              amount: -l.amount,
              ...(co.cost_center ? { cost_center: co.cost_center } : {}),
            })),
          }
        : {}),
    });
    if (dto.status === 'SUBMITTED') {
      await this.erp.updateDoc('Payment Entry', doc.name, { docstatus: 1 });
    }
    return { erpName: doc.name, ...tdsOf(dto, doc) };
  }

  /**
   * The advances table of a bill: listing them here is what stops TDS being cut on them again.
   * ERPNext also wants to be told what is left unused on each payment right now.
   */
  private async advancesOf(dto: PurchaseInvoiceDto) {
    if (!dto.advances?.length) return {};
    const advances = [];
    for (const a of dto.advances) {
      const pay = await this.erp.getDoc<{ unallocated_amount?: number }>('Payment Entry', a.paymentErpName);
      advances.push({
        reference_type: 'Payment Entry',
        reference_name: a.paymentErpName,
        advance_amount: Number(pay?.unallocated_amount ?? a.amount),
        allocated_amount: a.amount,
      });
    }
    return { advances };
  }

  private extractReturnTotals(doc: ErpPurchaseInvoice, dto: DebitNoteDto): SyncedPurchaseInvoice {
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
    return { erpName: doc.name, subtotal, cgstAmount, sgstAmount, igstAmount, tdsAmount: 0, totalAmount };
  }

  private extractPiTotals(doc: ErpPurchaseInvoice, dto: PurchaseInvoiceDto): SyncedPurchaseInvoice {
    const taxes = doc.taxes ?? [];
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    // reverse-charge lines are also "deducted", but they are GST, not TDS
    const reversed = taxes
      .filter((t) => / RCM\b/i.test(t.account_head ?? ''))
      .reduce((sum, t) => sum + Number(t.tax_amount ?? 0), 0);
    let tds = Math.abs(
      Math.round((Number(doc.taxes_and_charges_deducted ?? 0) - reversed) * 100) / 100,
    );
    for (const t of taxes) {
      const head = (t.account_head ?? '').toUpperCase();
      const amt = Number(t.tax_amount ?? 0);
      if (/ RCM\b/.test(head)) continue;
      if (head.includes('CGST')) cgst += amt;
      else if (head.includes('SGST')) sgst += amt;
      else if (head.includes('IGST')) igst += amt;
      else if (head.includes('TDS') && tds === 0) tds += Math.abs(amt);
    }
    const subtotal = Number(doc.net_total ?? doc.total ?? dto.items.reduce((s, i) => s + i.qty * i.rate, 0));
    const cgstAmount = taxes.length ? cgst : dto.cgstAmount;
    const sgstAmount = taxes.length ? sgst : dto.sgstAmount;
    const igstAmount = taxes.length ? igst : dto.igstAmount;
    // ERPNext's total is what is left after TDS; the app keeps the bill's full value and takes TDS off itself
    const afterTds = doc.grand_total ?? doc.rounded_total;
    const totalAmount =
      afterTds === undefined || afterTds === null
        ? subtotal + cgstAmount + sgstAmount + igstAmount
        : Math.round((Number(afterTds) + tds) * 100) / 100;
    return {
      erpName: doc.name,
      subtotal,
      cgstAmount,
      sgstAmount,
      igstAmount,
      tdsAmount: tds,
      totalAmount,
    };
  }

  /**
   * The GST lines of a bill. Under reverse charge each one is taken off again on its RCM account:
   * the supplier is not owed it, the company owes it to the government. ERPNext refuses the bill
   * without that second line.
   */
  private buildInputGstTaxes(
    abbr: string,
    cgst: number,
    sgst: number,
    igst: number,
    reverseCharge = false,
  ) {
    const heads = [
      ['CGST', cgst],
      ['SGST', sgst],
      ['IGST', igst],
    ] as const;
    const row = (name: string, tax_amount: number) => ({
      charge_type: 'Actual',
      account_head: `${name} - ${abbr}`,
      description: name,
      tax_amount,
    });
    const used = heads.filter(([, amount]) => amount !== 0);
    return [
      ...used.map(([head, amount]) => row(`Input Tax ${head}`, amount)),
      ...(reverseCharge
        ? used.map(([head, amount]) => ({
            ...row(`Input Tax ${head} RCM`, amount),
            add_deduct_tax: 'Deduct',
          }))
        : []),
    ];
  }

  private async companyDoc(tenantId: string): Promise<ErpCompany> {
    const tenant = await requireActiveTenant(this.prisma, tenantId);
    const co = await this.erp.getDoc<ErpCompany>('Company', tenant.erpCompany);
    if (!co) throw new Error(`ERPNext Company not found: ${tenant.erpCompany}`);
    return co;
  }
}
