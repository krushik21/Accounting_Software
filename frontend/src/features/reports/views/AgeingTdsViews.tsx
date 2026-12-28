import { formatDate } from '@/lib/date';
import type { TdsByCustomer, TdsDeducted, TdsReport } from '../types';
import { ReportTable, Tiles, type Col } from './ReportTable';

export function TdsView({ data }: { data: TdsReport }) {
  const deducted: Col<TdsDeducted>[] = [
    { h: 'Number', v: (r) => r.code },
    { h: 'Supplier bill no.', v: (r) => r.billNo },
    { h: 'Date', v: (r) => formatDate(r.postingDate) },
    { h: 'Supplier / voucher note', v: (r) => r.supplier.name },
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
            note: 'from supplier bills and journal vouchers',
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
        title="TDS to deposit with the government"
        rows={data.deducted}
        cols={deducted}
        file="tds-deducted"
        emptyText="No TDS to deposit in this period."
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
