'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { accountsApi } from '@/features/accounts/accounts-api';
import { todayIso } from '@/features/trade/lib';
import { JournalForm } from './JournalForm';
import { journalsApi, KINDS, requestId, syncing, totals } from './journals-api';
import { Field, JournalStatus, Problem } from './shared';

const DID: Record<string, string> = {
  CREATE: 'Created',
  EDIT: 'Changed',
  DELETE: 'Deleted',
  SUBMIT: 'Posted',
  CANCEL: 'Cancelled',
  REVERSE: 'Made as a reversal',
  SYNC_RETRY: 'Sent again',
};

export function JournalView({
  id,
  canEdit,
  onOpen,
  onClose,
}: {
  id: string;
  canEdit: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: j, error } = useQuery({
    queryKey: ['journals', 'one', id],
    queryFn: () => journalsApi.get(id),
    refetchInterval: (query) => (query.state.data && syncing([query.state.data]) ? 3000 : false),
  });
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: accountsApi.list });
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(todayIso);
  const reversalId = useRef(requestId());

  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['journals'] }),
  });

  if (!j) return <Problem error={error} />;
  if (editing && j.status === 'DRAFT')
    return (
      <JournalForm
        journal={j}
        onDone={() => setEditing(false)}
        onClose={() => setEditing(false)}
      />
    );

  const names = new Map((accounts.data?.accounts ?? []).map((a) => [a.name, a.label]));
  const sum = totals(j.lines);
  const synced = j.syncStatus === 'SUCCESS';

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          {j.code} · {KINDS[j.kind]}
        </h2>
        <JournalStatus row={j} />
      </div>
      <p className="text-sm text-slate-700">
        {j.postingDate} · {j.narration}
        {j.referenceNo ? ` · Ref ${j.referenceNo}` : ''}
        {j.referenceDate ? ` of ${j.referenceDate}` : ''}
      </p>
      {j.reversalOf ? (
        <p className="text-sm">
          Reverses{' '}
          <button type="button" className="text-blue-600 underline" onClick={() => onOpen(j.reversalOf!.id)}>
            {j.reversalOf.code}
          </button>
        </p>
      ) : null}
      {j.reversedBy ? (
        <p className="text-sm">
          Reversed by{' '}
          <button type="button" className="text-blue-600 underline" onClick={() => onOpen(j.reversedBy!.id)}>
            {j.reversedBy.code}
          </button>
        </p>
      ) : null}
      {j.cancelReason ? <p className="text-sm text-slate-600">Cancelled: {j.cancelReason}</p> : null}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th className="py-1">Account</th>
              <th className="text-right">Debit</th>
              <th className="text-right">Credit</th>
              <th className="pl-4">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {j.lines.map((l, i) => (
              <tr key={i}>
                <td className="py-1.5">{names.get(l.account) ?? l.account}</td>
                <td className="text-right">{l.debit ? <CurrencyDisplay amount={l.debit} /> : ''}</td>
                <td className="text-right">{l.credit ? <CurrencyDisplay amount={l.credit} /> : ''}</td>
                <td className="pl-4 text-slate-500">{l.note}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="py-1.5">Total</td>
              <td className="text-right">
                <CurrencyDisplay amount={sum.debit} />
              </td>
              <td className="text-right">
                <CurrencyDisplay amount={sum.credit} />
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>

      <Problem error={action.error} />
      {canEdit && j.status === 'DRAFT' ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={action.isPending || !!sum.difference}
            onClick={() => action.mutate(() => journalsApi.submit(j.id, j.version))}
          >
            Post
          </Button>
          <Button type="button" variant="outline" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={action.isPending}
            onClick={() => setDeleting(true)}
          >
            Delete draft
          </Button>
          <ConfirmDialog
            open={deleting}
            title={`Delete draft ${j.code}?`}
            confirmLabel="Delete draft"
            destructive
            onClose={() => setDeleting(false)}
            onConfirm={() =>
              action.mutate(async () => {
                await journalsApi.remove(j.id, j.version);
                onClose();
              })
            }
          >
            <p>It is not in your books yet. Once deleted it cannot be brought back.</p>
          </ConfirmDialog>
        </div>
      ) : null}
      {canEdit && j.syncStatus === 'FAILED' && j.status !== 'DRAFT' ? (
        <Button
          type="button"
          variant="outline"
          disabled={action.isPending}
          onClick={() => action.mutate(() => journalsApi.retry(j.id))}
        >
          Retry
        </Button>
      ) : null}
      {canEdit && j.status === 'SUBMITTED' && (synced || j.syncStatus === 'FAILED') ? (
        <div className="grid items-end gap-2 sm:grid-cols-[2fr_auto]">
          <Field label="Why are you cancelling it?">
            <Input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Button
            type="button"
            variant="outline"
            disabled={action.isPending || !reason.trim()}
            onClick={() => action.mutate(() => journalsApi.cancel(j.id, j.version, reason.trim()))}
          >
            Cancel entry
          </Button>
        </div>
      ) : null}
      {canEdit && j.status === 'SUBMITTED' && synced && !j.reversalOf && !j.reversedBy ? (
        <div className="grid items-end gap-2 sm:grid-cols-[2fr_auto]">
          <Field label="Reverse it on">
            <Input type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Button
            type="button"
            variant="outline"
            disabled={action.isPending || !date}
            onClick={() =>
              action.mutate(async () => {
                const made = await journalsApi.reverse(j.id, reversalId.current, date);
                reversalId.current = requestId();
                onOpen(made.id);
              })
            }
          >
            Make reversal draft
          </Button>
        </div>
      ) : null}

      <ul className="text-xs text-slate-500">
        {j.history.map((h, i) => (
          <li key={i}>
            {DID[h.action] ?? h.action}
            {h.by ? ` by ${h.by}` : ''} on {new Date(h.at).toLocaleString('en-IN')}
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" onClick={onClose}>
        Close
      </Button>
    </div>
  );
}
