'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { accountRows, accountsApi } from '@/features/accounts/accounts-api';
import { reportsApi } from '@/features/reports/api';
import { financialYear } from '@/features/reports/dates';
import type { ErpReport } from '@/features/reports/types';
import { todayIso } from '@/features/trade/lib';
import { formatINR } from '@/lib/currency';
import { bookBalance, closingStockEntry } from './closing-stock';
import { journalsApi, requestId } from './journals-api';
import { Field, Problem } from './shared';

/** Asks what the goods on the shelf are worth and saves the difference as a draft entry. */
export function ClosingStockDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: accountsApi.list });
  const [date, setDate] = useState(todayIso);
  const [value, setValue] = useState('');
  const [picked, setPicked] = useState({ stock: '', cost: '' });
  const newId = useRef(requestId());

  const leaves = accountRows(accounts.data?.accounts ?? []).filter((a) => !a.isGroup && !a.disabled);
  const stocks = leaves.filter((a) => a.accountType === 'Stock');
  const costs = leaves.filter((a) => a.rootType === 'Expense');
  const stockAccount = picked.stock || stocks[0]?.name || '';
  const costAccount =
    picked.cost || costs.find((a) => a.accountType === 'Cost of Goods Sold')?.name || '';

  const balance = useQuery({
    queryKey: ['report', 'trial-balance', 'closing-stock', date],
    queryFn: () =>
      reportsApi.get<ErpReport>('trial-balance', {
        fromDate: financialYear(new Date(date)).from,
        toDate: date,
      }),
    enabled: !!date,
    // the figure decides an amount, so never an old one
    staleTime: 0,
  });
  const book = balance.data && !balance.isFetching ? bookBalance(balance.data.result, stockAccount) : null;
  const entry =
    book === null || value === '' || !stockAccount || !costAccount
      ? null
      : closingStockEntry({ date, counted: Number(value), book, stockAccount, costAccount });

  const save = useMutation({
    mutationFn: () => journalsApi.create(newId.current, entry!),
    onSuccess: (made) => {
      void queryClient.invalidateQueries({ queryKey: ['journals'] });
      onSaved(made.id);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (entry) save.mutate();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Closing stock"
      description="Count the goods you have left and enter what they cost you."
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="Stock as on">
          <Input type="date" required max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Value of the goods you have">
          <Input type="number" required min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        {stocks.length > 1 ? (
          <Field label="Stock account">
            <Select value={stockAccount} onChange={(e) => setPicked({ ...picked, stock: e.target.value })}>
              {stocks.map((a) => (
                <option key={a.name} value={a.name}>
                  {a.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Charge the difference to">
          <Select value={costAccount} onChange={(e) => setPicked({ ...picked, cost: e.target.value })}>
            <option value="">Choose an account</option>
            {costs.map((a) => (
              <option key={a.name} value={a.name}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>

        <p className="text-sm text-slate-700" aria-live="polite">
          {balance.isFetching
            ? 'Reading your books…'
            : book === null
              ? ''
              : `Your books show ${formatINR(book)} of stock on this date.` +
                (value === ''
                  ? ''
                  : entry
                    ? ` This entry will ${Number(value) < book ? 'reduce' : 'increase'} it by ${formatINR(Math.abs(Number(value) - book))}.`
                    : Number(value) === book
                      ? ' Nothing to change.'
                      : '')}
        </p>
        <Problem error={balance.error ?? accounts.error ?? save.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!entry || save.isPending}>
            Save draft
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
