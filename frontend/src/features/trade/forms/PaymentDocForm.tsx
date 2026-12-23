'use client';

import { useMemo, useState } from 'react';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatINR } from '@/lib/currency';
import { isMoneyText, paiseFromText } from '@/lib/money';
import { scrollToFirstProblem } from '@/lib/form-errors';
import { ApiClientError } from '@/services/api/api-error';
import type { DocKind } from '../config';
import { useCreateDoc } from '../hooks';
import { isLive, num, todayIso } from '../lib';
import { useLookups, useSourceDocs } from '../lookups';

export const PAYMENT_MODES = ['Cash', 'Bank Transfer', 'Cheque', 'UPI'];
const MODES = PAYMENT_MODES;

/** Supplier payment / customer receipt: choose the party, then split the money across their open bills. */
export function PaymentDocForm({
  kind,
  open,
  onClose,
}: {
  kind: DocKind;
  open: boolean;
  onClose: () => void;
}) {
  const side = kind.side;
  const purchase = side === 'purchase';
  const lk = useLookups(side);
  const create = useCreateDoc(kind);

  const [f, setF] = useState({
    partyId: '',
    date: todayIso(),
    mode: 'Bank Transfer',
    bankId: '',
    ref: '',
    refDate: '',
    notes: '',
  });
  // The party's open invoices are fetched once the party is chosen.
  const invoices = useSourceDocs(side, 'invoice', Boolean(f.partyId), f.partyId);
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [tds, setTds] = useState<Record<string, string>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [serverError, setServerError] = useState<ApiClientError | null>(null);
  const set = (k: keyof typeof f, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    setDirty(true);
    setErrs((e) => ({ ...e, [k]: '' }));
  };

  const open_ = useMemo(
    () =>
      (invoices.data ?? [])
        .filter(
          (i) =>
            isLive(i) &&
            num(i.outstandingAmount) > 0 &&
            (i.supplier ?? i.customer)?.id === f.partyId,
        )
        // oldest first: that is the order a payment is normally spread over
        .sort(
          (a, b) =>
            (a.postingDate ?? '').localeCompare(b.postingDate ?? '') ||
            a.code.localeCompare(b.code),
        ),
    [invoices.data, f.partyId],
  );

  const paise = (t: string | undefined) => (t && isMoneyText(t) ? (paiseFromText(t) ?? 0) : 0);
  const totalPaise = Object.values(alloc).reduce((s, t) => s + paise(t), 0);
  const [spread, setSpread] = useState('');
  const text = (p: number) => (p / 100).toFixed(2);
  const duePaise = (id: string) => {
    const inv = open_.find((i) => i.id === id);
    return Math.max(0, Math.round(num(inv?.outstandingAmount) * 100) - paise(tds[id]));
  };

  /** Settle one bill in full (what is still due, less any TDS the customer kept back). */
  const fillFull = (id: string) => {
    setAlloc((p) => ({ ...p, [id]: text(duePaise(id)) }));
    setDirty(true);
  };
  const fillAllFull = () => {
    setAlloc(Object.fromEntries(open_.map((i) => [i.id, text(duePaise(i.id))])));
    setDirty(true);
  };
  /** Spread one amount over the bills, oldest first: older ones in full, the last one part-paid. */
  const spreadAmount = () => {
    let left = paiseFromText(spread.replace(/,/g, ''));
    if (left === null || left <= 0) {
      setErrs((e) => ({ ...e, spread: 'Enter the amount like 25000 or 25000.50' }));
      return;
    }
    const next: Record<string, string> = {};
    for (const inv of open_) {
      const take = Math.min(left, duePaise(inv.id));
      if (take > 0) next[inv.id] = text(take);
      left -= take;
    }
    setAlloc(next);
    setErrs((e) => ({
      ...e,
      spread:
        left > 0 ? `${formatINR(left / 100)} is more than everything due: it was left out` : '',
    }));
    setDirty(true);
  };

  const submit: React.FormEventHandler = (e) => {
    e.preventDefault();
    setServerError(null);
    const errors: Record<string, string> = {};
    if (!f.partyId) errors.partyId = `Select a ${purchase ? 'supplier' : 'customer'}`;
    if (!f.date) errors.date = 'Enter the date';
    if (f.mode !== 'Cash' && !f.bankId) errors.bankId = 'Select the bank account';
    if (f.mode !== 'Cash' && !f.ref.trim())
      errors.ref = 'Enter the cheque number, UTR or UPI reference';
    if (f.mode !== 'Cash' && !f.refDate)
      errors.refDate = 'Enter the date on the cheque or transfer';
    const allocations: Record<string, unknown>[] = [];
    for (const inv of open_) {
      const a = (alloc[inv.id] ?? '').trim();
      const t = (tds[inv.id] ?? '').trim();
      if (!a && !t) continue;
      const aP = a ? paiseFromText(a) : 0;
      const tP = t ? paiseFromText(t) : 0;
      if (aP === null || tP === null || (a && !isMoneyText(a)) || (t && !isMoneyText(t)))
        errors[inv.id] = 'Enter an amount like 1250 or 1250.50';
      else if (aP <= 0) errors[inv.id] = 'Enter the amount paid against this bill';
      else if (aP + tP > Math.round(num(inv.outstandingAmount) * 100))
        errors[inv.id] = `More than the ${formatINR(num(inv.outstandingAmount))} still due`;
      else
        allocations.push({
          [purchase ? 'purchaseInvoiceId' : 'salesInvoiceId']: inv.id,
          allocatedAmount: aP / 100,
          ...(purchase ? {} : { tdsAmount: tP / 100 }),
        });
    }
    if (f.partyId && allocations.length === 0 && Object.keys(errors).length === 0)
      errors.allocations = 'Enter an amount against at least one bill';
    setErrs(errors);
    if (Object.keys(errors).length) {
      scrollToFirstProblem();
      return;
    }
    create.mutate(
      {
        [purchase ? 'supplierId' : 'customerId']: f.partyId,
        postingDate: f.date,
        modeOfPayment: f.mode,
        bankAccountId: f.mode === 'Cash' ? undefined : f.bankId,
        amount: totalPaise / 100,
        referenceNo: f.ref.trim() || undefined,
        referenceDate: f.refDate || undefined,
        notes: f.notes.trim() || undefined,
        allocations,
      },
      {
        onSuccess: onClose,
        onError: (er) => setServerError(er instanceof ApiClientError ? er : null),
      },
    );
  };

  const party = purchase ? 'supplier' : 'customer';
  return (
    <Drawer
      open={open}
      onClose={onClose}
      isDirty={dirty}
      size="xl"
      title={`New ${kind.label.toLowerCase()}`}
      description={kind.help}
    >
      <DrawerForm
        onSubmit={submit}
        body={
          <>
            <ErrorBanner error={serverError} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={party[0]!.toUpperCase() + party.slice(1)}
                htmlFor="partyId"
                required
                error={errs.partyId}
              >
                <Select
                  id="partyId"
                  value={f.partyId}
                  onChange={(e) => {
                    set('partyId', e.target.value);
                    setAlloc({});
                    setTds({});
                  }}
                >
                  <option value="">Select {party}</option>
                  {lk.parties.map((p) => (
                    <option key={p.id} value={p.id} disabled={p.erpName === null}>
                      {p.name} ({p.code}){p.erpName === null ? ' - not in accounting yet' : ''}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Date" htmlFor="date" required error={errs.date}>
                <Input
                  id="date"
                  type="date"
                  value={f.date}
                  onChange={(e) => set('date', e.target.value)}
                />
              </FormField>
              <FormField label="Mode" htmlFor="mode">
                <Select id="mode" value={f.mode} onChange={(e) => set('mode', e.target.value)}>
                  {MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </FormField>
              {f.mode !== 'Cash' ? (
                <FormField label="Bank account" htmlFor="bankId" required error={errs.bankId}>
                  <Select
                    id="bankId"
                    value={f.bankId}
                    onChange={(e) => set('bankId', e.target.value)}
                  >
                    <option value="">Select bank account</option>
                    {lk.banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.accountName} · {b.bankName}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : null}
              <FormField
                label="Reference no."
                htmlFor="ref"
                required={f.mode !== 'Cash'}
                error={errs.ref}
                description="Cheque no., UTR or UPI reference"
              >
                <Input id="ref" value={f.ref} onChange={(e) => set('ref', e.target.value)} />
              </FormField>
              <FormField
                label="Reference date"
                htmlFor="refDate"
                required={f.mode !== 'Cash'}
                error={errs.refDate}
              >
                <Input
                  id="refDate"
                  type="date"
                  value={f.refDate}
                  onChange={(e) => set('refDate', e.target.value)}
                />
              </FormField>
            </div>

            {f.partyId ? (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-800">
                  Open {purchase ? 'bills' : 'invoices'}: enter what this{' '}
                  {purchase ? 'payment' : 'receipt'} settles
                </h3>
                {errs.allocations ? (
                  <p className="text-xs text-red-600">{errs.allocations}</p>
                ) : null}
                {open_.length === 0 ? (
                  <p className="text-sm text-slate-500">Nothing is due to this {party}.</p>
                ) : (
                  <div className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-2">
                    <FormField
                      label={`Total ${purchase ? 'paid' : 'received'}`}
                      htmlFor="spread"
                      error={errs.spread}
                      className="w-48"
                    >
                      <Input
                        id="spread"
                        inputMode="decimal"
                        placeholder="e.g. 25000"
                        value={spread}
                        onChange={(e) => setSpread(e.target.value)}
                      />
                    </FormField>
                    <Button type="button" size="sm" variant="outline" onClick={spreadAmount}>
                      Spread over bills, oldest first
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={fillAllFull}>
                      Settle all in full
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setAlloc({});
                        setTds({});
                        setSpread('');
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                )}
                {open_.map((inv) => (
                  <div
                    key={inv.id}
                    className="grid items-start gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
                  >
                    <div className="text-sm">
                      <p className="font-medium text-slate-800">
                        {inv.code}
                        {inv.billNo ? ` · bill ${inv.billNo}` : ''}
                      </p>
                      <p className="text-xs text-slate-500">
                        Still due {formatINR(num(inv.outstandingAmount))} of{' '}
                        {formatINR(num(inv.totalAmount))}
                      </p>
                      {errs[inv.id] ? <p className="text-xs text-red-600">{errs[inv.id]}</p> : null}
                      <button
                        type="button"
                        className="mt-0.5 text-xs text-blue-600 hover:underline"
                        onClick={() => fillFull(inv.id)}
                      >
                        Pay this one in full
                      </button>
                    </div>
                    <Input
                      aria-label={`Amount for ${inv.code}`}
                      inputMode="decimal"
                      placeholder="Amount (₹)"
                      value={alloc[inv.id] ?? ''}
                      onChange={(e) => {
                        setAlloc((p) => ({ ...p, [inv.id]: e.target.value }));
                        setErrs((p) => ({ ...p, [inv.id]: '', allocations: '' }));
                        setDirty(true);
                      }}
                    />
                    {purchase ? (
                      <span />
                    ) : (
                      <Input
                        aria-label={`TDS deducted on ${inv.code}`}
                        inputMode="decimal"
                        placeholder="TDS they deducted"
                        value={tds[inv.id] ?? ''}
                        onChange={(e) => {
                          setTds((p) => ({ ...p, [inv.id]: e.target.value }));
                          setErrs((p) => ({ ...p, [inv.id]: '', allocations: '' }));
                          setDirty(true);
                        }}
                      />
                    )}
                  </div>
                ))}
                <p className="text-right text-sm text-slate-600">
                  {purchase ? 'Total paid' : 'Total received'}:{' '}
                  <strong>{formatINR(totalPaise / 100)}</strong>
                </p>
              </section>
            ) : null}

            <FormField label="Notes" htmlFor="notes">
              <Textarea
                id="notes"
                value={f.notes}
                maxLength={500}
                onChange={(e) => set('notes', e.target.value)}
              />
            </FormField>
          </>
        }
        footer={
          <FormActions
            onCancel={onClose}
            submitLabel="Save as draft"
            isSubmitting={create.isPending}
            problems={[...new Set(Object.values(errs).filter(Boolean))]}
          />
        }
      />
    </Drawer>
  );
}
