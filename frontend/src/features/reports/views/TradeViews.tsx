import { formatDate } from '@/lib/date';
import type { DueRow, Outstanding, Register, RegisterRow } from '../types';
import { ReportTable, Tiles, type Col } from './ReportTable';

const party = (r: { supplier?: { name: string }; customer?: { name: string } }) =>
  (r.supplier ?? r.customer)?.name;

export function RegisterView({ data, side }: { data: Register; side: 'sales' | 'purchase' }) {
  const purchase = side === 'purchase';
  const s = data.summary;
  const notes = (purchase ? data.debitNotes : data.creditNotes) ?? [];
  const cols: Col<RegisterRow>[] = [
    { h: 'Number', v: (r) => r.code },
    ...(purchase ? [{ h: 'Supplier bill no.', v: (r: RegisterRow) => r.billNo }] : []),
    { h: 'Date', v: (r) => formatDate(r.postingDate) },
    { h: purchase ? 'Supplier' : 'Customer', v: party },
    { h: 'Before GST', v: (r) => r.subtotal, money: true },
    { h: 'CGST', v: (r) => r.cgstAmount, money: true },
    { h: 'SGST', v: (r) => r.sgstAmount, money: true },
    { h: 'IGST', v: (r) => r.igstAmount, money: true },
    ...(purchase
      ? [{ h: 'TDS kept back', v: (r: RegisterRow) => r.tdsAmount ?? 0, money: true }]
      : []),
    { h: 'Total', v: (r) => r.totalAmount, money: true },
  ];
  const noteCols = cols.filter((c) => c.h !== 'TDS kept back' && c.h !== 'Supplier bill no.');
  return (
    <div className="space-y-6">
      <Tiles
        items={
          purchase
            ? [
                {
                  label: 'Bills',
                  value: s.grossPurchases ?? 0,
                  note: `${s.invoiceCount ?? 0} bills`,
                },
                {
                  label: 'Debit notes',
                  value: s.debitNotesTotal ?? 0,
                  note: `${s.debitNoteCount ?? 0} notes`,
                },
                {
                  label: 'Net purchases',
                  value: s.netPurchases ?? 0,
                  note: 'bills minus debit notes',
                },
              ]
            : [
                {
                  label: 'Invoices',
                  value: s.grossSales ?? 0,
                  note: `${s.invoiceCount ?? 0} invoices`,
                },
                {
                  label: 'Credit notes',
                  value: s.creditNotesTotal ?? 0,
                  note: `${s.creditNoteCount ?? 0} notes`,
                },
                { label: 'Net sales', value: s.netSales ?? 0, note: 'invoices minus credit notes' },
              ]
        }
      />
      <ReportTable
        title={purchase ? 'Bills' : 'Invoices'}
        rows={data.invoices}
        cols={cols}
        file={`${side}-register`}
      />
      <ReportTable
        title={purchase ? 'Debit notes' : 'Credit notes'}
        rows={notes}
        cols={noteCols}
        file={`${side}-register-notes`}
        emptyText="No notes in this period."
      />
    </div>
  );
}

export function OutstandingView({ data }: { data: Outstanding }) {
  const cols = (purchase: boolean): Col<DueRow>[] => [
    { h: 'Number', v: (r) => r.code },
    ...(purchase ? [{ h: 'Supplier bill no.', v: (r: DueRow) => r.billNo }] : []),
    { h: purchase ? 'Supplier' : 'Customer', v: party },
    { h: 'Date', v: (r) => formatDate(r.postingDate) },
    { h: 'Total', v: (r) => r.totalAmount, money: true },
    { h: 'Paid', v: (r) => r.paidAmount, money: true },
    { h: 'Still due', v: (r) => r.outstandingAmount, money: true },
  ];
  return (
    <div className="space-y-6">
      <Tiles
        items={[
          { label: 'Customers owe you', value: data.totalReceivable },
          { label: 'You owe suppliers', value: data.totalPayable },
          {
            label: 'Net',
            value: data.totalReceivable - data.totalPayable,
            note: 'positive = more to receive',
          },
        ]}
      />
      <ReportTable
        title="To receive from customers"
        rows={data.receivables}
        cols={cols(false)}
        file="receivables"
        emptyText="No customer owes you anything."
      />
      <ReportTable
        title="To pay to suppliers"
        rows={data.payables}
        cols={cols(true)}
        file="payables"
        emptyText="You owe no supplier anything."
      />
    </div>
  );
}
