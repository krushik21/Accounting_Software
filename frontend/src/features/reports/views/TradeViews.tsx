import { formatDate } from '@/lib/date';
import type { CreditRow, DueRow, Outstanding, Register, RegisterRow } from '../types';
import { ReportTable, Tiles, type Col } from './ReportTable';

/** What the registers and dues need to show one page of each of their two tables. */
export interface TwoPager {
  page: number;
  page2: number;
  pageSize: number;
  setPage: (n: number) => void;
  setPage2: (n: number) => void;
  setPageSize: (n: number) => void;
  /** Every row of the report, for the CSV download. */
  loadAll: () => Promise<unknown>;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const party = (r: { supplier?: { name: string }; customer?: { name: string } }) =>
  (r.supplier ?? r.customer)?.name;

export function RegisterView({
  data,
  side,
  pager,
}: {
  data: Register;
  side: 'sales' | 'purchase';
  pager: TwoPager;
}) {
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
                  note: plural(s.invoiceCount ?? 0, 'bill', 'bills'),
                },
                {
                  label: 'Debit notes',
                  value: s.debitNotesTotal ?? 0,
                  note: plural(s.debitNoteCount ?? 0, 'note', 'notes'),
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
                  note: plural(s.invoiceCount ?? 0, 'invoice', 'invoices'),
                },
                {
                  label: 'Credit notes',
                  value: s.creditNotesTotal ?? 0,
                  note: plural(s.creditNoteCount ?? 0, 'note', 'notes'),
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
        server={{
          page: pager.page,
          pageSize: pager.pageSize,
          total: data.invoicesTotal ?? data.invoices.length,
          onPage: pager.setPage,
          onPageSize: pager.setPageSize,
        }}
        loadAll={async () => ((await pager.loadAll()) as Register).invoices}
      />
      <ReportTable
        title={purchase ? 'Debit notes' : 'Credit notes'}
        rows={notes}
        cols={noteCols}
        file={`${side}-register-notes`}
        emptyText="No notes in this period."
        server={{
          page: pager.page2,
          pageSize: pager.pageSize,
          total: data.notesTotal ?? notes.length,
          onPage: pager.setPage2,
          onPageSize: pager.setPageSize,
        }}
        loadAll={async () => {
          const all = (await pager.loadAll()) as Register;
          return (purchase ? all.debitNotes : all.creditNotes) ?? [];
        }}
      />
    </div>
  );
}

const creditCols = (who: string): Col<CreditRow>[] => [
  { h: who, v: (r) => (r.party ? `${r.party.name} (${r.party.code})` : '') },
  { h: 'Bills / invoices', v: (r) => r.invoices, num: true },
  { h: 'Credit', v: (r) => r.creditAmount, money: true },
];

export function OutstandingView({ data, pager }: { data: Outstanding; pager: TwoPager }) {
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
          ...(data.totalSupplierCredit
            ? [
                {
                  label: 'Credit with suppliers',
                  value: data.totalSupplierCredit,
                  note: 'they owe you (a note or payment was more than the bill)',
                },
              ]
            : []),
          ...(data.totalCustomerCredit
            ? [
                {
                  label: 'Credit with customers',
                  value: data.totalCustomerCredit,
                  note: 'you owe them a refund or adjustment',
                },
              ]
            : []),
        ]}
      />
      <ReportTable
        title="To receive from customers"
        rows={data.receivables}
        cols={cols(false)}
        file="receivables"
        emptyText="No customer owes you anything."
        server={{
          page: pager.page,
          pageSize: pager.pageSize,
          total: data.receivablesCount ?? data.receivables.length,
          onPage: pager.setPage,
          onPageSize: pager.setPageSize,
        }}
        loadAll={async () => ((await pager.loadAll()) as Outstanding).receivables}
      />
      <ReportTable
        title="To pay to suppliers"
        rows={data.payables}
        cols={cols(true)}
        file="payables"
        emptyText="You owe no supplier anything."
        server={{
          page: pager.page2,
          pageSize: pager.pageSize,
          total: data.payablesCount ?? data.payables.length,
          onPage: pager.setPage2,
          onPageSize: pager.setPageSize,
        }}
        loadAll={async () => ((await pager.loadAll()) as Outstanding).payables}
      />
      {data.supplierCredits?.length ? (
        <ReportTable
          title="Credit with suppliers (they owe you)"
          rows={data.supplierCredits}
          cols={creditCols('Supplier')}
          file="supplier-credit"
        />
      ) : null}
      {data.customerCredits?.length ? (
        <ReportTable
          title="Credit with customers (you owe them)"
          rows={data.customerCredits}
          cols={creditCols('Customer')}
          file="customer-credit"
        />
      ) : null}
    </div>
  );
}
