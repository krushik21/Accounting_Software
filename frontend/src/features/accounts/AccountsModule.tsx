'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { hasPermission } from '@/lib/permissions';
import { useAuthContext } from '@/providers/AuthProvider';
import { ApiClientError } from '@/services/api/api-error';
import { accountRows, accountsApi, type AccountRow } from './accounts-api';

const message = (e: unknown) =>
  e instanceof ApiClientError
    ? (e.details?.map((d) => d.issue).join('; ') || e.message)
    : 'Something went wrong. Try again.';

const EMPTY = { name: '', parent: '', kind: 'account' };

export function AccountsModule() {
  const { user } = useAuthContext();
  const canEdit = hasPermission(user?.role, 'masters:write');
  const queryClient = useQueryClient();
  const { data, error, isPending } = useQuery({ queryKey: ['accounts'], queryFn: accountsApi.list });
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [grouping, setGrouping] = useState<AccountRow | null>(null);

  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['accounts'] }),
  });
  const { reset } = action;
  // Pages stay alive after leaving them: do not show an old message or question on return.
  useEffect(
    () => () => {
      reset();
      setGrouping(null);
    },
    [reset],
  );

  const rows = accountRows(data?.accounts ?? []);
  const groups = rows.filter((r) => r.isGroup);
  const words = search.trim().toLowerCase();
  const shown = words ? rows.filter((r) => r.label.toLowerCase().includes(words)) : rows;

  const add = (e: FormEvent) => {
    e.preventDefault();
    action.mutate(async () => {
      await accountsApi.add({
        name: form.name.trim(),
        parent: form.parent,
        isGroup: form.kind === 'group',
      });
      setForm((f) => ({ ...f, name: '' }));
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts"
        description="Your chart of accounts. Entries go to accounts; groups hold accounts together."
      />

      {canEdit ? (
        <form
          onSubmit={add}
          className="grid items-end gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <label className="block text-xs font-medium text-slate-600">
            <span className="mb-1 block">Add</span>
            <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="account">Account</option>
              <option value="group">Group</option>
            </Select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            <span className="mb-1 block">Under group</span>
            <Select value={form.parent} onChange={(e) => setForm({ ...form, parent: e.target.value })}>
              <option value="">Choose a group</option>
              {groups
                .filter((g) => g.parent)
                .map((g) => (
                  <option key={g.name} value={g.name}>
                    {[g.path, g.label].filter(Boolean).join(' / ')}
                  </option>
                ))}
            </Select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            <span className="mb-1 block">Name</span>
            <Input
              required
              maxLength={120}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <Button type="submit" disabled={!form.parent || !form.name.trim() || action.isPending}>
            {form.kind === 'group' ? 'Add group' : 'Add account'}
          </Button>
        </form>
      ) : null}

      {action.error || error ? (
        <p role="alert" className="text-sm text-red-600">
          {message(action.error ?? error)}
        </p>
      ) : null}

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <Input
          aria-label="Search accounts"
          placeholder="Search accounts"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {isPending && !error ? <p className="text-sm text-slate-500">Loading…</p> : null}
        <ul className="divide-y divide-slate-100 text-sm">
          {shown.map((r) => (
            <li key={r.name} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span style={words ? undefined : { paddingLeft: `${r.depth * 1.25}rem` }}>
                <span className={r.isGroup ? 'font-semibold text-slate-900' : 'text-slate-700'}>
                  {r.label}
                </span>
                {words && r.path ? <span className="ml-2 text-xs text-slate-400">{r.path}</span> : null}
                {r.disabled ? <span className="ml-2 text-xs text-amber-600">Disabled</span> : null}
              </span>
              {/* accounts with a type (tax, bank, cash…) are used by the software itself */}
              {canEdit && !r.isGroup && !r.accountType ? (
                <span className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={action.isPending}
                    onClick={() => setGrouping(r)}
                  >
                    Make group
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={action.isPending}
                    onClick={() => action.mutate(() => accountsApi.setDisabled(r.name, !r.disabled))}
                  >
                    {r.disabled ? 'Enable' : 'Disable'}
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <ConfirmDialog
        open={!!grouping}
        title={`Make "${grouping?.label}" a group?`}
        confirmLabel="Make group"
        onClose={() => setGrouping(null)}
        onConfirm={() => {
          const { name } = grouping!;
          action.mutate(() => accountsApi.makeGroup(name));
        }}
      >
        <p>
          A group is a folder for other accounts. You will add accounts inside it, and no entry can
          be made on the group itself.
        </p>
        <p className="font-medium text-slate-900">This cannot be changed back.</p>
      </ConfirmDialog>
    </div>
  );
}
