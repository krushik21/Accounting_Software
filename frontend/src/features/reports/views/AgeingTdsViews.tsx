import { formatDate } from '@/lib/date';
import type { AgeRow, Ageing, TdsByCustomer, TdsDeducted, TdsReport } from '../types';
import { ReportTable, Tiles, type Col } from './ReportTable';

const ageCols = (who: string): Col<AgeRow>[] => [
  { h: who, v: (r) => `${r.party.name} (${r.party.code})` },
  { h: '0–30 days', v: (r) => r.current, money: true },
  { h: '31–60 days', v: (r) => r.days31to60, money: true },
  { h: '61–90 days', v: (r) => r.days61to90, money: true },
  { h: 'Over 90 days', v: (r) => r.over90, money: true },
  { h: 'Total due', v: (r) => r.total, money: true },
];

export function AgeingView({ data }: { data: Ageing }) {
  const r = data.receivables.totals;
  const p = data.payables.totals;
  return (
    <div className="space-y-6">
      <Tiles
        items={[
          { label: 'Customers owe you', value: r.total },
          { label: 'Customers owe, over 90 days old', value: r.over90, note: 'chase these first' },
          { label: 'You owe suppliers', value: p.total },
          { label: 'You owe, over 90 days old', value: p.over90, note: 'long overdue' },
        ]}
      />
      <p className="text-xs text-slate-500">
        Age = days from the invoice date up to {formatDate(data.asOn)}. Amounts are what is still
        unpaid today.
      </p>
      <ReportTable
        title="Customers: what they owe, by age"
        rows={data.receivables.rows}
        cols={ageCols('Customer')}
        file="ageing-receivables"
        emptyText="No customer owes you anything."
      />
      <ReportTable
        title="Suppliers: what you owe, by age"
        rows={data.payables.rows}
        cols={ageCols('Supplier')}
        file="ageing-payables"
        emptyText="You owe no supplier anything."
      />
    </div>
  );
}

export function TdsView({ data }: { data: TdsReport }) {
  const deducted: Col<TdsDeducted>[] = [
    { h: 'Bill', v: (r) => r.code },
    { h: 'Supplier bill no.', v: (r) => r.billNo },
    { h: 'Date', v: (r) => formatDate(r.postingDate) },
    { h: 'Supplier', v: (r) => r.supplier.name },
    { h: 'PAN', v: (r) => r.pan },
    { h: 'Section', v: (r) => r.section },
    { h: 'Taxable value', v: (r) => r.taxableValue, money: true },
    { h: 'TDS kept back', v: (r) => r.tdsAmount, money: true },
    { h: 'Deposit by', v: (r) => formatDate(r.depositDueDate) },
  ];
  const claim: Col<TdsByCustomer>[] = [
    { h: 'Receipt', v: (r) => r.paymentCode },
    { h: 'Date', v: (r) => formatDate(r.postingDate) },
    { h: 'Customer', v: (r) => r.customer.name },
    { h: 'Invoice', v: (r) => r.invoiceCode },
    { h: 'TDS they kept back', v: (r) => r.tdsAmount, money: true },
  ];
  return (
    <div className="space-y-6">
      <Tiles
        items={[
          {
            label: 'TDS to deposit',
            value: data.summary.tdsToDeposit,
            note: 'held back from suppliers',
          },
          {
            label: 'TDS to claim',
            value: data.summary.tdsClaimable,
            note: 'held back by customers',
          },
        ]}
      />
      <ReportTable
        title="By section"
        rows={data.bySection}
        cols={[
          { h: 'Section', v: (r) => r.section },
          { h: 'Bills', v: (r) => r.bills, num: true },
          { h: 'Taxable value', v: (r) => r.taxableValue, money: true },
          { h: 'TDS', v: (r) => r.tdsAmount, money: true },
        ]}
        file="tds-by-section"
        emptyText="No TDS was held back in this period."
      />
      <ReportTable
        title="Held back from suppliers (deposit with the government)"
        rows={data.deducted}
        cols={deducted}
        file="tds-deducted"
        emptyText="No supplier bill had TDS in this period."
      />
      <ReportTable
        title="Held back by customers (claim as credit)"
        rows={data.byCustomers}
        cols={claim}
        file="tds-by-customers"
        emptyText="No customer held back TDS in this period."
      />
    </div>
  );
}
