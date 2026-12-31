# Madhukar Aqua ERP: first design pass

## What the supplied screens show

- Distributor management: account number, distributor name, delivery area range and van number.
- Billing entry: select distributor, find or create a customer, and use automatic account and bill numbers.
- Orders, paid bills, delivery lists, balance lists, customer statements and Tally statements.
- Delivery printout: date and distributor filters; customer/account identifiers, address/contact, net amount, advance, balance, can/empty-can counts and signature space.
- Profile actions: add distributor, password change, bill/order print and Marathi download. Customer names are often in Devanagari.

The images are examples of workflows, not a complete field specification. The design below leaves tax, bottle sizes, returnable-can rules and Tally export format configurable until confirmed.

## Recommended first stack

- MySQL 8.0.16+ as the source of truth (for enforced `CHECK` constraints and JSON columns). Use SQL migrations checked into the repository and InnoDB tables.
- TypeScript API (Fastify or NestJS) with schema validation at every request boundary. Keep business rules in services and data access in repositories.
- React + TypeScript frontend, responsive for desktop/tablet, with a print-friendly delivery sheet and bill view. Keep forms, list/table views, report filters and print templates as separate components.
- Store money in integer paise (or `numeric(12,2)` if fractional paise is needed); store phone and legacy account numbers as text to preserve leading zeroes. Use `timestamptz` for audit timestamps and a business date for bills/deliveries.
- API modules: auth, distributors, customers, products, orders, invoices, payments, deliveries, reports, settings/audit.

## Data model

```mermaid
erDiagram
  app_users ||--o{ audit_events : performs
  distributors ||--o{ customers : serves
  customers ||--o{ orders : places
  orders ||--|{ order_items : contains
  customers ||--o{ invoices : billed
  invoices ||--|{ invoice_items : contains
  invoices ||--o{ payments : receives
  distributors ||--o{ delivery_runs : assigned
  delivery_runs ||--|{ delivery_stops : includes
  customers ||--o{ delivery_stops : receives
  products ||--o{ order_items : ordered
  products ||--o{ invoice_items : billed
```

### Tables and responsibilities

| Table | Purpose / notable fields |
|---|---|
| `app_users` | One owner/admin login initially; unique username, password hash, active flag, last login. The database supports only the `admin` role for now. Do not store plaintext passwords. |
| `distributors` | Name, legacy account number, from/to area, van number, contact, active. |
| `customers` | Distributor FK, name (Unicode/Marathi), address, area, phone, external/legacy IDs, active. Account number unique; retain old IDs as text. |
| `products` | Water/container SKU, display name, unit, sale price, active. Needed for bill/order lines; exact catalogue must be confirmed. |
| `orders`, `order_items` | Booked demand with business date, customer, status and quantity/price snapshots. |
| `invoices`, `invoice_items` | Issued bill number scoped to customer or globally (choose after matching old numbering); immutable price/quantity snapshots and totals. |
| `payments` | Receipts against invoices with date, amount, method, reference and notes. Partial and advance payments supported. |
| `delivery_runs`, `delivery_stops` | Date/distributor/van and one stop per customer; delivery quantities, empty-can counts, signature/notes and status. Snapshot customer address/name on the stop so old printed records remain accurate after edits. |
| `account_ledger` | Append-only debit/credit entries for invoice, receipt, adjustment and opening balance. Customer balance is calculated from ledger; never maintain a separately editable balance number. |
| `audit_events` | Admin actor, action, record type/id, timestamp and safe before/after JSON for important edits. Do not include secrets. |

Use soft deactivation for customers, distributors and products once referenced by a transaction. Corrections to posted bills/payments should be represented by reversal/adjustment entries and audit events, not silent deletion. Create a transaction when issuing an invoice and its ledger entry, and when recording a payment and its ledger credit, so totals cannot drift.

## Security, reliability and performance

- Single admin account: seed it through a one-time CLI using environment-provided credentials; force a strong password and store Argon2id hash. No public registration endpoint. Add a second admin only when explicitly needed.
- Sessions: secure, HttpOnly, SameSite cookies, short idle and bounded absolute lifetime, CSRF protection for cookie-authenticated writes, session rotation at login/password change, logout revocation. Require HTTPS outside local development.
- Login defense: per-IP and per-username throttling with exponential delay, generic failure message, temporary lockout, and audit logging. Do not permanently lock the only admin account; provide a documented local recovery CLI.
- API defenses: strict allowlist CORS, request body/parameter validation, output encoding, parameterized SQL, security headers, payload size limits, content-type checks, timeouts, and deny-by-default auth on all non-login routes. Never trust a user-supplied role or total.
- Rate limiting: Redis-backed buckets when deployed across multiple API instances; local in-memory limiter only for development. Separate conservative auth limits from normal reads/writes; return `429` with `Retry-After`.
- Caching: begin with short-lived server-side cache for read-only reference data (products/distributors) and report query results keyed by filter/date. Invalidate on writes. Do not cache auth responses, balances, invoice/payment mutations, or customer-specific data in shared/public caches. Add Redis only when measurements or multi-instance deployment require it.
- Database: least-privilege app DB role, TLS for remote DB, encrypted backups with tested restore, migration backups, constraints/FKs, connection pool, and no DB port exposed publicly.
- Observability: structured logs with request ID, latency/error metrics, health/readiness endpoints. Redact passwords, session tokens and full payment references.

## Frontend structure

- App shell: branded header, left/sidebar navigation on wide screens and collapsible menu on smaller screens; visible business date and current admin. Use a blue/white high-contrast theme inspired by the reference, with accessible labels and keyboard navigation.
- Navigation: Dashboard, Billing, Order Booking, Customers, Distributors, Payments, Delivery Lists, Balance/Statements, Tally Export, Settings.
- Work screens: searchable/paginated customer and distributor tables; keyboard-friendly billing form with customer lookup, line items, totals and payment status; order booking; delivery list filter by date/distributor and print view; customer statement and balance reports with CSV/print export.
- Keep Marathi/English names as Unicode. Add language selection and use fonts with Devanagari coverage. Avoid embedding the text in images.
- Printing: dedicated print CSS/templates for invoice and delivery sheet, with repeated table headers, totals and signature area; hide navigation/actions in print. Confirm paper size and exact old bill layout before finalizing.
- Form UX: visible validation, confirmation for irreversible posting, draft/posted states, duplicate-submit prevention, and clear empty/error/loading states.

## Open business questions before final schema/UI lock

1. Is “distributor” a route/reseller, and can one customer move between distributors while preserving past statements?
2. What is an item: bottle size, crate, water jar, or another unit? Which quantities track delivered full cans and returned empties?
3. Are shown net/advance/balance values rupees, and can invoices have partial/advance payments, discounts, or tax?
4. Are account numbers and bill numbers global, per distributor, or per financial year? Do old numbers need importing?
5. What does “Tally Statement” need to export (CSV/XML, field layout, date/account mapping)?
6. Required bill/delivery paper size, Marathi font and whether signatures are printed, captured, or only a blank line?
7. Is the application local-network only or internet-facing? This determines deployment/session/Redis needs.

## Suggested build order

1. Confirm answers above and identify which historical records need import.
2. Implement migrations, admin bootstrap/login, and audit/session controls.
3. Build distributor/customer/product masters and import/validation tooling.
4. Add order, invoice, payment and ledger transactions; reconcile a sample against the old system.
5. Add delivery runs and printable report, then balance/customer/Tally statements.
6. Build the frontend against the stable API and verify workflows using supplied screenshots.
