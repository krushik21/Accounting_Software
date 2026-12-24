import { HttpStatus } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNumber, IsString, Min } from 'class-validator';
import { placeOfSupplyLabel } from '../companies/india-states.js';
import { ErrorCode, WrapperError } from '../common/error-codes.js';
import { findPosted, withAppRef } from './app-ref.js';
import type { ErpNextClient } from './erpnext.client.js';
import { ensureFiscalYear, temporaryAccount } from './opening.js';

/** GST inside an advance for a service: due when the money is received. */
export class AdvanceGstDto {
  @ApiProperty({ example: 18 })
  @IsNumber()
  @Min(0.01)
  rate!: number;

  @ApiProperty({ description: 'IGST when true, else CGST and SGST' })
  @IsBoolean()
  interState!: boolean;

  @ApiProperty({ example: '24', description: 'State code of the place of supply' })
  @IsString()
  placeOfSupply!: string;
}

/**
 * The tax rows of such an advance. Set against a bill later, India Compliance takes back the part
 * of this tax that the bill then charges, so it is not paid twice.
 */
export function advanceGstFields(gst: AdvanceGstDto, abbr: string, companyGstin?: string | null) {
  const heads = gst.interState
    ? [['IGST', gst.rate] as const]
    : [['CGST', gst.rate / 2] as const, ['SGST', gst.rate / 2] as const];
  const pos = placeOfSupplyLabel(gst.placeOfSupply);
  return {
    ...(companyGstin ? { company_gstin: companyGstin } : {}),
    ...(pos ? { place_of_supply: pos } : {}),
    taxes: heads.map(([head, rate]) => ({
      charge_type: 'On Paid Amount',
      add_deduct_tax: 'Add',
      account_head: `Output Tax ${head} - ${abbr}`,
      description: `Output Tax ${head}`,
      rate,
      included_in_paid_amount: 1,
    })),
  };
}

/** An earlier advance to be set against a bill. */
export class AdvanceUseDto {
  @ApiProperty({ example: 'ACC-PAY-2026-00001' })
  @IsString()
  advanceErpName!: string;

  @ApiProperty({ enum: ['Payment Entry', 'Journal Entry'] })
  @IsIn(['Payment Entry', 'Journal Entry'])
  advanceType!: 'Payment Entry' | 'Journal Entry';

  @ApiProperty()
  @IsString()
  invoiceErpName!: string;

  @ApiProperty({ example: 5000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;
}

interface Party {
  company: string;
  party: { type: 'Customer' | 'Supplier'; name: string };
  account: string;
}

const billType = (type: Party['party']['type']) =>
  type === 'Customer' ? 'Sales Invoice' : 'Purchase Invoice';

const refuse = (message: string) =>
  new WrapperError(ErrorCode.ENGINE_VALIDATION_ERROR, message, HttpStatus.UNPROCESSABLE_ENTITY);

/** Is this advance already set against this bill? Makes a re-send harmless. */
async function isApplied(erp: ErpNextClient, use: AdvanceUseDto): Promise<boolean> {
  type Row = { reference_name?: string };
  const doc = await erp.getDoc<{ references?: Row[]; accounts?: Row[] }>(
    use.advanceType,
    use.advanceErpName,
  );
  if (!doc) throw refuse(`Accounting does not have the advance ${use.advanceErpName}`);
  return (doc.references ?? doc.accounts ?? []).some((r) => r.reference_name === use.invoiceErpName);
}

/**
 * Sets an advance against a bill with ERPNext's own reconciliation tool. That is what takes back
 * the GST paid on a service advance and counts the TDS already cut on a supplier advance.
 */
async function apply(erp: ErpNextClient, o: Party, use: AdvanceUseDto): Promise<void> {
  if (await isApplied(erp, use)) return;
  type Recon = {
    payments?: { reference_name: string }[];
    invoices?: { invoice_number: string }[];
    allocation?: { allocated_amount: number }[];
  };
  const found = await erp.runOnUnsavedDoc<Recon>(
    {
      doctype: 'Payment Reconciliation',
      name: 'Payment Reconciliation',
      company: o.company,
      party_type: o.party.type,
      party: o.party.name,
      receivable_payable_account: o.account,
      payment_name: use.advanceErpName,
      invoice_name: use.invoiceErpName,
    },
    'get_unreconciled_entries',
  );
  const payment = found.payments?.find((p) => p.reference_name === use.advanceErpName);
  const invoice = found.invoices?.find((i) => i.invoice_number === use.invoiceErpName);
  if (!payment || !invoice) {
    throw refuse(
      `Accounting cannot set ${use.advanceErpName} against ${use.invoiceErpName}: one of them has nothing left`,
    );
  }
  const allocated = await erp.runOnUnsavedDoc<Recon>(found, 'allocate_entries', {
    payments: [payment],
    invoices: [invoice],
  });
  const [row] = allocated.allocation ?? [];
  if (!row) throw refuse(`Accounting could not allocate ${use.advanceErpName}`);
  row.allocated_amount = use.amount;
  await erp.runOnUnsavedDoc(allocated, 'reconcile');
}

/** Takes an advance off a bill again (ERPNext's "Unreconcile Payment"). */
async function undo(erp: ErpNextClient, o: Party, use: AdvanceUseDto): Promise<void> {
  if (!(await isApplied(erp, use))) return;
  const doc = await erp.insertDoc<{ name: string }>('Unreconcile Payment', {
    company: o.company,
    voucher_type: use.advanceType,
    voucher_no: use.advanceErpName,
    allocations: [
      {
        reference_doctype: billType(o.party.type),
        reference_name: use.invoiceErpName,
        account: o.account,
        party_type: o.party.type,
        party: o.party.name,
        allocated_amount: use.amount,
      },
    ],
  });
  await erp.updateDoc('Unreconcile Payment', doc.name, { docstatus: 1 });
}

export async function syncAdvanceUses(
  erp: ErpNextClient,
  o: Party & { status: string; uses: AdvanceUseDto[] },
): Promise<void> {
  if (o.status !== 'SUBMITTED' && o.status !== 'CANCELLED') return;
  for (const use of o.uses) await (o.status === 'CANCELLED' ? undo : apply)(erp, o, use);
}

/**
 * An advance from the old software: the money moved there, so only the party's balance is booked,
 * against "Temporary Opening" like every opening figure. No GST.
 */
export async function syncOpeningAdvance(
  erp: ErpNextClient,
  o: Party & {
    postingDate: string;
    amount: number;
    code: string;
    status: string;
    erpName?: string | null;
    appRef?: string;
  },
): Promise<{ erpName: string }> {
  const known = o.erpName || (await findPosted(erp, 'Journal Entry', o.company, o.appRef));
  if (known) {
    const cur = await erp.getDoc<{ name: string; docstatus?: number }>('Journal Entry', known);
    if (cur) {
      if (o.status === 'CANCELLED' && cur.docstatus === 1)
        await erp.updateDoc('Journal Entry', cur.name, { docstatus: 2 });
      return { erpName: cur.name };
    }
  }
  if (o.status === 'CANCELLED') return { erpName: '' };
  await ensureFiscalYear(erp, o.postingDate);
  const temporary = await temporaryAccount(erp, o.company);
  const customer = o.party.type === 'Customer';
  const side = (credit: boolean) =>
    credit ? { credit_in_account_currency: o.amount } : { debit_in_account_currency: o.amount };
  const doc = await erp.insertDoc<{ name: string }>('Journal Entry', {
    voucher_type: 'Opening Entry',
    is_opening: 'Yes',
    company: o.company,
    posting_date: o.postingDate,
    user_remark: withAppRef(`${o.code}: advance from the old books`, o.appRef),
    accounts: [
      {
        account: o.account,
        party_type: o.party.type,
        party: o.party.name,
        is_advance: 'Yes',
        ...side(customer),
      },
      { account: temporary, ...side(!customer) },
    ],
  });
  if (o.status === 'SUBMITTED') await erp.updateDoc('Journal Entry', doc.name, { docstatus: 1 });
  return { erpName: doc.name };
}
