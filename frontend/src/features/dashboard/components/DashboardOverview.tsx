'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, ReceiptText, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { DateDisplay } from '@/components/common/DateDisplay';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { financialYear, iso } from '@/features/reports/dates';
import { LoadDemoDataButton } from './LoadDemoDataButton';
import { reportsApi } from '@/features/reports/api';
import type { Gstr3b, Outstanding, Register, RegisterRow } from '@/features/reports/types';
import { formatINR } from '@/lib/currency';

const MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

/** Sum of amounts before GST per financial-year month (Apr = 0 ... Mar = 11). */
function byMonth(rows: RegisterRow[]): number[] {
  const out = new Array<number>(12).fill(0);
  for (const r of rows) {
    const m = Number(r.postingDate.slice(5, 7));
    out[(m + 8) % 12] += r.subtotal;
  }
  return out;
}

interface Recent {
  id: string;
  code: string;
  party: string;
  type: 'Sales invoice' | 'Purchase invoice';
  date: string;
  amount: number;
  due: number;
}

function Kpi({
  label,
  icon,
  value,
  note,
}: {
  label: string;
  icon: React.ReactNode;
  value: number;
  note: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardDescription>{label}</CardDescription>
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          {icon}
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold text-slate-900">
          <CurrencyDisplay amount={value} />
        </div>
        <p className="mt-1 text-xs text-slate-500">{note}</p>
      </CardContent>
    </Card>
  );
}

export function DashboardOverview() {
  const fy = useMemo(() => financialYear(), []);
  const monthStart = useMemo(() => {
    const d = new Date();
    return {
      from: iso(new Date(d.getFullYear(), d.getMonth(), 1)),
      to: iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
    };
  }, []);

  const range = { fromDate: fy.from, toDate: fy.to, all: 'true' };
  const sales = useQuery({
    queryKey: ['dash', 'sales', fy],
    queryFn: () => reportsApi.get<Register>('sales-register', range),
  });
  const purchases = useQuery({
    queryKey: ['dash', 'purchases', fy],
    queryFn: () => reportsApi.get<Register>('purchase-register', range),
  });
  const owed = useQuery({
    queryKey: ['dash', 'owed'],
    queryFn: () => reportsApi.get<Outstanding>('party-outstanding', { all: 'true' }),
  });
  const gst = useQuery({
    queryKey: ['dash', 'gst', monthStart],
    queryFn: () =>
      reportsApi.get<Gstr3b>('gstr-3b', { fromDate: monthStart.from, toDate: monthStart.to }),
  });

  const chart = useMemo(() => {
    const s = byMonth(sales.data?.invoices ?? []);
    const p = byMonth(purchases.data?.invoices ?? []);
    return MONTHS.map((month, i) => ({ month, sales: s[i], purchases: p[i] }));
  }, [sales.data, purchases.data]);

  const recent = useMemo<Recent[]>(() => {
    const rows: Recent[] = [
      ...(sales.data?.invoices ?? []).map((r) => ({
        id: r.id,
        code: r.code,
        party: r.customer?.name ?? '',
        type: 'Sales invoice' as const,
        date: r.postingDate,
        amount: r.totalAmount,
        due: r.outstandingAmount ?? 0,
      })),
      ...(purchases.data?.invoices ?? []).map((r) => ({
        id: r.id,
        code: r.code,
        party: r.supplier?.name ?? '',
        type: 'Purchase invoice' as const,
        date: r.postingDate,
        amount: r.totalAmount,
        due: r.outstandingAmount ?? 0,
      })),
    ];
    return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  }, [sales.data, purchases.data]);

  const loading = sales.isLoading || purchases.isLoading || owed.isLoading || gst.isLoading;
  const failed = sales.error ?? purchases.error ?? owed.error ?? gst.error;
  const refetchAll = () =>
    void Promise.all([sales.refetch(), purchases.refetch(), owed.refetch(), gst.refetch()]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description={`Your books for the financial year ${fy.from.slice(0, 4)}-${fy.to.slice(2, 4)}, straight from the saved documents.`}
        actions={
          <>
            <Link href="/reports" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Reports
            </Link>
            <Link href="/sales" className={buttonVariants({ size: 'sm' })}>
              Sales
            </Link>
          </>
        }
      />

      <LoadDemoDataButton />

      {loading ? (
        <LoadingState label="Loading your figures..." />
      ) : failed ? (
        <ErrorState
          message={failed instanceof Error ? failed.message : 'Please try again.'}
          onRetry={refetchAll}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              label="Customers owe you"
              icon={<ArrowUpRight className="h-4 w-4" />}
              value={owed.data?.totalReceivable ?? 0}
              note="Unpaid sales invoices, all dates"
            />
            <Kpi
              label="You owe suppliers"
              icon={<ArrowDownRight className="h-4 w-4" />}
              value={owed.data?.totalPayable ?? 0}
              note="Unpaid purchase bills, all dates"
            />
            <Kpi
              label="GST to pay this month"
              icon={<ReceiptText className="h-4 w-4" />}
              value={gst.data?.netTaxPayable.total ?? 0}
              note="Tax charged on sales less tax you can claim back"
            />
            <Kpi
              label="Sales this financial year"
              icon={<Wallet className="h-4 w-4" />}
              value={sales.data?.summary.netSales ?? 0}
              note="After credit notes, with GST"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Sales and purchases by month</CardTitle>
              <CardDescription>Amount before GST, April to March (₹)</CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => formatINR(v).replace(/\.00$/, '')}
                    width={90}
                  />
                  <Tooltip formatter={(v) => formatINR(Number(v))} />
                  <Bar dataKey="sales" name="Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="purchases" name="Purchases" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Latest invoices</CardTitle>
              <CardDescription>The 8 most recent sales and purchase invoices</CardDescription>
            </CardHeader>
            <CardContent>
              {recent.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No invoices yet in this financial year.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                        <th className="py-2 pr-3">Number</th>
                        <th className="px-3 py-2">Party</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                        <th className="py-2 pl-3 text-right">Still due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((r) => (
                        <tr key={r.id} className="border-b border-slate-100 last:border-0">
                          <td className="py-2 pr-3 font-mono text-xs font-semibold text-blue-700">
                            {r.code}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900">{r.party}</td>
                          <td className="px-3 py-2 text-slate-600">{r.type}</td>
                          <td className="px-3 py-2">
                            <DateDisplay value={r.date} />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <CurrencyDisplay amount={r.amount} />
                          </td>
                          <td className="py-2 pl-3 text-right">
                            <CurrencyDisplay amount={r.due} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
