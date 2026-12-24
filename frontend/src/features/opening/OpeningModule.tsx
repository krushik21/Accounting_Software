'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useCompanyBankAccounts } from '@/features/companies/hooks/useCompany';
import { ImportButton } from '@/features/imports/ImportButton';
import { useItems } from '@/features/items/hooks/useItems';
import { useMasterList } from '@/features/masters/hooks/useMasters';
import { useParties } from '@/features/parties/hooks/useParties';
import { todayIso } from '@/features/trade/lib';
import { hasPermission } from '@/lib/permissions';
import { useAuthContext } from '@/providers/AuthProvider';
import { ApiClientError } from '@/services/api/api-error';
import {
  openingApi,
  refreshWhileSyncing,
  type BillSide,
  type OpeningBill,
  type OpeningStock,
} from './opening-api';

const message = (e: unknown) =>
  e instanceof ApiClientError
    ? (e.details?.map((d) => d.issue).join('; ') || e.message)
    : 'Something went wrong. Try again.';

function useOpeningAction<T>(run: (input: T) => Promise<unknown>, done?: () => void) {
  const queryClient = useQueryClient();
  const action = useMutation({
    mutationFn: run,
    onSuccess: () => {
      done?.();
      void queryClient.invalidateQueries();
    },
  });
  const { reset } = action;
  // Pages stay alive after leaving them: do not show an old message on return.
  useEffect(() => () => reset(), [reset]);
  return action;
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block text-xs font-medium text-slate-600">
    <span className="mb-1 block">{label}</span>
    {children}
  </label>
);

const Problem = ({ error }: { error: unknown }) =>
  error ? (
    <p role="alert" className="text-sm text-red-600">
      {message(error)}
    </p>
  ) : null;

const Status = ({ row }: { row: { syncStatus: string; syncError: string | null } }) => (
  <div>
    <StatusBadge status={row.syncStatus as 'SUCCESS'} />
    {row.syncError ? <p className="max-w-xs text-xs text-red-600">{row.syncError}</p> : null}
  </div>
);

const EMPTY = { partyId: '', billNo: '', billDate: '', dueDate: '', amount: '' };

function Bills({ side, rows, canEdit }: { side: BillSide; rows: OpeningBill[]; canEdit: boolean }) {
  const customer = side === 'receivables';
  const who = customer ? 'Customer' : 'Supplier';
  const parties = useParties(customer ? 'customer' : 'supplier', { pageSize: 200, active: 'true' });
  const [form, setForm] = useState(EMPTY);
  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const add = useOpeningAction(
    () =>
      openingApi.add(side, {
        [customer ? 'customerId' : 'supplierId']: form.partyId,
        billNo: form.billNo.trim(),
        billDate: form.billDate,
        ...(form.dueDate ? { dueDate: form.dueDate } : {}),
        amount: Number(form.amount),
      }),
    () => setForm(EMPTY),
  );
  const retry = useOpeningAction((id: string) => openingApi.retryBill(side, id));
  const cancel = useOpeningAction((id: string) =>
    openingApi.cancelBill(side, id, 'Opening bill entered wrongly'),
  );

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          {customer ? 'Customers owe you' : 'You owe suppliers'}
        </h2>
        {canEdit ? <ImportButton kind={`opening-${side}`} /> : null}
      </div>
      {canEdit ? (
        <form
          className="grid items-end gap-2 sm:grid-cols-6"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            add.mutate(undefined);
          }}
        >
          <Field label={who}>
            <Select required value={form.partyId} onChange={set('partyId')}>
              <option value="">Select</option>
              {(parties.data?.parties ?? [])
                .filter((p) => p.erpName !== null)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Old bill number">
            <Input required value={form.billNo} onChange={set('billNo')} />
          </Field>
          <Field label="Bill date">
            <Input required type="date" max={todayIso()} value={form.billDate} onChange={set('billDate')} />
          </Field>
          <Field label="Due date">
            <Input type="date" min={form.billDate} value={form.dueDate} onChange={set('dueDate')} />
          </Field>
          <Field label="Unpaid amount">
            <Input required type="number" step="0.01" min="0.01" value={form.amount} onChange={set('amount')} />
          </Field>
          <Button type="submit" size="sm" disabled={add.isPending}>
            {add.isPending ? 'Saving...' : 'Add bill'}
          </Button>
        </form>
      ) : null}
      <Problem error={add.error ?? retry.error ?? cancel.error} />
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-3">Number</th>
                <th className="pr-3">{who}</th>
                <th className="pr-3">Old bill</th>
                <th className="pr-3">Bill date</th>
                <th className="pr-3">Due</th>
                <th className="pr-3 text-right">Still unpaid</th>
                <th className="pr-3">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="py-2 pr-3 font-mono text-xs">{r.code}</td>
                  <td className="pr-3">{r.party}</td>
                  <td className="pr-3">{r.billNo}</td>
                  <td className="pr-3">{r.billDate}</td>
                  <td className="pr-3">{r.dueDate}</td>
                  <td className="pr-3 text-right">
                    <CurrencyDisplay amount={r.outstanding} />
                  </td>
                  <td className="pr-3">
                    <Status row={r} />
                  </td>
                  <td className="py-1 text-right whitespace-nowrap">
                    {canEdit && r.syncStatus === 'FAILED' ? (
                      <Button variant="outline" size="sm" onClick={() => retry.mutate(r.id)}>
                        Retry
                      </Button>
                    ) : null}{' '}
                    {canEdit && r.outstanding === r.amount ? (
                      <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(r.id)}>
                        Cancel
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-slate-500">Nothing entered.</p>
      )}
    </section>
  );
}

const EMPTY_STOCK = { itemId: '', warehouseId: '', lotNumber: '', qty: '', rate: '', asOnDate: '' };

function Stock({ rows, canEdit }: { rows: OpeningStock[]; canEdit: boolean }) {
  const items = useItems({ pageSize: 200 });
  const warehouses = useMasterList('WAREHOUSE');
  const [form, setForm] = useState(EMPTY_STOCK);
  const set = (key: keyof typeof EMPTY_STOCK) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const goods = (items.data?.items ?? []).filter(
    (i) => i.isActive && i.itemType === 'GOODS' && !i.hasVariants,
  );
  const tracked = goods.find((i) => i.id === form.itemId)?.trackLots ?? false;
  const add = useOpeningAction(
    () =>
      openingApi.add('stock', {
        itemId: form.itemId,
        warehouseId: form.warehouseId,
        ...(tracked ? { lotNumber: form.lotNumber.trim() } : {}),
        qty: Number(form.qty),
        rate: Number(form.rate),
        ...(form.asOnDate ? { asOnDate: form.asOnDate } : {}),
      }),
    () => setForm(EMPTY_STOCK),
  );
  const retry = useOpeningAction((id: string) => openingApi.retryStock(id));
  const cancel = useOpeningAction((id: string) => openingApi.cancelStock(id));

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Stock you already have</h2>
        {canEdit ? <ImportButton kind="opening-stock" /> : null}
      </div>
      {canEdit ? (
        <form
          className="grid items-end gap-2 sm:grid-cols-7"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            add.mutate(undefined);
          }}
        >
          <Field label="Item">
            <Select required value={form.itemId} onChange={set('itemId')}>
              <option value="">Select</option>
              {goods.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.itemName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Warehouse">
            <Select required value={form.warehouseId} onChange={set('warehouseId')}>
              <option value="">Select</option>
              {(warehouses.data ?? [])
                .filter((w) => w.isActive)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Lot number">
            <Input
              disabled={!tracked}
              required={tracked}
              value={tracked ? form.lotNumber : ''}
              onChange={set('lotNumber')}
            />
          </Field>
          <Field label="Quantity">
            <Input required type="number" step="0.001" min="0.001" value={form.qty} onChange={set('qty')} />
          </Field>
          <Field label="Purchase rate">
            <Input required type="number" step="0.01" min="0.01" value={form.rate} onChange={set('rate')} />
          </Field>
          <Field label="As on (empty = books start)">
            <Input type="date" max={todayIso()} value={form.asOnDate} onChange={set('asOnDate')} />
          </Field>
          <Button type="submit" size="sm" disabled={add.isPending}>
            {add.isPending ? 'Saving...' : 'Add stock'}
          </Button>
        </form>
      ) : null}
      <Problem error={add.error ?? retry.error ?? cancel.error} />
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-3">Number</th>
                <th className="pr-3">Item</th>
                <th className="pr-3">Warehouse</th>
                <th className="pr-3 text-right">Quantity</th>
                <th className="pr-3 text-right">Rate</th>
                <th className="pr-3 text-right">Value</th>
                <th className="pr-3">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="py-2 pr-3 font-mono text-xs">{r.code}</td>
                  <td className="pr-3">
                    {r.item}
                    {r.lotNumber ? <span className="block text-xs text-slate-500">lot {r.lotNumber}</span> : null}
                  </td>
                  <td className="pr-3">{r.warehouse}</td>
                  <td className="pr-3 text-right">
                    {r.qty} {r.unit}
                  </td>
                  <td className="pr-3 text-right">
                    <CurrencyDisplay amount={r.rate} />
                  </td>
                  <td className="pr-3 text-right">
                    <CurrencyDisplay amount={r.amount} />
                  </td>
                  <td className="pr-3">
                    <Status row={r} />
                  </td>
                  <td className="py-1 text-right whitespace-nowrap">
                    {canEdit && r.syncStatus === 'FAILED' ? (
                      <Button variant="outline" size="sm" onClick={() => retry.mutate(r.id)}>
                        Retry
                      </Button>
                    ) : null}{' '}
                    {canEdit ? (
                      <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(r.id)}>
                        Cancel
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-slate-500">Nothing entered.</p>
      )}
    </section>
  );
}

const EMPTY_CASH = { bankAccountId: '', amount: '', asOnDate: '' };

export function OpeningModule() {
  const { user } = useAuthContext();
  const canEdit = hasPermission(user?.role, 'party:write');
  const { data, error } = useQuery({
    queryKey: ['opening'],
    queryFn: openingApi.list,
    refetchInterval: (query) => refreshWhileSyncing(query.state.data),
  });
  const banks = useCompanyBankAccounts();
  const [form, setForm] = useState(EMPTY_CASH);
  const set = (key: keyof typeof EMPTY_CASH) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const add = useOpeningAction(
    () =>
      openingApi.add('cash-bank', {
        bankAccountId: form.bankAccountId || null,
        amount: Number(form.amount),
        asOnDate: form.asOnDate,
      }),
    () => setForm(EMPTY_CASH),
  );
  const retry = useOpeningAction((id: string) => openingApi.retryCash(id));
  const cancel = useOpeningAction((id: string) => openingApi.cancelCash(id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Opening Balances"
        description="What you bring from your old books. Enter only bills not made in this app: no GST or TDS is added to them."
      />
      <Problem error={error} />
      <Bills side="receivables" rows={data?.receivables ?? []} canEdit={canEdit} />
      <Bills side="payables" rows={data?.payables ?? []} canEdit={canEdit} />

      <Stock rows={data?.stock ?? []} canEdit={canEdit} />

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Cash and bank</h2>
        {canEdit ? (
          <form
            className="grid items-end gap-2 sm:grid-cols-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              add.mutate(undefined);
            }}
          >
            <Field label="Account">
              <Select value={form.bankAccountId} onChange={set('bankAccountId')}>
                <option value="">Cash</option>
                {(banks.data ?? [])
                  .filter((b) => b.isActive)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.accountName}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Balance (minus if overdrawn)">
              <Input required type="number" step="0.01" value={form.amount} onChange={set('amount')} />
            </Field>
            <Field label="As on date">
              <Input required type="date" max={todayIso()} value={form.asOnDate} onChange={set('asOnDate')} />
            </Field>
            <Button type="submit" size="sm" disabled={add.isPending}>
              {add.isPending ? 'Saving...' : 'Add balance'}
            </Button>
          </form>
        ) : null}
        <Problem error={add.error ?? retry.error ?? cancel.error} />
        {data?.cashBank.length ? (
          <table className="w-full text-left text-sm">
            <tbody>
              {data.cashBank.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="py-2 pr-3 font-mono text-xs">{r.code}</td>
                  <td className="pr-3">{r.account}</td>
                  <td className="pr-3">as on {r.asOnDate}</td>
                  <td className="pr-3 text-right">
                    <CurrencyDisplay amount={r.amount} />
                  </td>
                  <td className="pr-3">
                    <Status row={r} />
                  </td>
                  <td className="py-1 text-right whitespace-nowrap">
                    {canEdit && r.syncStatus === 'FAILED' ? (
                      <Button variant="outline" size="sm" onClick={() => retry.mutate(r.id)}>
                        Retry
                      </Button>
                    ) : null}{' '}
                    {canEdit ? (
                      <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(r.id)}>
                        Cancel
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-500">Nothing entered.</p>
        )}
      </section>
    </div>
  );
}
