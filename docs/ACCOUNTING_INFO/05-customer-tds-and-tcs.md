# TDS deducted by customers, and TCS

## TDS deducted from us (customer TDS)
Large customers (companies, firms) may deduct TDS when they **pay your invoice** (for example on job work, commission or if they are bound by 194Q on goods). Then you receive **less cash than the invoice**:

Invoice ₹1,00,000, customer deducts ₹1,000 TDS, pays ₹99,000. The ₹1,000 is not lost: it is **tax you have already paid**, shown as an asset **"TDS Receivable"** and later set off against your income tax when you file your return. The customer gives you Form 16A; you must match it with your Form 26AS / AIS.

## What the app does
- On a customer receipt, each invoice allocation can carry `tdsAmount`. Cash received plus TDS together settle the invoice; the TDS goes to **TDS Receivable** in ERPNext. ERPNext's standard chart of accounts does not have that ledger, so the app now creates it (under Tax Assets) when a company is set up and again, if missing, just before the first receipt that carries TDS. Before 2026-12-22 it was missing and such a receipt would have failed to send.
- A guard rejects TDS above 20% of the invoice taxable value (the highest normal rate), to catch typing errors.

## TCS (Tax Collected at Source)
The reverse: the **seller collects** extra tax from the buyer and deposits it. The old rule for sale of goods above ₹50 lakh (s.206C(1H)) was **removed from 1 April 2025**, so the app does not collect TCS on ordinary sales. TCS still exists for a few items (scrap, minerals, some vehicles); add a customer flag only if you sell those. GST also has an unrelated TCS that **e-commerce platforms** collect; that is the platform's duty.

## Confirm with your CA
- Whether any of your customers deduct TDS and under which section.
- Whether you sell any TCS-notified goods.
