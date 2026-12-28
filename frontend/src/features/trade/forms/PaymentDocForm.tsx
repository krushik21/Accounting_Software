'use client';

import { useQuery } from '@tanstack/react-query';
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
import { splitAdvances } from '../advance';
import { tradeApi } from '../api';
import type { DocKind } from '../config';
import { useCreateDoc } from '../hooks';
import { cashDiscount, isLive, num, todayIso } from '../lib';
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
  const [kasar, setKasar] = useState<Record<string, string>>({});
  const [disc, setDisc] = useState<Record<string, string>>({});
  const [use, setUse] = useState<Record<string, string>>({});
  const [advUse, setAdvUse] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState('');
  const [fromOld, setFromOld] = useState(false);
  const [gstRate, setGstRate] = useState('');
  const [cutTds, setCutTds] = useState(false);
  // earlier receipts / payments of this party, to find advances not yet used up
  const earlier = useQuery({
    queryKey: ['trade', kind.path, 'source', f.partyId || 'none'],
    queryFn: () => tradeApi.list(kind, { partyId: f.partyId }),
    enabled: Boolean(f.partyId),
  });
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

  // documents where the party holds credit: a note was larger than what was still owed
  const credits = (invoices.data ?? []).filter(
    (i) =>
      isLive(i) && num(i.creditAmount) > 0 && (i.supplier ?? i.customer)?.id === f.partyId,
  );

  const advances = (earlier.data ?? [])
    .filter(
      (d) =>
        d.status === 'SUBMITTED' &&
        d.syncStatus === 'SUCCESS' &&
        (d.supplier ?? d.customer)?.id === f.partyId,
    )
    .map((d) => ({
      id: d.id,
      code: d.code,
      // one with TDS cut goes on the next TDS bill by itself
      left: d.tdsCategoryId ? 0 : Math.round((num(d.advanceAmount) - num(d.advanceUsed)) * 100),
    }))
    .filter((d) => d.left > 0);

  const paise = (t: string | undefined) => (t && isMoneyText(t) ? (paiseFromText(t) ?? 0) : 0);
  const sumOf = (m: Record<string, string>) => Object.values(m).reduce((s, t) => s + paise(t), 0);
  const settledPaise = sumOf(alloc);
  const usedPaise = sumOf(use);
  // kasar and cash discount close a bill without any money
  const offPaise = sumOf(kasar) + sumOf(disc);
  const advancePaise = sumOf(advUse);
  // TDS the customer kept also closes a bill without money (empty for a supplier payment)
  const tdsPaise = sumOf(tds);
  const extraPaise = paise(extra);
  /** What actually changes hands (or, from the old software, did). */
  const totalPaise = settledPaise - usedPaise - advancePaise + extraPaise;
  // When TDS, kasar, discount, credit or an advance covers everything, no money moves, so there is no bank or reference to give.
  const moneyMoves = !fromOld && !(usedPaise + advancePaise + offPaise + tdsPaise > 0 && totalPaise === 0);
  const needsBank = f.mode !== 'Cash' && moneyMoves;
  const [spread, setSpread] = useState('');
  const text = (p: number) => (p / 100).toFixed(2);
  const duePaise = (id: string) => {
    const inv = open_.find((i) => i.id === id);
    const kept = paise(tds[id]) + paise(kasar[id]) + paise(disc[id]);
    return Math.max(0, Math.round(num(inv?.outstandingAmount) * 100) - kept);
  };
  const touched = (id: string) => {
    setErrs((p) => ({ ...p, [id]: '', allocations: '' }));
    setDirty(true);
  };
  /** The discount the bill's terms (else the party's) still allow on this date. */
  const offerFor = (inv: (typeof open_)[number]) => {
    const own = lk.terms.find(
      (t) => t.id === lk.parties.find((p) => p.id === f.partyId)?.paymentTermsId,
    );
    return cashDiscount(num(inv.totalAmount), inv.postingDate, f.date, inv.paymentTerms ?? own);
  };
  /** Take the discount and pay the rest of the bill. */
  const applyDiscount = (inv: (typeof open_)[number], offer: number) => {
    const due = Math.round(num(inv.outstandingAmount) * 100);
    const kept = paise(tds[inv.id]) + paise(kasar[inv.id]);
    const d = Math.min(offer, Math.max(0, due - kept));
    setDisc((p) => ({ ...p, [inv.id]: text(d) }));
    setAlloc((p) => ({ ...p, [inv.id]: text(Math.max(0, due - kept - d)) }));
    touched(inv.id);
  };
  /** What would still be due on a bill after everything typed on its row. */
  const shortBy = (inv: (typeof open_)[number]) =>
    Math.round(num(inv.outstandingAmount) * 100) -
    paise(alloc[inv.id]) -
    paise(tds[inv.id]) -
    paise(kasar[inv.id]) -
    paise(disc[inv.id]);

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
    if (needsBank && !f.bankId) errors.bankId = 'Select the bank account';
    if (needsBank && !f.ref.trim())
      errors.ref = 'Enter the cheque number, UTR or UPI reference';
    if (needsBank && !f.refDate)
      errors.refDate = 'Enter the date on the cheque or transfer';
    const allocations: Record<string, unknown>[] = [];
    const billKey = purchase ? 'purchaseInvoiceId' : 'salesInvoiceId';
    const extraText = extra.trim();
    if (extraText && !(isMoneyText(extraText) && extraPaise > 0))
      errors.extra = 'Enter an amount like 5000 or 5000.50';
    for (const adv of advances) {
      const u = (advUse[adv.id] ?? '').trim();
      if (!u) continue;
      if (!isMoneyText(u) || paise(u) <= 0) errors[adv.id] = 'Enter an amount like 1250 or 1250.50';
      else if (paise(u) > adv.left) errors[adv.id] = `Only ${formatINR(adv.left / 100)} is left`;
    }
    const split = splitAdvances(
      open_.map((i) => ({ id: i.id, settle: paise((alloc[i.id] ?? '').trim()) })),
      advances.map((a) => ({ id: a.id, use: paise(advUse[a.id]) })),
    );
    if (split.unplaced > 0)
      errors.allocations = 'Enter against the bills what the advance should settle';
    if (fromOld && (settledPaise || usedPaise || advancePaise || !extraPaise))
      errors.extra = 'An advance from the old software is only an amount: nothing against bills';
    if (extraPaise && (usedPaise || advancePaise))
      errors.extra = 'Use the credit or advance on its own bills first';
    if (gstRate && (settledPaise || usedPaise || advancePaise || fromOld || !extraPaise))
      errors.gstRate = 'GST goes on a receipt that is only an advance: enter the bills separately';
    if (cutTds && (settledPaise || usedPaise || advancePaise || fromOld || !extraPaise))
      errors.cutTds = 'TDS goes on a payment that is only an advance: enter the bills separately';
    for (const inv of open_) {
      const a = (alloc[inv.id] ?? '').trim();
      const t = (tds[inv.id] ?? '').trim();
      const k = (kasar[inv.id] ?? '').trim();
      const d = (disc[inv.id] ?? '').trim();
      if (!a && !t && !k && !d) continue;
      const bad = [a, t, k, d].some((v) => v && (!isMoneyText(v) || paiseFromText(v) === null));
      const [aP, tP, kP, dP] = [paise(a), paise(t), paise(k), paise(d)];
      if (bad) errors[inv.id] = 'Enter an amount like 1250 or 1250.50';
      else if (aP <= 0 && tP + kP + dP <= 0) errors[inv.id] = 'Enter the amount paid against this bill';
      else if (aP + tP + kP + dP > Math.round(num(inv.outstandingAmount) * 100))
        errors[inv.id] = `More than the ${formatINR(num(inv.outstandingAmount))} still due`;
      else
      {
        // what an advance settles is not paid again
        const rest = split.left.get(inv.id) ?? aP;
        // there may be no money at all: only TDS the customer kept, or an advance covering the rest
        if (rest > 0 || tP + kP + dP > 0)
          allocations.push({
            [billKey]: inv.id,
            allocatedAmount: rest / 100,
            ...(purchase ? {} : { tdsAmount: tP / 100 }),
            ...(kP ? { kasarAmount: kP / 100 } : {}),
            ...(dP ? { discountAmount: dP / 100 } : {}),
          });
      }
    }
    if (
      f.partyId &&
      allocations.length === 0 &&
      !split.uses.length &&
      !extraPaise &&
      Object.keys(errors).length === 0
    )
      errors.allocations = 'Enter an amount against a bill, or an advance';
    for (const inv of credits) {
      const u = (use[inv.id] ?? '').trim();
      if (!u) continue;
      const uP = isMoneyText(u) ? paiseFromText(u) : null;
      if (uP === null || uP <= 0) errors[inv.id] = 'Enter an amount like 1250 or 1250.50';
      else if (uP > Math.round(num(inv.creditAmount) * 100))
        errors[inv.id] = `Only ${formatINR(num(inv.creditAmount))} of credit is there`;
      else
        allocations.push({
          [purchase ? 'purchaseInvoiceId' : 'salesInvoiceId']: inv.id,
          allocatedAmount: -uP / 100,
        });
    }
    if (totalPaise < 0 && !errors.allocations)
      errors.allocations = 'The credit used is more than the amount settled';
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
        bankAccountId: needsBank ? f.bankId : undefined,
        amount: totalPaise / 100,
        advanceUses: split.uses.length
          ? split.uses.map((u) => ({
              advanceId: u.advanceId,
              [billKey]: u.billId,
              amount: u.amount / 100,
            }))
          : undefined,
        isOpening: fromOld || undefined,
        advanceGstRate: gstRate ? Number(gstRate) : undefined,
        advanceTds: cutTds || undefined,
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
                    setKasar({});
                    setDisc({});
                    setUse({});
                    setAdvUse({});
                    setExtra('');
                    setGstRate('');
                    setCutTds(false);
                  }}
                >
                  <option value="">Select {party}</option>
                  {lk.parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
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
                <FormField label="Bank account" htmlFor="bankId" required={needsBank} error={errs.bankId}>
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
                required={needsBank}
                error={errs.ref}
                description="Cheque no., UTR or UPI reference"
              >
                <Input id="ref" value={f.ref} onChange={(e) => set('ref', e.target.value)} />
              </FormField>
              <FormField
                label="Reference date"
                htmlFor="refDate"
                required={needsBank}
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
                  <p className="text-sm text-slate-500">No open {purchase ? 'bills' : 'invoices'}.</p>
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
                        setKasar({});
                        setDisc({});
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
                          touched(inv.id);
                        }}
                      />
                    )}
                    <div className="text-xs">
                      {offerFor(inv) ? (
                        <button
                          type="button"
                          className="text-blue-600 hover:underline"
                          onClick={() => applyDiscount(inv, offerFor(inv)!.paise)}
                        >
                          Apply {offerFor(inv)!.percent}% cash discount (
                          {formatINR(offerFor(inv)!.paise / 100)})
                        </button>
                      ) : null}
                    </div>
                    <Input
                      aria-label={`Cash discount on ${inv.code}`}
                      inputMode="decimal"
                      placeholder="Cash discount"
                      value={disc[inv.id] ?? ''}
                      onChange={(e) => {
                        setDisc((p) => ({ ...p, [inv.id]: e.target.value }));
                        touched(inv.id);
                      }}
                    />
                    <div>
                      <Input
                        aria-label={`Kasar on ${inv.code}`}
                        inputMode="decimal"
                        placeholder="Kasar (write off)"
                        value={kasar[inv.id] ?? ''}
                        onChange={(e) => {
                          setKasar((p) => ({ ...p, [inv.id]: e.target.value }));
                          touched(inv.id);
                        }}
                      />
                      {paise(alloc[inv.id]) > 0 && shortBy(inv) > 0 ? (
                        <button
                          type="button"
                          className="mt-0.5 text-xs text-blue-600 hover:underline"
                          onClick={() => {
                            setKasar((p) => ({
                              ...p,
                              [inv.id]: text(paise(p[inv.id]) + shortBy(inv)),
                            }));
                            touched(inv.id);
                          }}
                        >
                          Write off the remaining {formatINR(shortBy(inv) / 100)}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
                {credits.length ? (
                  <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2">
                    <p className="text-sm font-medium text-emerald-900">
                      {purchase ? 'Credit you hold with this supplier' : 'Credit this customer holds'}
                    </p>
                    {credits.map((inv) => (
                      <div
                        key={inv.id}
                        className="grid items-start gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
                      >
                        <div className="text-sm">
                          <p className="text-slate-800">
                            {inv.code}: {formatINR(num(inv.creditAmount))} available
                          </p>
                          {errs[inv.id] ? (
                            <p className="text-xs text-red-600">{errs[inv.id]}</p>
                          ) : null}
                        </div>
                        <Input
                          aria-label={`Credit to use from ${inv.code}`}
                          inputMode="decimal"
                          placeholder="Use (₹)"
                          value={use[inv.id] ?? ''}
                          onChange={(e) => {
                            setUse((p) => ({ ...p, [inv.id]: e.target.value }));
                            setErrs((p) => ({ ...p, [inv.id]: '', allocations: '' }));
                            setDirty(true);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
                {advances.length ? (
                  <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-2">
                    <p className="text-sm font-medium text-sky-900">
                      {purchase ? 'Advance you paid this supplier' : 'Advance this customer paid'}
                    </p>
                    {advances.map((a) => (
                      <div
                        key={a.id}
                        className="grid items-start gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
                      >
                        <div className="text-sm">
                          <p className="text-slate-800">
                            {a.code}: {formatINR(a.left / 100)} left
                          </p>
                          {errs[a.id] ? <p className="text-xs text-red-600">{errs[a.id]}</p> : null}
                        </div>
                        <Input
                          aria-label={`Advance to use from ${a.code}`}
                          inputMode="decimal"
                          placeholder="Use (₹)"
                          value={advUse[a.id] ?? ''}
                          onChange={(e) => {
                            setAdvUse((p) => ({ ...p, [a.id]: e.target.value }));
                            setErrs((p) => ({ ...p, [a.id]: '', allocations: '' }));
                            setDirty(true);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
                <FormField
                  label="Advance (not against any bill)"
                  htmlFor="extra"
                  error={errs.extra}
                  description={`Money ${purchase ? 'paid' : 'received'} before the bill. Set it against the bill later.`}
                >
                  <Input
                    id="extra"
                    inputMode="decimal"
                    placeholder="Amount (₹)"
                    value={extra}
                    onChange={(e) => {
                      setExtra(e.target.value);
                      setErrs((p) => ({ ...p, extra: '', allocations: '' }));
                      setDirty(true);
                    }}
                  />
                </FormField>
                {!purchase && extra.trim() ? (
                  <FormField
                    label="GST on this advance"
                    htmlFor="gstRate"
                    error={errs.gstRate}
                    description="Choose a rate only for a service, such as job work: GST is due on receipt and is taken as inside the amount. Goods: leave as none."
                  >
                    <Select
                      id="gstRate"
                      value={gstRate}
                      onChange={(e) => {
                        setGstRate(e.target.value);
                        setErrs((p) => ({ ...p, gstRate: '' }));
                        setDirty(true);
                      }}
                    >
                      <option value="">None (advance for goods)</option>
                      {['5', '12', '18', '28'].map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </Select>
                  </FormField>
                ) : null}
                {purchase && extra.trim() && lk.parties.find((p) => p.id === f.partyId)?.tdsCategoryId ? (
                  <div>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={cutTds}
                        onChange={(e) => {
                          setCutTds(e.target.checked);
                          setErrs((p) => ({ ...p, cutTds: '' }));
                          setDirty(true);
                        }}
                      />
                      Deduct TDS on this advance
                    </label>
                    <p className="mt-1 text-xs text-slate-500">
                      The amount is before TDS. It is set against this supplier&apos;s next TDS bill by
                      itself, so TDS is not cut twice.
                    </p>
                    {errs.cutTds ? <p className="mt-1 text-xs text-red-600">{errs.cutTds}</p> : null}
                  </div>
                ) : null}
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={fromOld}
                    onChange={(e) => {
                      setFromOld(e.target.checked);
                      setDirty(true);
                    }}
                  />
                  This advance is from the old software (no money moves now)
                </label>
                <p className="text-right text-sm text-slate-600">
                  {advancePaise ? `Advance used ${formatINR(advancePaise / 100)}. ` : ''}
                  {offPaise ? `Kasar and discount ${formatINR(offPaise / 100)}. ` : ''}
                  {usedPaise ? `Settled ${formatINR(settledPaise / 100)}, credit used ${formatINR(usedPaise / 100)}. ` : ''}
                  {purchase ? 'Total paid' : 'Total received'}:{' '}
                  <strong>{formatINR(totalPaise / 100)}</strong>
                  {moneyMoves || fromOld ? '' : ' (nothing to pay: it is already covered)'}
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
