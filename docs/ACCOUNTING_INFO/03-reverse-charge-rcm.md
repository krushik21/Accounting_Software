# Reverse Charge Mechanism (RCM)

## What it is
Normally the **seller** charges GST and pays it to the government. Under RCM the law flips it: the **buyer** pays the GST directly to the government and the seller charges none on the bill (or charges it, but it is not payable to the seller).

## When it applies
- **Notified services** (Section 9(3)): the common one in trading and textile businesses is **freight by a Goods Transport Agency (GTA)**; others include legal services by an advocate, sponsorship, some security and rent-a-cab services.
- **Notified goods** (rare).
- **Unregistered suppliers** (Section 9(4)): now limited to a few notified cases (for example real-estate promoters). It is **not** applied to every purchase from an unregistered supplier; that was relaxed.

## What the buyer does
1. Records the bill with GST computed on it.
2. **Does not pay that GST to the supplier.** It is paid to the government in cash through the GSTR-3B.
3. Then claims the same amount as credit (see [ITC](02-input-tax-credit.md)), if the purchase is eligible. So the net effect is nil, but the cash must go out first and it must be reported.

## What the app does
- A supplier has an **RCM** switch (default for its bills).
- The purchase invoice has `isReverseCharge`, defaulting to the supplier's switch; changeable per bill.
- With RCM on: GST is computed and shown, but the amount payable to the supplier **excludes** GST. Debit notes copy the setting. ERPNext receives `is_reverse_charge`, the input tax lines, and the same amounts taken off again on the `Input Tax ... RCM` accounts (the liability to the government). Without the second set ERPNext refuses the bill; fixed 2026-12-25.

## Common mistake
Treating RCM like a normal bill: the supplier is overpaid by the GST amount and the liability is never paid to the government.

## Confirm with your CA
- Which of your suppliers or services fall under RCM (freight? rent? professional fees?).
- The exact rate for GTA freight you use (5% without credit or 18% with credit are the usual options).
