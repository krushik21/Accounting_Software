# GST basics

## What it is
GST (Goods and Services Tax) is the sales tax India charges on almost every sale. The **seller** adds it on the invoice, collects it from the buyer, and pays it to the government. It replaced older taxes (VAT, excise, service tax).

## Three kinds of GST on an invoice
| Tax | When | Who gets the money |
|---|---|---|
| **CGST** (Central) + **SGST** (State) | Seller and buyer are in the **same state** | Half to the Centre, half to that state. Each is half of the rate (18% = 9% + 9%) |
| **IGST** (Integrated) | Different states, SEZ, or import | One tax at the full rate; government splits it between Centre and the destination state |

Only one of the two cases applies to an invoice, never both. The app decides with the [place of supply](06-place-of-supply-and-exports.md).

## Rates
Rates depend on the **item** (its HSN code), and for some goods on the price. Since 22 Sep 2025 ("GST 2.0") the main rates are **0%, 5%, 18% and 40%**; two special rates, **0.25%** (rough diamonds) and **3%** (gold, silver), remain. The old 12% and 28% slabs were removed. **In the app:** all of these can be chosen (12% and 28% only for dates before 22 Sep 2025). ERPNext's India app ships no template for 0.25%, 3% or 40%, so the accounting service creates one from the 18% template when an item first needs it.

For textiles this matters: fabric and yarn are mostly 5%, while garments and made-ups can depend on the **selling price per piece** (a lower rate below a price limit, a higher one above). That is why an HSN code in this app has **rate rows with a net-rate band (min / max) and a start date** instead of one rate.

## HSN and SAC
Goods are classified by an **HSN** code (6 or 8 digits here); services by a **SAC** code. The code decides the rate and is printed on the invoice and reported in GST returns.

## Registration categories of a party (GST category)
| Category | Meaning | Effect on a bill we receive |
|---|---|---|
| Registered (regular) | Has a GSTIN, files returns | Normal GST, we may claim credit |
| Composition | Small business paying a flat low tax | Cannot charge GST on the bill, so **no GST and no credit** |
| Unregistered | Below the registration limit or not registered | No GST on the bill, no credit |
| SEZ | Special Economic Zone unit or developer | Always **IGST** |
| Overseas | Outside India | Import (not supported yet) / export (see place of supply) |

## What the buyer must remember
GST on a purchase is not a cost if the credit can be claimed: see [02-input-tax-credit.md](02-input-tax-credit.md).

## Returns (what the business files monthly)
- **GSTR-1**: sales made (invoice details, place of supply, HSN).
- **GSTR-3B**: summary: tax on sales minus credit on purchases = cash to pay.
- **GSTR-2B**: read-only statement of purchases suppliers reported; credit should be claimed only if the bill appears here.

## Confirm with your CA
- Exact rate for each of your HSN codes and price bands after 22 Sep 2025.
- Whether your annual turnover requires e-invoicing and e-way bills (see [glossary](09-glossary.md)).
