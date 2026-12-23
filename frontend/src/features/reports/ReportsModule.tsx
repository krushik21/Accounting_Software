'use client';

import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { FormField } from '@/components/forms/FormField';
import { Input } from '@/components/ui/input';
import { useParties } from '@/features/parties/hooks/useParties';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ApiClientError } from '@/services/api/api-error';
import { reportsApi } from './api';
import { UnsyncedWarning } from './UnsyncedWarning';
import { GROUPS, REPORTS, type ReportDef } from './config';
import { financialYear, PRESETS, presetRange, type Range } from './dates';
import type {
  Ageing,
  ErpReport,
  Gstr1,
  Gstr3b,
  HsnSummary,
  Outstanding,
  Register,
  TdsReport,
} from './types';
import { AgeingView, TdsView } from './views/AgeingTdsViews';
import { ErpReportView } from './views/ErpReportView';
import { Gstr1View, Gstr3bView, HsnView } from './views/GstViews';
import { OutstandingView, RegisterView, type TwoPager } from './views/TradeViews';

const pill = (on: boolean) =>
  cn(
    'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
    on
      ? 'bg-blue-600 text-white shadow-xs'
      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
  );

/** Reports the server cuts into pages (each has two tables). */
const PAGED = new Set(['sales-register', 'purchase-register', 'party-outstanding']);

type LedgerParty = { type: '' | 'Customer' | 'Supplier'; id: string };

/** Customers or suppliers to pick from (inactive ones too: their history still matters). */
function PartyPicker({
  type,
  value,
  onChange,
}: {
  type: 'Customer' | 'Supplier';
  value: string;
  onChange: (id: string) => void;
}) {
  const { data, isLoading } = useParties(type === 'Customer' ? 'customer' : 'supplier', {
    pageSize: 200,
  });
  return (
    <Select
      id="ledger-party"
      value={value}
      disabled={isLoading}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{isLoading ? 'Loading…' : `All ${type.toLowerCase()}s`}</option>
      {(data?.parties ?? []).map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} ({p.code})
        </option>
      ))}
    </Select>
  );
}

function View({ def, data, pager }: { def: ReportDef; data: unknown; pager: TwoPager }) {
  switch (def.id) {
    case 'sales-register':
      return <RegisterView data={data as Register} side="sales" pager={pager} />;
    case 'purchase-register':
      return <RegisterView data={data as Register} side="purchase" pager={pager} />;
    case 'party-outstanding':
      return <OutstandingView data={data as Outstanding} pager={pager} />;
    case 'ageing':
      return <AgeingView data={data as Ageing} />;
    case 'tds':
      return <TdsView data={data as TdsReport} />;
    case 'gstr-1':
      return <Gstr1View data={data as Gstr1} />;
    case 'gstr-3b':
      return <Gstr3bView data={data as Gstr3b} />;
    case 'hsn-summary':
      return <HsnView data={data as HsnSummary} />;
    default:
      return <ErpReportView data={data as ErpReport} file={def.id} />;
  }
}

export function ReportsModule() {
  const [group, setGroup] = useState(GROUPS[0]!.id);
  const [reportId, setReportId] = useState(REPORTS[0]!.id);
  const [range, setRange] = useState<Range>(financialYear());
  const [party, setParty] = useState<LedgerParty>({ type: '', id: '' });

  const inGroup = REPORTS.filter((r) => r.group === group);
  const def = REPORTS.find((r) => r.id === reportId) ?? inGroup[0]!;
  const rangeOk = !def.dates || (range.from !== '' && range.to !== '' && range.from <= range.to);

  // Registers and dues come from our own database a page at a time (two tables, two pages).
  const paged = PAGED.has(def.id);
  const scope = JSON.stringify([def.id, range]);
  const [pg, setPg] = useState({ scope, page: 1, page2: 1, pageSize: 25 });
  const page = pg.scope === scope ? pg.page : 1;
  const page2 = pg.scope === scope ? pg.page2 : 1;
  const pageSize = pg.pageSize;
  const baseParams = {
    ...(def.dates ? { fromDate: range.from, toDate: range.to } : {}),
    ...(def.id === 'general-ledger' && party.type
      ? { partyType: party.type, partyId: party.id || undefined }
      : {}),
  };
  const pager: TwoPager = {
    page,
    page2,
    pageSize,
    setPage: (n) => setPg({ scope, page: n, page2, pageSize }),
    setPage2: (n) => setPg({ scope, page, page2: n, pageSize }),
    setPageSize: (n) => setPg({ scope, page: 1, page2: 1, pageSize: n }),
    loadAll: () => reportsApi.get<unknown>(def.path, { ...baseParams, all: 'true' }),
  };

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [
      'report',
      def.id,
      def.dates ? range : null,
      def.id === 'general-ledger' ? party : null,
      paged ? [page, page2, pageSize] : null,
    ],
    queryFn: () =>
      reportsApi.get<unknown>(
        def.path,
        paged
          ? {
              ...baseParams,
              page: String(page),
              page2: String(page2),
              pageSize: String(pageSize),
            }
          : baseParams,
      ),
    enabled: rangeOk,
    // keep the old figures on screen while new dates load, but never another report's data
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[1] === def.id ? prev : undefined),
  });
  const apiErr = error instanceof ApiClientError ? error : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Registers, dues, GST returns and the books, worked out from your documents. Each table can be downloaded as a CSV for Excel."
      />

      <UnsyncedWarning />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            className={pill(g.id === group)}
            onClick={() => {
              setGroup(g.id);
              setReportId(REPORTS.find((r) => r.group === g.id)!.id);
            }}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {inGroup.map((r) => (
          <button
            key={r.id}
            type="button"
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-sm transition-colors',
              r.id === def.id
                ? 'border-blue-600 bg-blue-50 font-medium text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
            )}
            onClick={() => setReportId(r.id)}
          >
            {r.title}
          </button>
        ))}
      </div>

      <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-700">{def.about}</p>
        {def.caution ? (
          <p className="flex items-start gap-1.5 text-sm text-amber-800">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            {def.caution}
          </p>
        ) : null}
      </div>

      {def.dates ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <FormField label="From" htmlFor="from" className="w-44">
            <Input
              id="from"
              type="date"
              value={range.from}
              onChange={(e) => setRange({ ...range, from: e.target.value })}
            />
          </FormField>
          <FormField
            label="To"
            htmlFor="to"
            className="w-44"
            error={rangeOk ? undefined : 'Pick a start date on or before the end date'}
          >
            <Input
              id="to"
              type="date"
              value={range.to}
              onChange={(e) => setRange({ ...range, to: e.target.value })}
            />
          </FormField>
          <div className="flex flex-wrap gap-1.5 pb-0.5">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setRange(presetRange(p))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
              >
                {p}
              </button>
            ))}
          </div>
          {isFetching && !isLoading ? (
            <span className="pb-2 text-xs text-slate-500">Updating…</span>
          ) : null}
        </div>
      ) : null}

      {def.id === 'general-ledger' ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <FormField label="Whose ledger" htmlFor="ledger-type" className="w-52">
            <Select
              id="ledger-type"
              value={party.type}
              onChange={(e) => setParty({ type: e.target.value as LedgerParty['type'], id: '' })}
            >
              <option value="">All accounts</option>
              <option value="Customer">One customer</option>
              <option value="Supplier">One supplier</option>
            </Select>
          </FormField>
          {party.type ? (
            <FormField label={party.type} htmlFor="ledger-party" className="w-72">
              <PartyPicker
                type={party.type}
                value={party.id}
                onChange={(id) => setParty({ ...party, id })}
              />
            </FormField>
          ) : null}
        </div>
      ) : null}

      {!rangeOk ? null : isLoading ? (
        <LoadingState label="Preparing the report..." />
      ) : error || data === undefined ? (
        <ErrorState
          message={apiErr?.message ?? 'Unable to prepare this report.'}
          correlationId={apiErr?.correlationId}
          onRetry={() => void refetch()}
        />
      ) : (
        <View def={def} data={data} pager={pager} />
      )}
    </div>
  );
}
