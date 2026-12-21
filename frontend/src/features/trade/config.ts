import type { DocKey, Side, TradeDoc } from './types';

export interface DocKind {
  side: Side;
  key: DocKey;
  tab: string;
  label: string;
  /** REST path (after the /proxy prefix). */
  path: string;
  dateField: keyof TradeDoc;
  /** Has a retry-sync endpoint (documents sent to the accounting engine). */
  syncs: boolean;
  /** Plain-words help shown above the list. */
  help: string;
}

export const PARTY_KIND = { purchase: 'supplier', sales: 'customer' } as const;

export const KINDS: Record<Side, DocKind[]> = {
  purchase: [
    {
      side: 'purchase',
      key: 'order',
      tab: 'Orders',
      label: 'Purchase order',
      path: 'purchase-orders',
      dateField: 'orderDate',
      syncs: false,
      help: 'What you ordered from a supplier. It is only a record: nothing moves in stock or accounts.',
    },
    {
      side: 'purchase',
      key: 'movement',
      tab: 'Receipts',
      label: 'Purchase receipt',
      path: 'purchase-receipts',
      dateField: 'receiptDate',
      syncs: false,
      help: 'Goods that arrived. Submitting adds them to stock. Pick the order to copy its pending lines; receive all or part.',
    },
    {
      side: 'purchase',
      key: 'return',
      tab: 'Returns',
      label: 'Purchase return',
      path: 'purchase-returns',
      dateField: 'returnDate',
      syncs: false,
      help: 'Goods sent back to the supplier. Submitting takes them out of stock.',
    },
    {
      side: 'purchase',
      key: 'invoice',
      tab: 'Bills',
      label: 'Purchase bill',
      path: 'purchase-invoices',
      dateField: 'postingDate',
      syncs: true,
      help: "The supplier's bill. It goes to accounting (GST, TDS and reverse charge are worked out there).",
    },
    {
      side: 'purchase',
      key: 'note',
      tab: 'Debit notes',
      label: 'Debit note',
      path: 'debit-notes',
      dateField: 'postingDate',
      syncs: true,
      help: 'Reduces a bill when goods are returned or the price was wrong. This is how you correct a submitted bill.',
    },
    {
      side: 'purchase',
      key: 'payment',
      tab: 'Payments',
      label: 'Supplier payment',
      path: 'supplier-payments',
      dateField: 'postingDate',
      syncs: true,
      help: 'Money paid to a supplier against one or more bills.',
    },
  ],
  sales: [
    {
      side: 'sales',
      key: 'order',
      tab: 'Orders',
      label: 'Sales order',
      path: 'sales-orders',
      dateField: 'orderDate',
      syncs: false,
      help: 'What a customer ordered. It is only a record: nothing moves in stock or accounts.',
    },
    {
      side: 'sales',
      key: 'movement',
      tab: 'Deliveries',
      label: 'Delivery note',
      path: 'delivery-notes',
      dateField: 'deliveryDate',
      syncs: false,
      help: 'Goods sent to the customer. Submitting takes them out of stock. Pick the order to copy its pending lines; deliver all or part.',
    },
    {
      side: 'sales',
      key: 'return',
      tab: 'Returns',
      label: 'Sales return',
      path: 'sales-returns',
      dateField: 'returnDate',
      syncs: false,
      help: 'Goods the customer sent back. Submitting puts them back in stock.',
    },
    {
      side: 'sales',
      key: 'invoice',
      tab: 'Invoices',
      label: 'Sales invoice',
      path: 'sales-invoices',
      dateField: 'postingDate',
      syncs: true,
      help: 'The bill to your customer. It goes to accounting, which works out GST.',
    },
    {
      side: 'sales',
      key: 'note',
      tab: 'Credit notes',
      label: 'Credit note',
      path: 'credit-notes',
      dateField: 'postingDate',
      syncs: true,
      help: 'Reduces an invoice when goods come back or the price was wrong. This is how you correct a submitted invoice.',
    },
    {
      side: 'sales',
      key: 'payment',
      tab: 'Receipts',
      label: 'Customer receipt',
      path: 'customer-payments',
      dateField: 'postingDate',
      syncs: true,
      help: 'Money received from a customer against one or more invoices (and any TDS they deducted).',
    },
  ],
};

export const SIDE_COPY: Record<Side, { title: string; description: string }> = {
  purchase: {
    title: 'Purchases',
    description:
      'Order, receive, bill and pay your suppliers. Cancel with a reason; submitted bills are corrected with a debit note.',
  },
  sales: {
    title: 'Sales',
    description:
      'Order, deliver, invoice and collect from your customers. Submitted invoices are corrected with a credit note.',
  },
};
