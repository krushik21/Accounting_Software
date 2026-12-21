# MSME payment rule (Income Tax s.43B(h))

## What it is
Micro and Small enterprises (registered on the Udyam portal) must be paid within **45 days** of delivery if there is a written agreement, or **15 days** if there is none. If the buyer is late, the buyer **cannot claim the expense as a tax deduction** in that year; it is deductible only in the year it is **actually paid**. The Medium category is not covered.

Separately, the MSME Development Act requires interest on delayed payments (compound interest at 3 times the RBI bank rate), though few buyers face this in practice.

## Why a developer should care
It affects **when** a bill must be paid, not how the bill is booked. A supplier flag plus the due date lets the system warn before the deadline.

## What the app does
- Suppliers carry an MSME flag and size (Micro / Small / Medium).
- A purchase bill gives a **warning** (never blocks) when credit days exceed 45 for a Micro or Small supplier.
- Still to build: an **MSME ageing report** listing unpaid bills close to or past 45 days.

## Confirm with your CA
- The day count starts from the date of acceptance of goods; which date should the app use?
- Whether you have written agreements with MSME suppliers (45 vs 15 days).

## Ageing report (not the MSME report)
Reports > Ageing groups unpaid invoices by age (0-30, 31-60, 61-90, over 90 days from the invoice date). Use the *over 90* columns to see what is long overdue. It does not yet pick out MSME suppliers or the 45-day legal limit: that report is still to build.
