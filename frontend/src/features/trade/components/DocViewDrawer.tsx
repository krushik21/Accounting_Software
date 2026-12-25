'use client';

import { useState } from 'react';
import { tradeApi } from '../api';
import { plainSyncError } from '@/lib/sync-error';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import { formatINR } from '@/lib/currency';
import { formatDate } from '@/lib/date';
import { stateNameFromCode } from '@/lib/validators/india';
import type { DocKind } from '../config';
import { useCloseOrder } from '../hooks';
import { docAmount, docDate, draftNeedsAccounting, num, partyOf } from '../lib';
import type { TradeDoc } from '../types';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-800">{value}</span>
    </div>
  );
}

/** Tax worked out by accounting (ERPNext): amount before tax, each GST part, and the final total. */
function GstBreakdown({ doc }: { doc: TradeDoc }) {
  const cgst = num(doc.cgstAmount);
  const sgst = num(doc.sgstAmount);
  const igst = num(doc.igstAmount);
  const noGst = cgst + sgst + igst === 0;
  const place = doc.placeOfSupply
    ? `${stateNameFromCode(doc.placeOfSupply) ?? doc.placeOfSupply} (${doc.placeOfSupply})`
    : doc.isExport
      ? 'Export (outside India)'
      : null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-slate-800">GST and total</h3>
      <Row label="Amount before GST" value={formatINR(num(doc.subtotal))} />
      {cgst > 0 ? <Row label="CGST" value={formatINR(cgst)} /> : null}
      {sgst > 0 ? <Row label="SGST" value={formatINR(sgst)} /> : null}
      {igst > 0 ? <Row label="IGST" value={formatINR(igst)} /> : null}
      {noGst ? <Row label="GST" value="No GST on this document" /> : null}
      {doc.isReverseCharge ? (
        <Row
          label="Reverse charge"
          value="Yes: you pay the GST to the government, not the supplier"
        />
      ) : null}
      {place ? <Row label="Place of supply" value={place} /> : null}
      <div className="flex justify-between gap-4 py-2 text-sm font-semibold text-slate-900">
        <span>Total</span>
        <span>{formatINR(docAmount(doc))}</span>
      </div>
      {doc.status === 'DRAFT' ? (
        <p className="text-xs text-slate-500">
          This is a draft. Check the GST above, then submit to post it to the books.
        </p>
      ) : null}
    </section>
  );
}

/** The printed copy (PDF) of a submitted sales invoice or credit note. */
function PrintButton({ kind, doc }: { kind: DocKind; doc: TradeDoc }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const open = async () => {
    setBusy(true);
    setProblem('');
    // opened before the wait, so the browser does not treat it as an unasked pop-up
    const tab = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await tradeApi.pdf(kind, doc.id));
      if (tab) tab.location.href = url;
      else {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${doc.code}.pdf`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      tab?.close();
      setProblem('The PDF could not be made just now. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-1">
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={open}>
        {busy ? 'Preparing…' : 'Print / PDF'}
      </Button>
      {problem ? <p className="text-xs text-red-600">{problem}</p> : null}
    </section>
  );
}

/** A partly received / delivered order whose rest is not coming can be closed, and opened again. */
function CloseOrder({ kind, doc, onDone }: { kind: DocKind; doc: TradeDoc; onDone: () => void }) {
  const change = useCloseOrder(kind);
  const closed = doc.status === 'CLOSED';
  const partly =
    doc.status.startsWith('PARTIALLY_') ||
    (doc.status === 'SUBMITTED' && (doc.items ?? []).some((l) => num(l.billedQty) > 0));
  if (!closed && !partly) return null;
  return (
    <section className="space-y-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={change.isPending}
        onClick={() => change.mutate({ id: doc.id, closed: !closed }, { onSuccess: onDone })}
      >
        {closed ? 'Open the order again' : 'Close order'}
      </Button>
      <p className="text-xs text-slate-500">
        {closed
          ? 'Nothing more can be received, delivered or billed from the order while it is closed.'
          : 'Use this when the rest of the order is not coming. What was already received or delivered can still be billed.'}
      </p>
    </section>
  );
}

export function DocViewDrawer({
  kind,
  doc,
  onClose,
}: {
  kind: DocKind;
  doc: TradeDoc | null;
  onClose: () => void;
}) {
  return (
    <Drawer
      open={Boolean(doc)}
      onClose={onClose}
      size="lg"
      title={doc ? `${kind.label} ${doc.code}` : kind.label}
      description={kind.help}
    >
      {doc ? (
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <Row label="Status" value={<StatusBadge status={doc.status} />} />
            {doc.syncStatus ? (
              <Row label="Accounting sync" value={<StatusBadge status={doc.syncStatus} />} />
            ) : null}
            {doc.syncError ? (
              <Row
                label="Sync problem"
                value={<span className="text-red-600">{plainSyncError(doc.syncError)}</span>}
              />
            ) : null}
            <Row label={doc.supplier ? 'Supplier' : 'Customer'} value={partyOf(doc)} />
            <Row label="Date" value={formatDate(docDate(doc, kind))} />
            {doc.warehouse ? <Row label="Warehouse" value={doc.warehouse.name} /> : null}
            {doc.billNo ? <Row label="Supplier bill no." value={doc.billNo} /> : null}
            {(doc.purchaseReceipt ??
            doc.deliveryNote ??
            doc.purchaseInvoice ??
            doc.salesInvoice) ? (
              <Row
                label="Against"
                value={
                  (
                    doc.purchaseReceipt ??
                    doc.deliveryNote ??
                    doc.purchaseInvoice ??
                    doc.salesInvoice
                  )?.code
                }
              />
            ) : null}
            {doc.modeOfPayment ? <Row label="Mode" value={doc.modeOfPayment} /> : null}
            {doc.subtotal == null ? <Row label="Amount" value={formatINR(docAmount(doc))} /> : null}
            {doc.outstandingAmount != null && kind.key === 'invoice' ? (
              <>
                <Row label="Paid" value={formatINR(num(doc.paidAmount))} />
                <Row label="Still due" value={formatINR(num(doc.outstandingAmount))} />
              </>
            ) : null}
            {num(doc.tdsAmount) > 0 ? (
              <Row label="TDS" value={formatINR(num(doc.tdsAmount))} />
            ) : null}
            {doc.rateOnly ? (
              <Row label="Kind" value="Rate difference (no quantity returned)" />
            ) : null}
            {doc.reason ? <Row label="Reason" value={doc.reason} /> : null}
            {doc.notes ? <Row label="Notes" value={doc.notes} /> : null}
            {doc.status === 'CANCELLED' ? (
              <Row label="Cancelled because" value={doc.cancelReason ?? '—'} />
            ) : null}
          </div>

          {kind.side === 'sales' &&
          (kind.key === 'invoice' || kind.key === 'note') &&
          !['DRAFT', 'CANCELLED'].includes(doc.status) &&
          doc.syncStatus === 'SUCCESS' ? (
            <PrintButton kind={kind} doc={doc} />
          ) : null}

          {kind.key === 'order' ? <CloseOrder kind={kind} doc={doc} onDone={onClose} /> : null}

          {draftNeedsAccounting(kind.key, doc) ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Accounting has not confirmed this draft, so the GST is not final and it cannot be
              submitted.
            </p>
          ) : null}
          {doc.subtotal != null ? <GstBreakdown doc={doc} /> : null}

          {doc.items?.length ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Items</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Quantity</th>
                      <th className="px-3 py-2 text-right">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.items.map((l) => (
                      <tr key={l.id} className="border-t border-slate-100">
                        <td className="px-3 py-2">
                          {l.item.itemCode} · {l.item.itemName}
                          {l.lotNumber ? (
                            <span className="text-xs text-slate-500"> (lot {l.lotNumber})</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {String(l.qty)} {l.uom.name}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {l.rate != null ? formatINR(num(l.rate)) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {num(doc.advanceAmount) > 0 ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">
                Advance{doc.isOpening ? ' (from the old software)' : ''}
              </h3>
              <Row label="Amount" value={formatINR(num(doc.advanceAmount))} />
              {doc.advanceGstRate ? (
                <Row label="GST inside it" value={`${doc.advanceGstRate}%`} />
              ) : null}
              {num(doc.tdsAmount) > 0 ? (
                <Row label="TDS cut from it" value={formatINR(num(doc.tdsAmount))} />
              ) : null}
              <Row
                label="Left to use"
                value={formatINR(num(doc.advanceAmount) - num(doc.advanceUsed))}
              />
            </section>
          ) : null}

          {doc.advanceUses?.length ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Set from advance</h3>
              {doc.advanceUses.map((u) => (
                <Row
                  key={u.id}
                  label={`${(u.purchaseInvoice ?? u.salesInvoice)?.code ?? ''} from ${u.advance.code}`}
                  value={formatINR(num(u.amount))}
                />
              ))}
            </section>
          ) : null}

          {doc.billAdvances?.length ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Set from advance</h3>
              {doc.billAdvances.map((u) => (
                <Row
                  key={u.advance.code}
                  label={`From ${u.advance.code} (TDS already cut)`}
                  value={formatINR(num(u.amount))}
                />
              ))}
            </section>
          ) : null}

          {doc.allocations?.length ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Settles</h3>
              {doc.allocations.map((a) => (
                <Row
                  key={a.id}
                  label={
                    ((a.purchaseInvoice ?? a.salesInvoice)?.code ?? '') +
                    (num(a.allocatedAmount) < 0 ? ' (credit used)' : '')
                  }
                  value={
                    formatINR(num(a.allocatedAmount)) +
                    (num(a.tdsAmount) > 0 ? ` + TDS ${formatINR(num(a.tdsAmount))}` : '') +
                    (num(a.kasarAmount) > 0 ? ` + kasar ${formatINR(num(a.kasarAmount))}` : '') +
                    (num(a.discountAmount) > 0
                      ? ` + discount ${formatINR(num(a.discountAmount))}`
                      : '')
                  }
                />
              ))}
            </section>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}
