'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ImportButton } from '@/features/imports/ImportButton';
import { accountRows, accountsApi } from '@/features/accounts/accounts-api';
import { hasPermission } from '@/lib/permissions';
import { useAuthContext } from '@/providers/AuthProvider';
import { ClosingStockDialog } from './ClosingStockDialog';
import { GstPaymentDialog } from './GstPaymentDialog';
import { JournalForm } from './JournalForm';
import { JournalView } from './JournalView';
import { journalsApi, syncing } from './journals-api';
import { Field, JournalStatus, Problem } from './shared';

const NO_FILTER = { search: '', status: '', account: '', from: '', to: '' };
/** What is open above the list: nothing, a new entry, or one entry. */
type Open = null | 'new' | { id: string };

export function JournalsModule() {
  const { user } = useAuthContext();
  const canEdit = hasPermission(user?.role, 'voucher:submit');
  const [open, setOpen] = useState<Open>(null);
  const [filter, setFilter] = useState(NO_FILTER);
  const [page, setPage] = useState(1);
  const [counting, setCounting] = useState(false);
  const [paying, setPaying] = useState(false);
  // Pages stay alive after leaving them: come back to the list, not to a half-finished panel.
  useEffect(
    () => () => {
      setOpen(null);
      setCounting(false);
      setPaying(false);
    },
    [],
  );

  const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  const { data, error, isPending } = useQuery({
    queryKey: ['journals', 'list', params, page],
    queryFn: () => journalsApi.list({ ...params, page }),
    refetchInterval: (query) => (syncing(query.state.data?.docs ?? []) ? 3000 : false),
  });
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: accountsApi.list });
  const set = (key: keyof typeof NO_FILTER) => (e: { target: { value: string } }) => {
    setFilter((f) => ({ ...f, [key]: e.target.value }));
    setPage(1);
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Journal Entries"
        description="Money moving between accounts without a bill or a payment: salary, bank charges, loans, depreciation."
        actions={
          canEdit ? (
            <div className="flex gap-2">
              <ImportButton kind="journals" />
              <Button type="button" variant="outline" onClick={() => setCounting(true)}>
                Closing stock
              </Button>
              <Button type="button" variant="outline" onClick={() => setPaying(true)}>
                GST payment
              </Button>
              <Button type="button" onClick={() => setOpen('new')}>
                New entry
              </Button>
            </div>
          ) : undefined
        }
      />

      {counting ? (
        <ClosingStockDialog
          onClose={() => setCounting(false)}
          onSaved={(id) => {
            setCounting(false);
            setOpen({ id });
          }}
        />
      ) : null}

      {paying ? (
        <GstPaymentDialog
          onClose={() => setPaying(false)}
          onSaved={(id) => {
            setPaying(false);
            setOpen({ id });
          }}
        />
      ) : null}

      {open === 'new' ? (
        <JournalForm onDone={(id) => setOpen({ id })} onClose={() => setOpen(null)} />
      ) : open ? (
        <JournalView
          key={open.id}
          id={open.id}
          canEdit={canEdit}
          onOpen={(id) => setOpen({ id })}
          onClose={() => setOpen(null)}
        />
      ) : null}

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid items-end gap-2 sm:grid-cols-5">
          <Field label="Search">
            <Input placeholder="Number or note" value={filter.search} onChange={set('search')} />
          </Field>
          <Field label="Status">
            <Select value={filter.status} onChange={set('status')}>
              <option value="">All</option>
              <option value="DRAFT">Draft</option>
              <option value="SUBMITTED">Posted</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          </Field>
          <Field label="Account">
            <Select value={filter.account} onChange={set('account')}>
              <option value="">All</option>
              {accountRows(accounts.data?.accounts ?? [])
                .filter((a) => !a.isGroup)
                .map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.label}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="From">
            <Input type="date" value={filter.from} onChange={set('from')} />
          </Field>
          <Field label="To">
            <Input type="date" value={filter.to} onChange={set('to')} />
          </Field>
        </div>
        <Problem error={error} />
        {isPending && !error ? <p className="text-sm text-slate-500">Loading…</p> : null}
        {data && !data.total ? <p className="text-sm text-slate-500">No journal entries.</p> : null}
        <ul className="divide-y divide-slate-100 text-sm">
          {data?.docs.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center justify-between gap-2 py-2 text-left hover:bg-slate-50"
                onClick={() => setOpen({ id: r.id })}
              >
                <span>
                  <span className="font-semibold text-slate-900">{r.code}</span>
                  <span className="ml-3 text-slate-500">{r.postingDate}</span>
                  <span className="ml-3 text-slate-700">{r.narration}</span>
                </span>
                <span className="flex items-center gap-3">
                  <CurrencyDisplay amount={r.total} />
                  <JournalStatus row={r} />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {pages > 1 ? (
          <div className="flex items-center gap-2 text-sm">
            <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span>
              Page {page} of {pages}
            </span>
            <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
