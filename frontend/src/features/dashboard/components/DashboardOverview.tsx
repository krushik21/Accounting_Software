'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDownRight, ArrowUpRight, IndianRupee, ReceiptText, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { DateDisplay } from '@/components/common/DateDisplay';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataTable } from '@/components/tables/DataTable';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface CashflowPoint {
  month: string;
  sales: number;
  purchases: number;
}

interface FoundationPreviewRow {
  id: string;
  voucherNo: string;
  party: string;
  type: string;
  date: string;
  amount: number;
  status: string;
}

const SAMPLE_CASHFLOW: CashflowPoint[] = [
  { month: 'Oct', sales: 1450000, purchases: 920000 },
  { month: 'Nov', sales: 1680000, purchases: 1040000 },
  { month: 'Dec', sales: 1920000, purchases: 1180000 },
  { month: 'Jan', sales: 1750000, purchases: 990000 },
  { month: 'Feb', sales: 2140000, purchases: 1260000 },
  { month: 'Mar', sales: 2420000, purchases: 1390000 },
];

const PREVIEW_VOUCHERS: FoundationPreviewRow[] = [
  {
    id: '1',
    voucherNo: 'SI-2026-0104',
    party: 'Arvind Textiles Pvt Ltd',
    type: 'Sales Invoice',
    date: '2026-12-15',
    amount: 245800,
    status: 'SUBMITTED',
  },
  {
    id: '2',
    voucherNo: 'PI-2026-0089',
    party: 'Surat Yarn Mills',
    type: 'Purchase Invoice',
    date: '2026-12-14',
    amount: 148200,
    status: 'PAID',
  },
  {
    id: '3',
    voucherNo: 'SI-2026-0103',
    party: 'Raymond Retail Guild',
    type: 'Sales Invoice',
    date: '2026-12-12',
    amount: 92500,
    status: 'PENDING',
  },
];

const COLUMNS: ColumnDef<FoundationPreviewRow, unknown>[] = [
  {
    accessorKey: 'voucherNo',
    header: 'Voucher #',
    cell: ({ row }) => (
      <span className="font-mono text-xs font-semibold text-blue-700">
        {row.original.voucherNo}
      </span>
    ),
  },
  {
    accessorKey: 'party',
    header: 'Party',
    cell: ({ row }) => <span className="font-medium text-slate-900">{row.original.party}</span>,
  },
  {
    accessorKey: 'type',
    header: 'Type',
  },
  {
    accessorKey: 'date',
    header: 'Date',
    cell: ({ row }) => <DateDisplay value={row.original.date} />,
  },
  {
    accessorKey: 'amount',
    header: () => <div className="text-right">Amount</div>,
    cell: ({ row }) => (
      <div className="text-right">
        <CurrencyDisplay amount={row.original.amount} />
      </div>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

export function DashboardOverview() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting Overview"
        description="Foundation shell ready — connect live backend KPIs and registers in Phase 2 & 3."
        actions={
          <>
            <Button variant="outline" size="sm">
              GSTR-1 / 3B
            </Button>
            <Button size="sm">New Sales Invoice</Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Total Receivables</CardDescription>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <ArrowUpRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-slate-900">
              <CurrencyDisplay amount={1845200} />
            </div>
            <p className="mt-1 text-xs text-slate-500">Sample preview — awaiting live API</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Total Payables</CardDescription>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <ArrowDownRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-slate-900">
              <CurrencyDisplay amount={912450} />
            </div>
            <p className="mt-1 text-xs text-slate-500">Sample preview — awaiting live API</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Net GST Payable</CardDescription>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <ReceiptText className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-slate-900">
              <CurrencyDisplay amount={142800} />
            </div>
            <p className="mt-1 text-xs text-slate-500">Output tax less eligible ITC</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Cash & Bank Balance</CardDescription>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Wallet className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold text-slate-900">
              <CurrencyDisplay amount={2680000} />
            </div>
            <p className="mt-1 flex items-center gap-1 text-xs text-emerald-600">
              <IndianRupee className="h-3 w-3" />
              Reconciled with ERPNext
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Sales vs Purchases Trend</CardTitle>
            <CardDescription>Monthly voucher volume (INR)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={SAMPLE_CASHFLOW} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="sales" name="Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="#93c5fd" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Foundation Checklist</CardTitle>
            <CardDescription>Phase 1 architecture status</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <span className="text-slate-700">White + Blue Design System</span>
              <StatusBadge status="READY" />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Centralized Axios + Error Normalizer</span>
              <StatusBadge status="READY" />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <span className="text-slate-700">TanStack DataTable + Pagination</span>
              <StatusBadge status="READY" />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <span className="text-slate-700">Auth BFF & Business Modules</span>
              <StatusBadge status="PENDING" label="Phase 2–3" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Recent Accounting Vouchers (Preview)
        </h2>
        <DataTable data={PREVIEW_VOUCHERS} columns={COLUMNS} />
      </div>
    </div>
  );
}
