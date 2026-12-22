#!/usr/bin/env node
/**
 * Adds demo documents in every state, so the screens can be tried properly: partly received and
 * delivered orders, bills and invoices unpaid / partly paid / fully paid, debit and credit notes,
 * returns, cancelled and draft documents, and enough orders to need a second page.
 *
 * It uses the app's own API (so GST, stock and accounting sync behave as in real use) and the
 * parties, items and warehouse you already have. Nothing is deleted or changed.
 *
 *   SEED_EMAIL=you@example.com SEED_PASSWORD='...' node backend/scripts/seed-demo-data.mjs
 *
 * Optional: SEED_API (default http://localhost:3001/api), SEED_COMPANY (name, when you have more
 * than one), SEED_BULK (extra plain orders for paging, default 30), SEED_FORCE=1 (run again).
 * Running it twice doubles the demo data, so it refuses unless SEED_FORCE=1.
 */
/* global console, process, fetch */
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const day = (offset, floor) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  const iso = d.toISOString().slice(0, 10);
  return floor && iso < floor ? floor : iso;
};

/** `api` = { get(path), post(path, body), settle?() }: each returns the response's `data`. */
export async function seedDemo(api, log = console.log, opts = {}) {
  const bulk = opts.bulk ?? 30;
  const made = [];
  const step = async (label, fn) => {
    try {
      const r = await fn();
      made.push(label);
      log(`  ok    ${label}`);
      return r;
    } catch (e) {
      log(`  FAILED ${label}: ${e.message}`);
      return null;
    }
  };
  const settle = async (path, id) => {
    for (let i = 0; i < 40; i++) {
      await api.settle?.();
      const d = await api.get(`${path}/${id}`);
      if (d.syncStatus === 'SUCCESS' || d.syncStatus === 'FAILED') return d;
      await sleep(1500);
    }
    return api.get(`${path}/${id}`);
  };

  const company = await api.get('/companies/current');
  const floor = company.booksStartDate ?? undefined;
  const live = (rows) => rows.filter((r) => r.isActive !== false && (r.syncStatus ?? 'SUCCESS') === 'SUCCESS');
  const suppliers = live((await api.get('/suppliers?pageSize=50')).suppliers);
  const customers = live((await api.get('/customers?pageSize=50')).customers);
  const items = live((await api.get('/items?pageSize=100')).items).filter(
    (i) => i.itemType === 'GOODS' && i.canBuy && i.canSell && (i.stockUom?.id ?? i.stockUomId),
  );
  const warehouses = await api.get('/masters/lists/WAREHOUSE');
  const banks = await api.get('/masters/bank-accounts');
  if (!suppliers[0] || !customers[0] || !items[0] || !warehouses[0] || !banks[0]) {
    throw new Error(
      'Needs at least one synced supplier, customer, goods item (can buy and sell), warehouse and bank account.',
    );
  }
  const supplierId = suppliers[0].id;
  const customerId = customers[0].id;
  const customer2 = customers[1]?.id ?? customerId;
  const itemId = items[0].id;
  const item2 = items[1]?.id ?? itemId;
  const uomOf = (id) => {
    const i = items.find((x) => x.id === id);
    return i.stockUom?.id ?? i.stockUomId;
  };
  const warehouseId = warehouses[0].id;
  const bankAccountId = (banks.find((b) => b.isDefault) ?? banks[0]).id;
  log(`Company ${company.name}; supplier ${suppliers[0].name}; customer ${customers[0].name}; item ${items[0].itemCode}`);

  const known = await api.get('/purchase-invoices/page?search=DEMO%2F&pageSize=1');
  if (known.total > 0 && !opts.force) {
    throw new Error('Demo data is already here (bills "DEMO/..."). Run with SEED_FORCE=1 to add more.');
  }

  const po = (qty, rate, date, it = itemId) =>
    api.post('/purchase-orders', {
      supplierId,
      orderDate: date,
      items: [{ itemId: it, uomId: uomOf(it), qty, rate }],
    });
  const receive = (order, qty, date) =>
    api.post('/purchase-receipts', {
      supplierId,
      warehouseId,
      purchaseOrderId: order.id,
      receiptDate: date,
      items: [
        {
          itemId: order.items[0].item?.id ?? order.items[0].itemId,
          poItemId: order.items[0].id,
          uomId: order.items[0].uom?.id ?? order.items[0].uomId,
          qty,
          rate: Number(order.items[0].rate),
        },
      ],
    });
  const submit = (path, doc) => api.post(`${path}/${doc.id}/submit`);
  const bill = async (n, order, receipt, qty, rate, date) => {
    const d = await api.post('/purchase-invoices', {
      warehouseId,
      supplierId,
      ...(order ? { purchaseOrderId: order.id } : {}),
      ...(receipt ? { purchaseReceiptId: receipt.id } : {}),
      billNo: `DEMO/${String(n).padStart(3, '0')}`,
      billDate: date,
      postingDate: date,
      items: [
        {
          itemId,
          uomId: uomOf(itemId),
          qty,
          rate,
          ...(order ? { poItemId: order.items[0].id } : {}),
          ...(receipt ? { prItemId: receipt.items[0].id } : {}),
        },
      ],
    });
    await submit('/purchase-invoices', d);
    return settle('/purchase-invoices', d.id);
  };
  const payBill = (inv, amount, date, ref) =>
    api.post('/supplier-payments', {
      supplierId,
      postingDate: date,
      modeOfPayment: 'Bank Transfer',
      bankAccountId,
      amount,
      referenceNo: ref,
      referenceDate: date,
      allocations: [{ purchaseInvoiceId: inv.id, allocatedAmount: amount }],
    });

  log('\nPurchases');
  // Stock first, so there is something to deliver later.
  await step('Purchase order, fully received (stock +300)', async () => {
    const o = await po(300, 80, day(70, floor));
    await submit('/purchase-orders', o);
    const r = await receive(o, 300, day(68, floor));
    await submit('/purchase-receipts', r);
  });
  await step('Purchase order, partly received (4 of 10)', async () => {
    const o = await po(10, 90, day(40, floor), item2);
    await submit('/purchase-orders', o);
    await submit('/purchase-receipts', await receive(o, 4, day(38, floor)));
  });
  await step('Purchase order, submitted, nothing received', async () => submit('/purchase-orders', await po(5, 95, day(20, floor))));
  await step('Purchase order, draft', async () => po(3, 100, day(5, floor)));
  await step('Purchase order, cancelled', async () => {
    const o = await po(2, 100, day(30, floor));
    await submit('/purchase-orders', o);
    await api.post(`/purchase-orders/${o.id}/cancel`, { reason: 'Supplier could not deliver' });
  });
  await step('Bill fully paid (order, receipt, bill, payment)', async () => {
    const o = await po(100, 85, day(60, floor));
    await submit('/purchase-orders', o);
    const r = await receive(o, 100, day(58, floor));
    await submit('/purchase-receipts', r);
    const inv = await bill(1, o, r, 100, 85, day(56, floor));
    await submit('/supplier-payments', await payBill(inv, inv.totalAmount, day(50, floor), 'UTR-DEMO-1'));
  });
  await step('Bill partly paid (half)', async () => {
    const inv = await bill(2, null, null, 50, 85, day(45, floor));
    await submit('/supplier-payments', await payBill(inv, Math.round(inv.totalAmount / 2), day(35, floor), 'UTR-DEMO-2'));
  });
  await step('Bill unpaid, with a debit note', async () => {
    const inv = await bill(3, null, null, 40, 88, day(25, floor));
    const dn = await api.post('/debit-notes', {
      purchaseInvoiceId: inv.id,
      postingDate: day(20, floor),
      reason: 'Damaged cloth',
      items: [{ piItemId: inv.items[0].id, qty: 4 }],
    });
    await submit('/debit-notes', dn);
  });
  await step('Purchase return (goods sent back)', async () => {
    const o = await po(20, 80, day(15, floor));
    await submit('/purchase-orders', o);
    const r = await receive(o, 20, day(14, floor));
    await submit('/purchase-receipts', r);
    const ret = await api.post('/purchase-returns', {
      purchaseReceiptId: r.id,
      returnDate: day(12, floor),
      reason: 'Shade variation',
      items: [{ prItemId: r.items[0].id, qty: 3 }],
    });
    await submit('/purchase-returns', ret);
  });

  log('\nSales');
  const so = (qty, rate, date, cust = customerId) =>
    api.post('/sales-orders', { customerId: cust, orderDate: date, items: [{ itemId, uomId: uomOf(itemId), qty, rate }] });
  const deliver = (order, qty, date, cust = customerId) =>
    api.post('/delivery-notes', {
      customerId: cust,
      salesOrderId: order.id,
      warehouseId,
      deliveryDate: date,
      items: [{ itemId, soItemId: order.items[0].id, uomId: uomOf(itemId), qty, rate: Number(order.items[0].rate) }],
    });
  const invoice = async (order, dln, qty, rate, date, cust = customerId) => {
    const d = await api.post('/sales-invoices', {
      warehouseId,
      customerId: cust,
      ...(order ? { salesOrderId: order.id } : {}),
      ...(dln ? { deliveryNoteId: dln.id } : {}),
      postingDate: date,
      items: [
        {
          itemId,
          uomId: uomOf(itemId),
          qty,
          rate,
          ...(order ? { soItemId: order.items[0].id } : {}),
          ...(dln ? { dlnItemId: dln.items[0].id } : {}),
        },
      ],
    });
    await submit('/sales-invoices', d);
    return settle('/sales-invoices', d.id);
  };
  const receipt = (inv, amount, date, ref, cust = customerId) =>
    api.post('/customer-payments', {
      customerId: cust,
      postingDate: date,
      modeOfPayment: 'Bank Transfer',
      bankAccountId,
      amount,
      referenceNo: ref,
      referenceDate: date,
      allocations: [{ salesInvoiceId: inv.id, allocatedAmount: amount }],
    });

  await step('Sales order, partly delivered (12 of 30)', async () => {
    const o = await so(30, 120, day(30, floor));
    await submit('/sales-orders', o);
    await submit('/delivery-notes', await deliver(o, 12, day(28, floor)));
  });
  await step('Sales order, submitted, nothing delivered', async () => submit('/sales-orders', await so(8, 125, day(10, floor), customer2)));
  await step('Sales order, draft', async () => so(4, 130, day(3, floor)));
  await step('Sales order, cancelled', async () => {
    const o = await so(6, 120, day(18, floor));
    await submit('/sales-orders', o);
    await api.post(`/sales-orders/${o.id}/cancel`, { reason: 'Customer changed their mind' });
  });
  await step('Invoice fully paid (order, delivery, invoice, receipt)', async () => {
    const o = await so(40, 118, day(55, floor));
    await submit('/sales-orders', o);
    const d = await deliver(o, 40, day(53, floor));
    await submit('/delivery-notes', d);
    const inv = await invoice(o, d, 40, 118, day(52, floor));
    await submit('/customer-payments', await receipt(inv, inv.totalAmount, day(45, floor), 'UTR-DEMO-S1'));
  });
  await step('Invoice partly paid (60%)', async () => {
    const o = await so(25, 122, day(42, floor), customer2);
    await submit('/sales-orders', o);
    const d = await deliver(o, 25, day(40, floor), customer2);
    await submit('/delivery-notes', d);
    const inv = await invoice(o, d, 25, 122, day(39, floor), customer2);
    await submit('/customer-payments', await receipt(inv, Math.round(inv.totalAmount * 0.6), day(30, floor), 'UTR-DEMO-S2', customer2));
  });
  await step('Invoice unpaid, with a credit note', async () => {
    const inv = await invoice(null, null, 10, 125, day(22, floor));
    const cn = await api.post('/credit-notes', {
      salesInvoiceId: inv.id,
      postingDate: day(18, floor),
      reason: 'Shade issue',
      items: [{ siItemId: inv.items[0].id, qty: 2 }],
    });
    await submit('/credit-notes', cn);
  });
  await step('Sales return (goods came back)', async () => {
    const o = await so(15, 120, day(16, floor));
    await submit('/sales-orders', o);
    const d = await deliver(o, 15, day(15, floor));
    await submit('/delivery-notes', d);
    const ret = await api.post('/sales-returns', {
      deliveryNoteId: d.id,
      returnDate: day(11, floor),
      reason: 'Shade issue',
      items: [{ dlnItemId: d.items[0].id, qty: 3 }],
    });
    await submit('/sales-returns', ret);
  });

  log(`\nPlain orders so the lists need a second page (${bulk} each)`);
  for (let i = 0; i < bulk; i++) {
    await step(`Order set ${i + 1}`, async () => {
      await submit('/purchase-orders', await po(1, 50 + i, day(i % 25, floor)));
      await submit('/sales-orders', await so(1, 60 + i, day(i % 25, floor)));
    }).catch(() => {});
  }
  log(`\nDone: ${made.length} steps worked.`);
  return made;
}

async function main() {
  const base = process.env.SEED_API ?? 'http://localhost:3001/api';
  const { SEED_EMAIL: email, SEED_PASSWORD: password } = process.env;
  if (!email || !password) {
    console.error('Set SEED_EMAIL and SEED_PASSWORD (your own login) first. See the top of this file.');
    process.exit(1);
  }
  const call = async (method, path, body, headers) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message ?? `${method} ${path} -> ${res.status}`);
    return json.data;
  };
  const { accessToken } = await call('POST', '/auth/login', { email, password });
  const auth = { authorization: `Bearer ${accessToken}` };
  const companies = await call('GET', '/companies', undefined, auth);
  const want = process.env.SEED_COMPANY;
  const co = want ? companies.find((c) => c.name === want) : companies.length === 1 ? companies[0] : null;
  if (!co) {
    console.error(`Several companies: set SEED_COMPANY to one of: ${companies.map((c) => c.name).join(', ')}`);
    process.exit(1);
  }
  const headers = { ...auth, 'x-company-id': co.id };
  await seedDemo(
    {
      get: (p) => call('GET', p, undefined, headers),
      post: (p, b) => call('POST', p, b ?? {}, headers),
    },
    console.log,
    { bulk: Number(process.env.SEED_BULK ?? 30), force: process.env.SEED_FORCE === '1' },
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
