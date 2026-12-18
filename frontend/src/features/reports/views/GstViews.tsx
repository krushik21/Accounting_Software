import { formatDate } from '@/lib/date';
import { formatINR } from '@/lib/currency';
import type { Gstr1, Gstr3b, GstRow, HsnRow, HsnSummary } from '../types';
import { ReportTable, Tiles, type Col } from './ReportTable';

const hsnCols: Col<HsnRow>[] = [
  { h: 'HSN code', v: (r) => r.hsnCode },
  { h: 'Description', v: (r) => r.description },
  { h: 'Unit', v: (r) => r.uom },
  { h: 'Quantity', v: (r) => r.totalQty, num: true },
  { h: 'Taxable value', v: (r) => r.taxableValue, money: true },
  { h: 'CGST', v: (r) => r.cgst, money: true },
  { h: 'SGST', v: (r) => r.sgst, money: true },
  { h: 'IGST', v: (r) => r.igst, money: true },
];

export function HsnView({ data }: { data: HsnSummary }) {
  return (
    <div className="space-y-6">
      <ReportTable title="Sales by HSN" rows={data.outward} cols={hsnCols} file="hsn-sales" />
      <ReportTable
        title="Purchases by HSN"
        rows={data.inward}
        cols={hsnCols}
        file="hsn-purchases"
      />
    </div>
  );
}

export function Gstr1View({ data }: { data: Gstr1 }) {
  const cols = (note: boolean, gstin: boolean): Col<GstRow>[] => [
    { h: note ? 'Note no.' : 'Invoice no.', v: (r) => r.code },
    ...(note ? [{ h: 'Against invoice', v: (r: GstRow) => r.againstInvoice }] : []),
    { h: 'Date', v: (r) => formatDate(r.postingDate) },
    { h: 'Customer', v: (r) => r.customerName },
    ...(gstin ? [{ h: 'GSTIN', v: (r: GstRow) => r.gstin }] : []),
    { h: 'Taxable value', v: (r) => r.taxableValue, money: true },
    { h: 'CGST', v: (r) => r.cgst, money: true },
    { h: 'SGST', v: (r) => r.sgst, money: true },
    { h: 'IGST', v: (r) => r.igst, money: true },
    {
      h: note ? 'Note value' : 'Invoice value',
      v: (r) => (note ? r.noteValue : r.invoiceValue),
      money: true,
    },
  ];
  return (
    <div className="space-y-6">
      <ReportTable
        title="B2B: sales to GST-registered customers"
        rows={data.b2b}
        cols={cols(false, true)}
        file="gstr1-b2b"
      />
      <ReportTable
        title="B2C: sales to customers without GSTIN"
        rows={data.b2c}
        cols={cols(false, false)}
        file="gstr1-b2c"
      />
      <ReportTable
        title="Credit notes"
        rows={data.cdnr}
        cols={cols(true, true)}
        file="gstr1-credit-notes"
      />
      <ReportTable
        title="HSN summary of sales"
        rows={data.hsnSummary}
        cols={hsnCols}
        file="gstr1-hsn"
      />
    </div>
  );
}

interface Line {
  label: string;
  hint: string;
  taxable?: number;
  cgst: number;
  sgst: number;
  igst: number;
}

export function Gstr3bView({ data }: { data: Gstr3b }) {
  const rc = data.inwardReverseCharge;
  const blocked = data.blockedItc ?? { cgst: 0, sgst: 0, igst: 0 };
  const lines: Line[] = [
    {
      label: 'GST on your sales',
      hint: 'Sales invoices minus credit notes',
      taxable: data.outwardSupplies.taxableValue,
      ...data.outwardSupplies,
    },
    {
      label: 'Input credit you can claim',
      hint: 'GST paid on purchases for the business, minus debit notes',
      ...data.eligibleItc,
    },
    {
      label: 'Net GST to pay',
      hint: 'Sales GST minus input credit. A minus sign means credit is left over.',
      ...data.netTaxPayable,
    },
  ];
  const total = (l: Line) => l.cgst + l.sgst + l.igst;
  const cols: Col<Line>[] = [
    { h: 'What', v: (l) => l.label },
    { h: 'Meaning', v: (l) => l.hint },
    { h: 'Taxable value', v: (l) => l.taxable ?? '', money: true },
    { h: 'CGST', v: (l) => l.cgst, money: true },
    { h: 'SGST', v: (l) => l.sgst, money: true },
    { h: 'IGST', v: (l) => l.igst, money: true },
    { h: 'Total', v: total, money: true },
  ];
  const blockedTotal = blocked.cgst + blocked.sgst + blocked.igst;
  const net = data.netTaxPayable.total;
  return (
    <div className="space-y-6">
      <Tiles
        items={[
          {
            label: net >= 0 ? 'GST to pay' : 'Credit left over',
            value: Math.abs(net),
            note: net >= 0 ? 'sales GST minus input credit' : 'carries forward to the next period',
          },
          {
            label: 'Reverse-charge GST to pay in cash',
            value: data.reverseChargePayableInCash ?? 0,
            note: `${rc.count} bill${rc.count === 1 ? '' : 's'} where you pay the GST yourself`,
          },
          {
            label: 'GST you cannot claim',
            value: blockedTotal,
            note: 'on blocked purchases: a cost, not credit',
          },
        ]}
      />
      <ReportTable title="Summary" rows={lines} cols={cols} file="gstr3b" />
      <p className="text-sm text-slate-600">
        Reverse charge: GST on {rc.count} bill{rc.count === 1 ? '' : 's'} (
        {formatINR(rc.taxableValue)} taxable) is paid by you directly, in cash, and is not set off
        against the credit above. The matching credit, if allowed, is already in &quot;Input credit
        you can claim&quot;.
      </p>
    </div>
  );
}
