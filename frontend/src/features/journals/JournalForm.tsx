'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { CurrencyDisplay } from '@/components/common/CurrencyDisplay';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { accountRows, accountsApi } from '@/features/accounts/accounts-api';
import { todayIso } from '@/features/trade/lib';
import {
  emptyLine,
  journalsApi,
  KINDS,
  requestId,
  totals,
  type Journal,
  type JournalFields,
  type JournalKind,
  type LineForm,
} from './journals-api';
import { Field, Problem } from './shared';

const fromJournal = (j: Journal): JournalFields => ({
  postingDate: j.postingDate,
  kind: j.kind,
  narration: j.narration,
  referenceNo: j.referenceNo ?? '',
  referenceDate: j.referenceDate ?? '',
  lines: j.lines.map((l) => ({
    account: l.account,
    debit: l.debit ? String(l.debit) : '',
    credit: l.credit ? String(l.credit) : '',
    note: l.note ?? '',
  })),
});

/** The Temporary Opening side of an opening draft is worked out again on saving, so it is not shown. */
export function editableLines(lines: LineForm[], temporary: Set<string>) {
  const own = lines.filter((l) => !temporary.has(l.account));
  return own.length >= 2 ? own : [...own, emptyLine(), emptyLine()].slice(0, 2);
}

const blank = (): JournalFields => ({
  postingDate: todayIso(),
  kind: 'JOURNAL',
  narration: '',
  referenceNo: '',
  referenceDate: '',
  lines: [emptyLine(), emptyLine()],
});

export function JournalForm({
  journal,
  onDone,
  onClose,
}: {
  /** The draft being edited; none for a new entry. */
  journal?: Journal;
  onDone: (id: string) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: accountsApi.list });
  const [form, setForm] = useState(() => (journal ? fromJournal(journal) : blank()));
  // Once saved, saving again changes that draft instead of making another.
  const saved = useRef(journal ? { id: journal.id, version: journal.version } : null);
  const newId = useRef(requestId());

  const save = useMutation({
    mutationFn: async (post: boolean) => {
      const made = saved.current
        ? await journalsApi.update(saved.current.id, saved.current.version, { ...form, lines })
        : await journalsApi.create(newId.current, { ...form, lines });
      saved.current = { id: made.id, version: made.version };
      if (post) await journalsApi.submit(made.id, made.version);
      return made.id;
    },
    onSuccess: (id) => {
      void queryClient.invalidateQueries({ queryKey: ['journals'] });
      onDone(id);
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: ['journals'] }),
  });

  const all = accounts.data?.accounts ?? [];
  const opening = form.kind === 'OPENING';
  const temporary = new Set(all.filter((a) => a.accountType === 'Temporary').map((a) => a.name));
  const pick = accountRows(all).filter(
    (a) => !a.isGroup && !a.disabled && a.accountType !== 'Temporary',
  );
  const lines = opening ? editableLines(form.lines, temporary) : form.lines;
  const sum = totals(lines);
  const set = <K extends keyof JournalFields>(key: K, value: JournalFields[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const setLine = (i: number, change: Partial<LineForm>) =>
    set(
      'lines',
      lines.map((l, n) => (n === i ? { ...l, ...change } : l)),
    );
  const ready = !!form.postingDate && !!form.narration.trim() && !save.isPending;

  return (
    <form
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(false);
      }}
    >
      <h2 className="text-base font-semibold text-slate-900">
        {journal ? `Edit draft ${journal.code}` : 'New journal entry'}
      </h2>
      <div className="grid gap-2 sm:grid-cols-4">
        <Field label="Date">
          <Input
            required
            type="date"
            max={todayIso()}
            value={form.postingDate}
            onChange={(e) => set('postingDate', e.target.value)}
          />
        </Field>
        <Field label="Kind">
          <Select value={form.kind} onChange={(e) => set('kind', e.target.value as JournalKind)}>
            {Object.entries(KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reference number">
          <Input
            maxLength={100}
            value={form.referenceNo}
            onChange={(e) => set('referenceNo', e.target.value)}
          />
        </Field>
        <Field label="Reference date">
          <Input
            type="date"
            value={form.referenceDate}
            onChange={(e) => set('referenceDate', e.target.value)}
          />
        </Field>
      </div>
      <Field label="Note (what this entry is for)">
        <Input
          required
          maxLength={500}
          value={form.narration}
          onChange={(e) => set('narration', e.target.value)}
        />
      </Field>
      {opening ? (
        <p className="text-xs text-slate-500">
          Enter only your old balances. The Temporary Opening side is added by itself. A GST credit
          brought forward is a debit on the Input Tax account; GST still to be paid is a credit on the
          Output Tax account. The GSTR-3B report here does not count them. Switching in the middle of a
          year? Put the income and expense so far in a second opening entry, dated the day you
          switch.
        </p>
      ) : form.kind === 'GST_PAYMENT' ? (
        <p className="text-xs text-slate-500">
          Debit the GST accounts you are paying off, credit the input tax credit used and the bank.
          Interest or a late fee goes to an expense account.
        </p>
      ) : (
        <p className="text-xs text-slate-500">
          An expense with GST, such as rent from a registered landlord, belongs in a purchase bill,
          not here: otherwise its tax credit will not reach your GST returns.
        </p>
      )}

      <div className="space-y-2">
        {lines.map((line, i) => (
          <div key={i} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_2fr_auto]">
            <Field label="Account">
              <Select
                aria-label={`Account, line ${i + 1}`}
                value={line.account}
                onChange={(e) => setLine(i, { account: e.target.value })}
              >
                <option value="">Choose an account</option>
                {pick.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Debit">
              <Input
                aria-label={`Debit, line ${i + 1}`}
                type="number"
                min="0"
                step="0.01"
                value={line.debit}
                onChange={(e) => setLine(i, { debit: e.target.value, credit: '' })}
              />
            </Field>
            <Field label="Credit">
              <Input
                aria-label={`Credit, line ${i + 1}`}
                type="number"
                min="0"
                step="0.01"
                value={line.credit}
                onChange={(e) => setLine(i, { credit: e.target.value, debit: '' })}
              />
            </Field>
            <Field label="Line note">
              <Input
                aria-label={`Line note, line ${i + 1}`}
                maxLength={200}
                value={line.note}
                onChange={(e) => setLine(i, { note: e.target.value })}
              />
            </Field>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Remove line ${i + 1}`}
              disabled={lines.length <= 2}
              onClick={() => set('lines', lines.filter((_, n) => n !== i))}
            >
              Remove
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={lines.length >= 100}
          onClick={() => set('lines', [...lines, emptyLine()])}
        >
          Add line
        </Button>
      </div>

      <p className="flex flex-wrap gap-4 text-sm font-medium text-slate-700">
        <span>
          Debit <CurrencyDisplay amount={sum.debit} />
        </span>
        <span>
          Credit <CurrencyDisplay amount={sum.credit} />
        </span>
        {opening ? (
          sum.difference ? (
            <span className="text-slate-600">
              Temporary Opening will take <CurrencyDisplay amount={Math.abs(sum.difference)} />{' '}
              {sum.difference > 0 ? 'credit' : 'debit'}
            </span>
          ) : null
        ) : (
          <span className={sum.difference ? 'text-red-600' : 'text-emerald-600'}>
            {sum.difference ? (
              <>
                Difference <CurrencyDisplay amount={Math.abs(sum.difference)} />
              </>
            ) : (
              'Balanced'
            )}
          </span>
        )}
      </p>

      <Problem error={save.error ?? accounts.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!ready || (opening ? !sum.debit && !sum.credit : !!sum.difference || !sum.debit)} onClick={() => save.mutate(true)}>
          Post
        </Button>
        <Button type="submit" variant="outline" disabled={!ready}>
          Save draft
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      </div>
    </form>
  );
}
