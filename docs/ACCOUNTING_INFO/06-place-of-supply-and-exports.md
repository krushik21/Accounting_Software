# Place of supply, SEZ and exports

## Place of supply
It decides **CGST + SGST or IGST**. For goods it is, in simple terms, the **state where the goods are delivered**, not where the buyer's office or billing address is.

- Delivered in the company's state: CGST + SGST.
- Delivered to another state: IGST.
- Bill-to and ship-to differ: use **ship-to**.

The app uses the customer's primary **shipping address state**, else billing. For purchases the place of supply is the company's state (goods come to us). It is stored on every invoice because GSTR-1 and e-invoices need it. Special code **96 = Other Countries**.

## SEZ (Special Economic Zone)
Supplies to an SEZ unit or developer are **always IGST** (treated as inter-state, even if the SEZ is in your own state). Usually zero-rated, with a refund route; ask your CA which route you take.

## Exports (customer outside India)
An export of goods is **zero-rated**: no GST is charged, and you can still claim the credit on inputs. You can do this two ways:
1. **Under LUT** (Letter of Undertaking): export **without paying IGST**. The company must hold a valid LUT number (renewed every year).
2. **With payment of IGST** and claim a refund later.

The app supports option 1: an overseas customer invoice has no GST, `isExport = true`, place of supply `96`, and is **blocked** if the company LUT number is empty.

Also needed in practice: shipping bill and bank realisation proof (FIRC / BRC). The app does not handle these.

## Imports (supplier outside India)
Import has IGST at the border plus customs duty and its own accounting. **Not supported yet**; for an overseas supplier the app refuses the purchase order, receipt, bill and advance payment, so goods cannot come in that could never be billed. An unpaid bill brought from old software can still be paid.

## Confirm with your CA
- Whether you export, and whether you use LUT.
- SEZ treatment you want (with or without payment of tax).
- Overseas customers still need an Indian state and pincode in the form today (known gap).
