# Madhukar Aqua ERP — Business Rules & Open Decisions

This document captures confirmed business rules and explicitly tracks deferred
or unresolved decisions so no unconfirmed behavior is hardcoded.

## Confirmed Rules

### 1. Distributors & Customers (A2)
- Each customer belongs to a **fixed distributor** (no customer transfers between
  distributors).
- Customer `distributor_id` may be assigned at creation; once set on a customer,
  it must not be reassigned via update (prevents historical statement drift).
- Customer account numbers and phone numbers are stored as text to preserve
  leading zeroes; names support Unicode/Devanagari (Marathi).

### 2. Products, Units & Returnable Cans (Milk + Water — Updated)
- Manages **both Water and Milk** products (`products.category`: `'water'`, `'milk'`, or `'other'`).
- Delivery stops track:
  - **Water jars delivered** (`delivery_stops.delivered_quantity`)
  - **Water empty cans returned** (`delivery_stops.empty_cans_returned`)
  - **Milk quantity delivered** (`delivery_stops.milk_quantity`)
- Quantities support up to 3 decimal places (`DECIMAL(12,3)`) for litres/half-litres as well as integer jar counts.
- No separate per-container running empty-can balance ledger is required for v1.
- Empty milk bottle/crate returns and direct bulk distributor billing remain deferred until confirmed.

### 2b. WhatsApp Bill Sharing
- Invoice view provides a zero-credential **Send on WhatsApp** (`wa.me` click-to-chat) action plus Copy Bill Text and A4 Print/PDF.
- Automated WhatsApp Business Cloud API PDF delivery remains deferred until Meta credentials/templates are confirmed.

### 3. Currency, Discounts, Tax, Advances & Reversals (A4)
- **Currency:** INR stored as integer **paise** (`BIGINT UNSIGNED`).
- **Discounts (bill-level):** Optional, either **fixed amount (paise)** or
  **percentage** (`0.00` to `100.00`), applied before tax calculation or as
  explicitly configured per bill.
- **Tax / GST (bill-level):** Optional percentage rate (`0.00` to `100.00`) stored
  with the computed `tax_paise` snapshot on the invoice.
- **Invoice total invariant:** `subtotal_paise + tax_paise = total_paise + discount_paise`
  (computed server-side; client-supplied totals are never trusted).
- **Advance / unallocated payments:** Allowed (`payments.invoice_id` may be `NULL`).
  All posted payments credit `account_ledger` and immediately reduce the
  customer's balance.
- **Void / Reversal:** Posted invoices and payments are never deleted or silently
  edited. Corrections create:
  - Status update (`invoices.status = 'void'` or `payments.status = 'reversed'`)
    with timestamp, actor, and reason metadata.
  - A compensating append-only `reversal` entry in `account_ledger`.
- **Append-only ledger:** `account_ledger` rows cannot be updated or deleted at
  the database level (enforced via `BEFORE UPDATE` / `BEFORE DELETE` triggers).

### 4. Session Revocation Support
- `app_users.token_version` supports server-side invalidation of existing JWT
  sessions on password change or forced logout.

---

## Deferred / Unresolved Decisions (Open Blockers)

Do not hardcode assumptions for these items until confirmed:

| # | Area | Status | What Is Blocked / Current Handling |
|---|---|---|---|
| A1 | **Numbering scheme** (account, order, bill, receipt, run numbers) | Pending | Prefixes, padding, and whether sequences reset per Indian FY (Apr–Mar), per distributor, or never. Generic `document_sequences` table added with no hardcoded format; API will accept manual numbers or plug in a generator once confirmed. |
| A5 | **Tally export format** | Pending | CSV vs Tally Prime XML, voucher types, ledger names, and date/account mapping. Tally export endpoint implementation waits on sample format. |
| A6 | **Historical legacy import** | Pending | Scope (customers/opening balances vs historical bills/payments), file format (CSV/XLSX/SQL), and duplicate handling. `customers.legacy_id` and text `account_number` are preserved. |
| A7 | **Print layout, signatures & deployment target** | Pending | Paper size (A4/A5 vs thermal 58/80mm), blank line vs captured signature, and local-network vs internet-facing deployment (HTTPS/Redis/DB-role hardening). |
