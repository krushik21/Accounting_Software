'use client';

import { statusLabel } from '@/components/common/StatusBadge';
import { useMemo, useState } from 'react';
import { ErrorBanner } from '@/components/forms/ErrorBanner';
import { FormActions } from '@/components/forms/FormActions';
import { FormField } from '@/components/forms/FormField';
import { Checkbox } from '@/components/ui/checkbox';
import { Drawer, DrawerForm } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/date';
import { scrollToFirstProblem } from '@/lib/form-errors';
import { toast } from '@/lib/toast';
import { ApiClientError } from '@/services/api/api-error';
import { KINDS, type DocKind } from '../config';
import { useSaveDoc } from '../hooks';
import {
  billableQty,
  docDate,
  hasUnbilled,
  isLive,
  num,
  pendingQty,
  receivableQty,
  todayIso,
} from '../lib';
import { stockOf, useLookups, useSourceDocs, useStockBalance } from '../lookups';
import type { DocLine, TradeDoc } from '../types';
import {
  blankLine,
  checkLines,
  LinesEditor,
  newKey,
  type FormLine,
  stockShortText,
  type StockHint,
} from './LinesEditor';

/** Order, goods receipt / delivery, and bill / invoice: a party, dates, optional source, and item lines. */
export function BasicDocForm({
  kind,
  open,
  onClose,
  editing,
}: {
  kind: DocKind;
  open: boolean;
  onClose: () => void;
  /** A draft being corrected: the form starts with its values and saves over it. */
  editing?: TradeDoc;
}) {
  const side = kind.side;
  const purchase = side === 'purchase';
  const isOrder = kind.key === 'order';
  const isMove = kind.key === 'movement';
  const isInvoice = kind.key === 'invoice';

  const moveKind = KINDS[side].find((k) => k.key === 'movement')!;
  const orderKind = KINDS[side].find((k) => k.key === 'order')!;
  const lk = useLookups(side, purchase && isInvoice);
  const create = useSaveDoc(kind, editing?.id);
  // Sales orders show stock as a hint; deliveries must not ask for more than the warehouse holds.
  const showStock = !purchase && (isOrder || isMove);
  const stockRows = useStockBalance(showStock).data ?? [];

  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<ApiClientError | null>(null);
  const e0 = editing as (TradeDoc & Record<string, unknown>) | undefined;
  const [f, setF] = useState({
    partyId: (e0?.supplier ?? e0?.customer)?.id ?? '',
    date: e0 ? String(docDate(e0, kind) ?? todayIso()).slice(0, 10) : todayIso(),
    expectedDate: e0 ? String(e0.expectedDate ?? '').slice(0, 10) : '',
    billNo: '',
    billDate: todayIso(),
    termsId: e0?.paymentTerms?.id ?? '',
    series: 'SALES',
    warehouseId: e0?.warehouse?.id ?? '',
    challan: e0 ? String(e0.supplierChallanNo ?? '') : '',
    notes: e0?.notes ?? '',
    orderIds: e0
      ? ([purchase ? e0.purchaseOrderId : e0.salesOrderId].filter(Boolean) as string[])
      : [],
    moveIds: [] as string[],
    applyTds: false,
    tdsCategoryId: '',
    reverseCharge: false,
  });
  const [lines, setLines] = useState<FormLine[]>(
    editing?.items?.length
      ? editing.items.map((l): FormLine => {
          const r = l as unknown as Record<string, string | null | undefined>;
          const links: Record<string, string> = {};
          for (const k of ['poItemId', 'soItemId']) if (r[k]) links[k] = r[k] as string;
          return {
            key: newKey(),
            itemId: l.itemId,
            uomId: l.uomId,
            qty: String(num(l.qty)),
            rate: String(num(l.rate)),
            lotNumber: l.lotNumber ?? '',
            links,
          };
        })
      : [blankLine()],
  );
  // Orders and receipts / deliveries load only once a party is chosen, and show only that party's.
  const orders = useSourceDocs(side, 'order', !isOrder && Boolean(f.partyId), f.partyId);
  const moves = useSourceDocs(side, 'movement', isInvoice && Boolean(f.partyId), f.partyId);
  const warehouseName = lk.warehouses.find((w) => w.id === f.warehouseId)?.name ?? '';
  // A bill / invoice line with no receipt / delivery behind it moves the stock itself (goods only).
  const isDirectGoods = (l: FormLine) =>
    isInvoice &&
    Boolean(l.itemId) &&
    lk.items.find((i) => i.id === l.itemId)?.itemType === 'GOODS' &&
    !l.links.prItemId &&
    !l.links.dlnItemId;
  const hasDirectGoods = lines.some(isDirectGoods);
  const stockHint: StockHint | undefined = showStock
    ? {
        strict: isMove && !lk.settings?.negativeStockAllowed,
        where: isMove ? warehouseName : 'all warehouses',
        available: (l) => {
          if (!l.itemId || !l.uomId) return null;
          if (isMove && !f.warehouseId) return null;
          return stockOf(
            stockRows,
            l.itemId,
            l.uomId,
            isMove ? f.warehouseId : undefined,
            isMove ? l.lotNumber.trim() || undefined : undefined,
          );
        },
      }
    : undefined;
  const [copied, setCopied] = useState(
    Boolean(
      editing?.items?.some(
        (l) => (l as unknown as Record<string, unknown>)[purchase ? 'poItemId' : 'soItemId'],
      ),
    ),
  );
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setDirty(true);
    setF((p) => ({ ...p, [k]: v }));
    setErr((e) => ({ ...e, [k]: '' }));
  };

  // What stops the save, in words. Stock is known live, so it blocks the button before any click.
  const lineName = (l: FormLine, i: number) => {
    const code = lk.items.find((x) => x.id === l.itemId)?.itemCode;
    return `Line ${i + 1}${code ? ` (${code})` : ''}`;
  };
  const overStock = stockHint?.strict
    ? lines.flatMap((l, i) => {
        const have = stockHint.available(l);
        if (have == null || l.qty.trim() === '' || !(Number(l.qty) > have)) return [];
        return [
          { key: l.key, text: `${lineName(l, i)}: ${stockShortText(have, stockHint.where)}` },
        ];
      })
    : [];
  const overKeys = new Set(overStock.map((o) => o.key));
  const problems = [
    ...new Set([
      ...Object.values(err).filter(Boolean),
      ...lines.flatMap((l, i) =>
        l.error && !overKeys.has(l.key) ? [`${lineName(l, i)}: ${l.error}`] : [],
      ),
      ...overStock.map((o) => o.text),
    ]),
  ];

  const partyLabel = purchase ? 'Supplier' : 'Customer';
  const openOrders = useMemo(
    () =>
      (orders.data ?? []).filter(
        (o) =>
          Boolean(f.partyId) &&
          isLive(o) &&
          // nothing more comes from a closed order: its receipts / deliveries are billed on their own
          o.status !== 'CLOSED' &&
          // a receipt / delivery only makes sense while goods are still pending; a bill can follow a fully received order
          (isInvoice || o.status === 'SUBMITTED' || o.status.startsWith('PARTIALLY_')) &&
          // goods already brought in by a bill / invoice made straight from the order need no receipt / delivery
          (isInvoice ||
            (o.items ?? []).some(
              (l) => receivableQty(l, purchase ? 'receivedQty' : 'deliveredQty') > 0,
            )) &&
          // a bill can follow a received order, but not one that is already billed in full
          (!isInvoice || hasUnbilled(o)) &&
          (!f.partyId || (o.supplier ?? o.customer)?.id === f.partyId),
      ),
    [orders.data, f.partyId, isInvoice],
  );
  const liveMoves = useMemo(
    () =>
      (moves.data ?? []).filter(
        (m) =>
          Boolean(f.partyId) &&
          isLive(m) &&
          hasUnbilled(m, !purchase) &&
          (!f.partyId || (m.supplier ?? m.customer)?.id === f.partyId),
      ),
    [moves.data, f.partyId],
  );

  /** The still-pending lines of one source document, each tied to the line it came from. */
  function linesFrom(doc: TradeDoc, srcKey: 'order' | 'move'): FormLine[] {
    const billed: keyof DocLine = 'billedQty';
    const done: keyof DocLine = purchase ? 'receivedQty' : 'deliveredQty';
    return (doc.items ?? [])
      .map((l): FormLine => {
        // an order line is "pending" for a receipt by what was received; for a bill, by what was billed
        const pend =
          srcKey === 'order'
            ? isInvoice
              ? pendingQty(l, billed)
              : receivableQty(l, done)
            : // a sales invoice cannot take goods the customer sent back; a purchase bill may (the supplier's paper decides)
              billableQty(l, !purchase);
        const links: Record<string, string> = {};
        if (srcKey === 'order') links[purchase ? 'poItemId' : 'soItemId'] = l.id;
        else {
          links[purchase ? 'prItemId' : 'dlnItemId'] = l.id;
          const orderLink = (l as unknown as Record<string, string | null>)[
            purchase ? 'poItemId' : 'soItemId'
          ];
          if (orderLink) links[purchase ? 'poItemId' : 'soItemId'] = orderLink;
        }
        // A bill / invoice line copied from a receipt / delivery is also counted on its order line,
        // so it cannot take more than the order has left.
        let max = pend;
        // Purchase: the form starts at what was kept (received - returned - billed), but allows up to
        // what was received, because the supplier's own bill may still show the full quantity.
        const kept = srcKey === 'move' ? billableQty(l, true) : pend;
        const soft = purchase && srcKey === 'move' && kept < pend ? kept : undefined;
        const orderLineId = links[purchase ? 'poItemId' : 'soItemId'];
        if (srcKey === 'move' && isInvoice && orderLineId) {
          const orderLine = (orders.data ?? [])
            .flatMap((o) => o.items ?? [])
            .find((x) => x.id === orderLineId);
          if (orderLine) max = Math.min(max, pendingQty(orderLine, billed));
        }
        return {
          key: newKey(),
          itemId: l.itemId,
          uomId: l.uomId,
          qty: (soft ?? max) > 0 ? String(Math.min(soft ?? max, max)) : '',
          rate: l.rate != null ? String(l.rate) : '',
          srcRate: l.rate != null ? String(l.rate) : undefined,
          soft,
          lotNumber: l.lotNumber ?? '',
          links,
          max,
        };
      })
      .filter((l) => (l.max ?? 0) > 0);
  }

  /** Lines come from the chosen receipts / deliveries (one bill may cover several), else from the chosen orders. */
  function applySources(orderIds: string[], moveIds: string[]) {
    const picked = moveIds
      .map((id) => liveMoves.find((x) => x.id === id))
      .filter((m): m is TradeDoc => Boolean(m));
    const chosenOrders = orderIds
      .map((id) => openOrders.find((x) => x.id === id))
      .filter((o): o is TradeDoc => Boolean(o));
    // Ticked receipts / deliveries bring their own lines. A ticked order none of them came from
    // brings its pending lines too, so no ticked order is left out.
    const covered = new Set(
      picked.flatMap((m) =>
        (m.items ?? []).map(
          (l) =>
            (l as unknown as Record<string, string | null>)[purchase ? 'poItemId' : 'soItemId'],
        ),
      ),
    );
    const next = [
      ...picked.flatMap((m) => linesFrom(m, 'move')),
      ...chosenOrders
        .filter((o) => !(o.items ?? []).some((l) => covered.has(l.id)))
        .flatMap((o) => linesFrom(o, 'order')),
    ];
    setLines(next.length ? next : [blankLine()]);
    setCopied(next.length > 0);
    if (!next.length && (picked.length || chosenOrders.length))
      toast.info('Nothing is pending on that document');
    setDirty(true);
  }

  const toggleOrder = (id: string) => {
    const orderIds = f.orderIds.includes(id)
      ? f.orderIds.filter((x) => x !== id)
      : [...f.orderIds, id];
    set('orderIds', orderIds);
    applySources(orderIds, f.moveIds);
    const o = openOrders.find((x) => x.id === id);
    if (o?.paymentTerms?.id && !f.termsId) set('termsId', o.paymentTerms.id);
  };
  const toggleMove = (id: string) => {
    const moveIds = f.moveIds.includes(id) ? f.moveIds.filter((x) => x !== id) : [...f.moveIds, id];
    set('moveIds', moveIds);
    applySources(f.orderIds, moveIds);
  };
  const clearSource = () => {
    setCopied(false);
    setLines([blankLine()]);
  };

  const submit: React.FormEventHandler = (e) => {
    e.preventDefault();
    setServerError(null);
    const errors: Record<string, string> = {};
    if (!f.partyId) errors.partyId = `Select a ${partyLabel.toLowerCase()}`;
    if (!f.date) errors.date = 'Enter the date';
    if ((isMove || hasDirectGoods) && !f.warehouseId) errors.warehouseId = 'Select the warehouse';
    if (purchase && isInvoice) {
      if (!f.billNo.trim()) errors.billNo = "Enter the supplier's bill number";
      if (!f.billDate) errors.billDate = 'Enter the bill date';
      if (f.applyTds && !f.tdsCategoryId) errors.tdsCategoryId = 'Select the TDS section';
    }
    if (isInvoice && lk.settings) {
      if (
        purchase &&
        lk.settings.poRequiredForPurchaseInvoice &&
        !f.orderIds.length &&
        !f.moveIds.length
      )
        errors.orderId = 'Company setting: a purchase order is required for a bill';
      if (
        !purchase &&
        lk.settings.soRequiredForSalesInvoice &&
        !f.orderIds.length &&
        !f.moveIds.length
      )
        errors.orderId = 'Company setting: a sales order is required for an invoice';
    }
    const chk = checkLines(lines, {
      needRate: true,
      needLot: (id, l) =>
        Boolean((isMove || isDirectGoods(l)) && lk.items.find((i) => i.id === id)?.trackLots),
      maxStock: stockHint?.strict
        ? (l) => ({ have: stockHint.available(l), where: stockHint.where })
        : undefined,
    });
    setLines(chk.lines);
    setErr(errors);
    if (Object.keys(errors).length || !chk.ok) {
      scrollToFirstProblem();
      return;
    }

    const party = purchase ? { supplierId: f.partyId } : { customerId: f.partyId };
    const items = chk.lines.map((l) => ({
      itemId: l.itemId,
      uomId: l.uomId,
      qty: Number(l.qty),
      rate: Number(l.rate),
      ...(isMove || isInvoice ? l.links : {}),
      ...((isMove || isDirectGoods(l)) && l.lotNumber.trim()
        ? { lotNumber: l.lotNumber.trim() }
        : {}),
    }));
    const orderKey = purchase ? 'purchaseOrderId' : 'salesOrderId';
    const moveKey = purchase ? 'purchaseReceiptId' : 'deliveryNoteId';
    const body: Record<string, unknown> = { ...party, items, notes: f.notes.trim() || undefined };
    if (isOrder) {
      Object.assign(body, {
        orderDate: f.date,
        expectedDate: f.expectedDate || undefined,
        paymentTermsId: f.termsId || undefined,
      });
    } else if (isMove) {
      Object.assign(body, {
        [purchase ? 'receiptDate' : 'deliveryDate']: f.date,
        warehouseId: f.warehouseId,
        // the header link names one order; with several, every line still points at its own order line
        [orderKey]: f.orderIds.length === 1 ? f.orderIds[0] : undefined,
        ...(purchase ? { supplierChallanNo: f.challan.trim() || undefined } : {}),
      });
    } else {
      Object.assign(body, {
        postingDate: f.date,
        ...(!purchase && f.series !== 'SALES' ? { series: f.series } : {}),
        paymentTermsId: f.termsId || undefined,
        warehouseId: hasDirectGoods ? f.warehouseId : undefined,
        [orderKey]: f.orderIds.length === 1 && !f.moveIds.length ? f.orderIds[0] : undefined,
        // the header link names one document; with several, every line still points at its own receipt line
        [moveKey]: f.moveIds.length === 1 ? f.moveIds[0] : undefined,
        ...(purchase
          ? {
              billNo: f.billNo.trim(),
              billDate: f.billDate,
              applyTds: f.applyTds,
              tdsCategoryId: f.applyTds ? f.tdsCategoryId : undefined,
              isReverseCharge: f.reverseCharge,
            }
          : {}),
      });
    }
    create.mutate(body, {
      onSuccess: () => onClose(),
      onError: (er) => setServerError(er instanceof ApiClientError ? er : null),
    });
  };

  const total = lines.reduce((s, l) => s + num(l.qty) * num(l.rate), 0);
  const dateLabel = isOrder
    ? 'Order date'
    : isMove
      ? purchase
        ? 'Receipt date'
        : 'Delivery date'
      : isInvoice && purchase
        ? 'Posting date'
        : 'Invoice date';

  return (
    <Drawer
      open={open}
      onClose={onClose}
      isDirty={dirty}
      size="xl"
      title={
        editing
          ? `Edit ${kind.label.toLowerCase()} ${editing.code}`
          : `New ${kind.label.toLowerCase()}`
      }
      description={kind.help}
    >
      <DrawerForm
        onSubmit={submit}
        body={
          <>
            <ErrorBanner error={serverError} />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={partyLabel} htmlFor="partyId" required error={err.partyId}>
                <Select
                  id="partyId"
                  value={f.partyId}
                  onChange={(e) => {
                    set('partyId', e.target.value);
                    set('orderIds', []);
                    set('moveIds', []);
                    clearSource();
                  }}
                >
                  <option value="">Select {partyLabel.toLowerCase()}</option>
                  {lk.parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={dateLabel} htmlFor="date" required error={err.date}>
                <Input
                  id="date"
                  type="date"
                  value={f.date}
                  onChange={(e) => set('date', e.target.value)}
                />
              </FormField>

              {isOrder ? (
                <FormField label="Expected date" htmlFor="expectedDate">
                  <Input
                    id="expectedDate"
                    type="date"
                    value={f.expectedDate}
                    onChange={(e) => set('expectedDate', e.target.value)}
                  />
                </FormField>
              ) : null}

              {isMove ? (
                <FormField label="Warehouse" htmlFor="warehouseId" required error={err.warehouseId}>
                  <Select
                    id="warehouseId"
                    value={f.warehouseId}
                    onChange={(e) => set('warehouseId', e.target.value)}
                  >
                    <option value="">Select warehouse</option>
                    {lk.warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : null}

              {isInvoice && hasDirectGoods ? (
                <FormField
                  label="Warehouse"
                  htmlFor="warehouseId"
                  required
                  error={err.warehouseId}
                  description={
                    purchase
                      ? 'Some goods have no receipt, so this bill adds them to stock in this warehouse. Do not also receive them.'
                      : 'Some goods have no delivery note, so this invoice takes them out of stock from this warehouse. Do not also deliver them.'
                  }
                >
                  <Select
                    id="warehouseId"
                    value={f.warehouseId}
                    onChange={(e) => set('warehouseId', e.target.value)}
                  >
                    <option value="">Select warehouse</option>
                    {lk.warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : null}

              {isMove && purchase ? (
                <FormField label="Supplier challan no." htmlFor="challan">
                  <Input
                    id="challan"
                    value={f.challan}
                    onChange={(e) => set('challan', e.target.value)}
                  />
                </FormField>
              ) : null}

              {!isOrder ? (
                <FormField
                  className="sm:col-span-2"
                  label={purchase ? 'From purchase orders' : 'From sales orders'}
                  error={err.orderId}
                  description={
                    isMove
                      ? 'Optional. Tick one or more: copies the lines still pending on each order.'
                      : 'Optional unless your company settings require it. Tick one or more orders.'
                  }
                >
                  <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                    {openOrders.length === 0 ? (
                      <p className="px-1 py-1 text-sm text-slate-500">
                        {f.partyId ? 'No open orders for this party.' : 'Select the party first.'}
                      </p>
                    ) : null}
                    {openOrders.map((o) => (
                      <label
                        key={o.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <Checkbox
                          checked={f.orderIds.includes(o.id)}
                          onChange={() => toggleOrder(o.id)}
                        />
                        <span className="font-mono text-xs">{o.code}</span>
                        <span className="text-slate-500">{formatDate(docDate(o, orderKind))}</span>
                        <span className="text-slate-500">· {statusLabel(o.status)}</span>
                      </label>
                    ))}
                  </div>
                </FormField>
              ) : null}

              {isInvoice ? (
                <FormField
                  className="sm:col-span-2"
                  label={purchase ? 'From purchase receipts' : 'From delivery notes'}
                  description="Optional. Tick one or more: the bill covers only goods received / delivered and not yet billed."
                >
                  <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                    {liveMoves.length === 0 ? (
                      <p className="px-1 py-1 text-sm text-slate-500">
                        {f.partyId
                          ? 'Nothing left to bill for this party.'
                          : 'Select the party first.'}
                      </p>
                    ) : null}
                    {liveMoves.map((m) => (
                      <label
                        key={m.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <Checkbox
                          checked={f.moveIds.includes(m.id)}
                          onChange={() => toggleMove(m.id)}
                        />
                        <span className="font-mono text-xs">{m.code}</span>
                        <span className="text-slate-500">{formatDate(docDate(m, moveKind))}</span>
                        <span className="text-slate-500">
                          · {m.items?.filter((l) => pendingQty(l, 'billedQty') > 0).length ?? 0}{' '}
                          line(s) to bill
                        </span>
                      </label>
                    ))}
                  </div>
                </FormField>
              ) : null}

              {isInvoice && purchase ? (
                <>
                  <FormField label="Supplier bill no." htmlFor="billNo" required error={err.billNo}>
                    <Input
                      id="billNo"
                      value={f.billNo}
                      onChange={(e) => set('billNo', e.target.value)}
                    />
                  </FormField>
                  <FormField
                    label="Supplier bill date"
                    htmlFor="billDate"
                    required
                    error={err.billDate}
                  >
                    <Input
                      id="billDate"
                      type="date"
                      value={f.billDate}
                      onChange={(e) => set('billDate', e.target.value)}
                    />
                  </FormField>
                </>
              ) : null}

              {isInvoice && !purchase ? (
                <FormField label="Number series" htmlFor="series">
                  <Select
                    id="series"
                    value={f.series}
                    onChange={(e) => set('series', e.target.value)}
                  >
                    <option value="SALES">Sales (SINV)</option>
                    <option value="JOBWORK">Job work / majuri (JW)</option>
                  </Select>
                </FormField>
              ) : null}

              {!isMove ? (
                <FormField label="Payment terms" htmlFor="termsId">
                  <Select
                    id="termsId"
                    value={f.termsId}
                    onChange={(e) => set('termsId', e.target.value)}
                  >
                    <option value="">Party default</option>
                    {lk.terms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : null}
            </div>

            {isInvoice && purchase ? (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <Checkbox
                    checked={f.reverseCharge}
                    onChange={(e) => set('reverseCharge', e.target.checked)}
                  />
                  <span>
                    Reverse charge: you pay the GST on this bill yourself (supplier did not charge
                    it)
                  </span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <Checkbox
                    checked={f.applyTds}
                    onChange={(e) => set('applyTds', e.target.checked)}
                  />
                  <span>
                    Deduct TDS: keep back part of the payment and pay it to the government for the
                    supplier
                  </span>
                </label>
                {f.applyTds ? (
                  <FormField
                    label="TDS section"
                    htmlFor="tdsCategoryId"
                    required
                    error={err.tdsCategoryId}
                  >
                    <Select
                      id="tdsCategoryId"
                      value={f.tdsCategoryId}
                      onChange={(e) => set('tdsCategoryId', e.target.value)}
                    >
                      <option value="">Select section</option>
                      {lk.tdsSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                    {!lk.tdsLoading && !lk.tdsSections.length ? (
                      <p className="text-xs text-amber-700">
                        No TDS sections could be loaded from accounting. Close this form and open it again in
                        a minute, or untick Deduct TDS.
                      </p>
                    ) : null}
                  </FormField>
                ) : null}
              </div>
            ) : null}

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800">Items</h3>
                {copied ? (
                  <span className="text-xs text-slate-500">
                    Copied from the source: you can lower a quantity, not raise it above what is
                    pending.
                  </span>
                ) : null}
              </div>
              <LinesEditor
                lines={lines}
                onChange={(l) => {
                  setDirty(true);
                  setLines(l);
                }}
                items={lk.items}
                uoms={lk.uoms}
                side={side}
                showLot={isMove || isInvoice}
                lockedItems={copied}
                stock={stockHint}
              />
              <p className="text-right text-sm text-slate-600">
                Items total before GST:{' '}
                <strong>
                  ₹
                  {total.toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </p>
            </section>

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
            disabled={overStock.length > 0}
            problems={problems}
          />
        }
      />
    </Drawer>
  );
}
