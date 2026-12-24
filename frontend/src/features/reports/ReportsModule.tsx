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
import { useCurrentCompany } from '@/features/companies/hooks/useCompany';
import { formatDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import { ApiClientError } from '@/services/api/api-error';
import { reportsApi } from './api';
import { UnsyncedWarning } from './UnsyncedWarning';
import { GROUPS, REPORTS, type ReportDef } from './config';
import { ReportHeading } from './heading';
import { financialYear, monthRange, PRESETS, presetRange, thisMonth, type Range } from './dates';
import type {
  ErpReport,
  Gstr1,
  Gstr3b,
  TdsReport,
} from './types';
import { TdsView } from './views/AgeingTdsViews';
import { ErpReportView } from './views/ErpReportView';
import { Gstr1View, Gstr3bView } from './views/GstViews';

const pill = (on: boolean) =>
  cn(
    'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
    on
      ? 'bg-blue-600 text-white shadow-xs'
      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
  );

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

function View({ def, data }: { def: ReportDef; data: unknown }) {
  switch (def.id) {
    case 'tds':
      return <TdsView data={data as TdsReport} />;
    case 'gstr-1':
      return <Gstr1View data={data as Gstr1} />;
    case 'gstr-3b':
      return <Gstr3bView data={data as Gstr3b} />;
    default:
      return <ErpReportView data={data as ErpReport} file={def.id} />;
  }
}

export function ReportsModule() {
  const [group, setGroup] = useState(GROUPS[0]!.id);
  const [reportId, setReportId] = useState(REPORTS[0]!.id);
  const [range, setRange] = useState<Range>(financialYear());
  const [party, setParty] = useState<LedgerParty>({ type: '', id: '' });
  const [month, setMonth] = useState(thisMonth);

  const inGroup = REPORTS.filter((r) => r.group === group);
  const def = REPORTS.find((r) => r.id === reportId) ?? inGroup[0]!;
  const rangeOk = def.month
    ? month !== ''
    : !def.dates || (range.from !== '' && range.to !== '' && range.from <= range.to);
  const period = def.month && month ? monthRange(month) : def.dates ? range : null;

  const baseParams = {
    ...(period ? { fromDate: period.from, toDate: period.to } : {}),
    ...(def.id === 'general-ledger' && party.type
      ? { partyType: party.type, partyId: party.id || undefined }
      : {}),
  };
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [
      'report',
      def.id,
      period,
      def.id === 'general-ledger' ? party : null,
    ],
    queryFn: () => reportsApi.get<unknown>(def.path, baseParams),
    enabled: rangeOk,
    // keep the old figures on screen while new dates load, but never another report's data
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[1] === def.id ? prev : undefined),
  });
  const apiErr = error instanceof ApiClientError ? error : null;
  const company = useCurrentCompany().data;
  const party1 = party.type && party.id ? ` (one ${party.type.toLowerCase()})` : '';
  const heading = {
    company: company?.legalName ?? '',
    gstin: company?.gstin ?? '',
    report: def.id === 'general-ledger' ? `${def.title}${party1}` : def.title,
    // the dues reports are as of today, whatever the dates above say
    period: period
      ? `${formatDate(period.from)} to ${formatDate(period.to)}`
      : `As on ${formatDate(new Date().toISOString())}`,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Registers, dues, GST returns and the books, worked out from your documents. Each table can be downloaded as a CSV for Excel or a PDF to print."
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

      {def.month ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <FormField
            label="Month"
            htmlFor="month"
            className="w-52"
            error={rangeOk ? undefined : 'Pick a month'}
          >
            <Input id="month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </FormField>
          {isFetching && !isLoading ? (
            <span className="pb-2 text-xs text-slate-500">Updating…</span>
          ) : null}
        </div>
      ) : null}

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
        <ReportHeading.Provider value={heading}>
          <View def={def} data={data} />
        </ReportHeading.Provider>
      )}
    </div>
  );
}
