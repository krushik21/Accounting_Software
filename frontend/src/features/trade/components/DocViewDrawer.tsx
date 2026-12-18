'use client';

import { StatusBadge } from '@/components/common/StatusBadge';
import { Drawer } from '@/components/ui/drawer';
import { formatINR } from '@/lib/currency';
import { formatDate } from '@/lib/date';
import type { DocKind } from '../config';
import { docAmount, docDate, num, partyOf } from '../lib';
import type { TradeDoc } from '../types';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-800">{value}</span>
    </div>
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
                value={<span className="text-red-600">{doc.syncError}</span>}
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
            <Row label="Amount" value={formatINR(docAmount(doc))} />
            {doc.outstandingAmount != null && kind.key === 'invoice' ? (
              <>
                <Row label="Paid" value={formatINR(num(doc.paidAmount))} />
                <Row label="Still due" value={formatINR(num(doc.outstandingAmount))} />
              </>
            ) : null}
            {num(doc.tdsAmount) > 0 ? (
              <Row label="TDS" value={formatINR(num(doc.tdsAmount))} />
            ) : null}
            {doc.reason ? <Row label="Reason" value={doc.reason} /> : null}
            {doc.notes ? <Row label="Notes" value={doc.notes} /> : null}
            {doc.status === 'CANCELLED' ? (
              <Row label="Cancelled because" value={doc.cancelReason ?? '—'} />
            ) : null}
          </div>

          {doc.items?.length ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Items</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Qty</th>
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

          {doc.allocations?.length ? (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Settles</h3>
              {doc.allocations.map((a) => (
                <Row
                  key={a.id}
                  label={(a.purchaseInvoice ?? a.salesInvoice)?.code ?? ''}
                  value={
                    formatINR(num(a.allocatedAmount)) +
                    (num(a.tdsAmount) > 0 ? ` + TDS ${formatINR(num(a.tdsAmount))}` : '')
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
