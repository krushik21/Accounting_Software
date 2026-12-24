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
import { addLines, gstPaymentEntry, setOff, type Balance } from './gst-payment';
import { journalsApi, requestId } from './journals-api';
import { Field, Problem } from './shared';

/** The last day of the month before this one: the usual month being paid. */
function lastMonthEnd(today: string) {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

/** GST entries saved by the app that the books on `upTo` do not show yet, so nothing is paid twice. */
async function alreadyPaid(upTo: string) {
  const { docs, total, pageSize } = await journalsApi.list({ kind: 'GST_PAYMENT', pageSize: 100 });
  if (total > pageSize) throw new Error('Too many GST entries to work this out here: use New entry');
  const missing = docs.filter(
    (d) =>
      d.status !== 'CANCELLED' &&
      (d.postingDate.slice(0, 10) > upTo || d.status === 'DRAFT' || d.syncStatus !== 'SUCCESS'),
  );
  return (await Promise.all(missing.map((d) => journalsApi.get(d.id)))).flatMap((j) => j.lines);
}

function balancesOf(report: ErpReport): Balance[] {
  return (report.result as { account?: unknown; closing_debit?: number; closing_credit?: number }[])
    .filter((r) => typeof r?.account === 'string')
    .map((r) => ({
      account: r.account as string,
      amount: Number(r.closing_debit ?? 0) - Number(r.closing_credit ?? 0),
    }));
}

/** Sets input tax credit off against GST due and saves what is left to pay as a draft entry. */
export function GstPaymentDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: accountsApi.list });
  const [upTo, setUpTo] = useState(() => lastMonthEnd(todayIso()));
  const [paidOn, setPaidOn] = useState(todayIso);
  const [bank, setBank] = useState('');
  const [challan, setChallan] = useState('');
  const newId = useRef(requestId());

  const money = accountRows(accounts.data?.accounts ?? []).filter(
    (a) => !a.isGroup && !a.disabled && ['Bank', 'Cash'].includes(a.accountType),
  );
  const bankAccount = bank || money.find((a) => a.accountType === 'Bank')?.name || '';

  const balances = useQuery({
    queryKey: ['report', 'trial-balance', 'gst-payment', upTo],
    queryFn: async () => {
      const report = await reportsApi.get<ErpReport>('trial-balance', {
        fromDate: financialYear(new Date(upTo)).from,
        toDate: upTo,
      });
      return addLines(balancesOf(report), await alreadyPaid(upTo));
    },
    enabled: !!upTo,
    // the figures decide a payment, so never old ones
    staleTime: 0,
  });
  const ready = balances.data && !balances.isFetching ? balances.data : null;
  const result = ready ? setOff(ready) : null;
  const entry =
    ready && paidOn >= upTo
      ? gstPaymentEntry({ paidOn, upTo, balances: ready, bankAccount, referenceNo: challan })
      : null;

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
      title="GST payment"
      description="Sets your input tax credit off against the GST due. Check the figures with your GSTR-3B before paying."
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="GST due up to">
          <Input type="date" required max={todayIso()} value={upTo} onChange={(e) => setUpTo(e.target.value)} />
        </Field>
        <Field label="Paid on">
          <Input
            type="date"
            required
            min={upTo}
            max={todayIso()}
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
          />
        </Field>
        <Field label="Paid from">
          <Select value={bankAccount} onChange={(e) => setBank(e.target.value)}>
            <option value="">Choose an account</option>
            {money.map((a) => (
              <option key={a.name} value={a.name}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Challan number (optional)">
          <Input maxLength={100} value={challan} onChange={(e) => setChallan(e.target.value)} />
        </Field>

        <div aria-live="polite" className="text-sm text-slate-700">
          {balances.isFetching ? <p>Reading your books…</p> : null}
          {result && !result.lines.length ? <p>No GST is due up to this date.</p> : null}
          {result?.lines.length ? (
            <>
              <table className="w-full text-right">
                <thead className="text-slate-500">
                  <tr>
                    <th className="text-left font-medium">Tax</th>
                    <th className="font-medium">Due</th>
                    <th className="font-medium">From credit</th>
                    <th className="font-medium">In cash</th>
                    <th className="font-medium">Reverse charge</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <tr key={r.head}>
                      <td className="text-left">{r.head}</td>
                      <td>{formatINR(r.due)}</td>
                      <td>{formatINR(r.fromCredit)}</td>
                      <td>{formatINR(r.inCash)}</td>
                      <td>{formatINR(r.reverseCharge)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 font-semibold">To pay now: {formatINR(result.cash)}</p>
            </>
          ) : null}
        </div>
        <Problem error={balances.error ?? accounts.error ?? save.error} />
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
