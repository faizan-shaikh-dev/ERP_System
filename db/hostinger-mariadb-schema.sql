-- Madhukar Aqua Pure Water ERP — Complete Schema for Hostinger MariaDB & MySQL 8
-- Generated from db/migrations/001..004 using utf8mb4_unicode_ci for MariaDB compatibility.
-- Import this file ONCE into a fresh, empty Hostinger database via phpMyAdmin or mysql CLI.
-- Do NOT edit db/migrations/001..004 (checksum-tracked).

CREATE TABLE IF NOT EXISTS schema_migrations (
    version      VARCHAR(128) NOT NULL PRIMARY KEY,
    checksum     CHAR(64) NOT NULL,
    applied_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    applied_mode VARCHAR(16) NOT NULL DEFAULT 'applied',
    CONSTRAINT ck_schema_migrations_mode CHECK (applied_mode IN ('applied', 'baseline'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ====================================================================
-- Migration: 001_initial_schema.sql
-- ====================================================================
-- Madhukar Aqua ERP baseline schema for MySQL 8.0.16+ (InnoDB).
-- Apply with the project's migration runner; do not edit an applied migration.

CREATE TABLE app_users (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    username        VARCHAR(100) NOT NULL UNIQUE,
    display_name    VARCHAR(200) NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(20) NOT NULL DEFAULT 'admin',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at   DATETIME(6) NULL,
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT ck_app_users_admin_role CHECK (role = 'admin')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE distributors (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    account_number  VARCHAR(64) NULL UNIQUE,
    name            VARCHAR(200) NOT NULL,
    from_area       VARCHAR(200) NULL,
    to_area         VARCHAR(200) NULL,
    van_number      VARCHAR(64) NULL,
    contact_phone   VARCHAR(32) NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customers (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    distributor_id  BIGINT UNSIGNED NULL,
    account_number  VARCHAR(64) NOT NULL UNIQUE,
    legacy_id       VARCHAR(64) NULL,
    name            VARCHAR(200) NOT NULL,
    address         VARCHAR(500) NULL,
    area            VARCHAR(200) NULL,
    contact_phone   VARCHAR(32) NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_customers_distributor FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE RESTRICT,
    CONSTRAINT ck_customer_account_number CHECK (CHAR_LENGTH(TRIM(account_number)) > 0),
    INDEX ix_customers_distributor_active_name (distributor_id, is_active, name),
    INDEX ix_customers_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE products (
    id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    sku                 VARCHAR(64) NULL UNIQUE,
    name                VARCHAR(200) NOT NULL,
    unit_name           VARCHAR(64) NOT NULL,
    default_price_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at          DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT ck_products_price CHECK (default_price_paise >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE orders (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_number    VARCHAR(64) NOT NULL UNIQUE,
    customer_id     BIGINT UNSIGNED NOT NULL,
    order_date      DATE NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'booked',
    notes           TEXT NULL,
    created_by      BIGINT UNSIGNED NULL,
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
    CONSTRAINT fk_orders_user FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL,
    CONSTRAINT ck_orders_status CHECK (status IN ('booked','confirmed','dispatched','fulfilled','cancelled')),
    INDEX ix_orders_customer_date (customer_id, order_date),
    INDEX ix_orders_date_status (order_date, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE order_items (
    id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id            BIGINT UNSIGNED NOT NULL,
    product_id          BIGINT UNSIGNED NOT NULL,
    quantity            DECIMAL(12,3) NOT NULL,
    unit_price_paise    BIGINT UNSIGNED NOT NULL,
    line_total_paise    BIGINT UNSIGNED GENERATED ALWAYS AS (ROUND(quantity * unit_price_paise)) STORED,
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT ck_order_items_values CHECK (quantity > 0 AND unit_price_paise >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invoices (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    bill_number     VARCHAR(64) NOT NULL UNIQUE,
    customer_id     BIGINT UNSIGNED NOT NULL,
    order_id        BIGINT UNSIGNED NULL,
    invoice_date    DATE NOT NULL,
    status          VARCHAR(16) NOT NULL DEFAULT 'posted',
    subtotal_paise  BIGINT UNSIGNED NOT NULL DEFAULT 0,
    discount_paise  BIGINT UNSIGNED NOT NULL DEFAULT 0,
    tax_paise       BIGINT UNSIGNED NOT NULL DEFAULT 0,
    total_paise     BIGINT UNSIGNED NOT NULL DEFAULT 0,
    notes           TEXT NULL,
    created_by      BIGINT UNSIGNED NULL,
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_invoices_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
    CONSTRAINT fk_invoices_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT,
    CONSTRAINT fk_invoices_user FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL,
    CONSTRAINT ck_invoices_status CHECK (status IN ('draft','posted','void')),
    CONSTRAINT ck_invoices_totals CHECK (discount_paise <= subtotal_paise + tax_paise),
    INDEX ix_invoices_customer_date (customer_id, invoice_date),
    INDEX ix_invoices_date_status (invoice_date, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE invoice_items (
    id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    invoice_id          BIGINT UNSIGNED NOT NULL,
    product_id          BIGINT UNSIGNED NOT NULL,
    product_name        VARCHAR(200) NOT NULL,
    unit_name           VARCHAR(64) NOT NULL,
    quantity            DECIMAL(12,3) NOT NULL,
    unit_price_paise    BIGINT UNSIGNED NOT NULL,
    line_total_paise    BIGINT UNSIGNED GENERATED ALWAYS AS (ROUND(quantity * unit_price_paise)) STORED,
    CONSTRAINT fk_invoice_items_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    CONSTRAINT fk_invoice_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT ck_invoice_items_values CHECK (quantity > 0 AND unit_price_paise >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    receipt_number  VARCHAR(64) NOT NULL UNIQUE,
    customer_id     BIGINT UNSIGNED NOT NULL,
    invoice_id      BIGINT UNSIGNED NULL,
    payment_date    DATE NOT NULL,
    amount_paise    BIGINT UNSIGNED NOT NULL,
    method          VARCHAR(24) NOT NULL DEFAULT 'cash',
    reference       VARCHAR(200) NULL,
    notes           TEXT NULL,
    status          VARCHAR(16) NOT NULL DEFAULT 'posted',
    created_by      BIGINT UNSIGNED NULL,
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_payments_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
    CONSTRAINT fk_payments_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE RESTRICT,
    CONSTRAINT fk_payments_user FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL,
    CONSTRAINT ck_payments_amount CHECK (amount_paise > 0),
    CONSTRAINT ck_payments_method CHECK (method IN ('cash','upi','bank_transfer','cheque','other')),
    CONSTRAINT ck_payments_status CHECK (status IN ('posted','reversed')),
    INDEX ix_payments_customer_date (customer_id, payment_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE delivery_runs (
    id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    run_number          VARCHAR(64) NOT NULL UNIQUE,
    distributor_id      BIGINT UNSIGNED NOT NULL,
    delivery_date       DATE NOT NULL,
    van_number_snapshot VARCHAR(64) NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'planned',
    notes               TEXT NULL,
    created_by          BIGINT UNSIGNED NULL,
    created_at          DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at          DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_delivery_runs_distributor FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE RESTRICT,
    CONSTRAINT fk_delivery_runs_user FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL,
    CONSTRAINT ck_delivery_runs_status CHECK (status IN ('planned','in_progress','completed','cancelled')),
    INDEX ix_delivery_runs_date_distributor (delivery_date, distributor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE delivery_stops (
    id                      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    delivery_run_id         BIGINT UNSIGNED NOT NULL,
    customer_id             BIGINT UNSIGNED NOT NULL,
    invoice_id              BIGINT UNSIGNED NULL,
    stop_number             INT UNSIGNED NOT NULL,
    customer_name_snapshot  VARCHAR(200) NOT NULL,
    address_snapshot        VARCHAR(500) NULL,
    contact_snapshot        VARCHAR(32) NULL,
    delivered_quantity      DECIMAL(12,3) NOT NULL DEFAULT 0,
    empty_cans_returned     DECIMAL(12,3) NOT NULL DEFAULT 0,
    cash_collected_paise    BIGINT UNSIGNED NOT NULL DEFAULT 0,
    status                  VARCHAR(16) NOT NULL DEFAULT 'pending',
    signature_object_key    VARCHAR(500) NULL,
    notes                   TEXT NULL,
    CONSTRAINT fk_delivery_stops_run FOREIGN KEY (delivery_run_id) REFERENCES delivery_runs(id) ON DELETE CASCADE,
    CONSTRAINT fk_delivery_stops_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
    CONSTRAINT fk_delivery_stops_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE RESTRICT,
    CONSTRAINT ck_delivery_stops_values CHECK (delivered_quantity >= 0 AND empty_cans_returned >= 0),
    CONSTRAINT ck_delivery_stops_cash CHECK (cash_collected_paise >= 0),
    CONSTRAINT ck_delivery_stops_status CHECK (status IN ('pending','delivered','partial','skipped')),
    UNIQUE KEY uq_delivery_run_stop (delivery_run_id, stop_number),
    INDEX ix_delivery_stops_customer (customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Posted ledger records are the source for statements and customer balances.
-- Debit increases receivable; credit decreases it. Keep entries append-only.
CREATE TABLE account_ledger (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    customer_id     BIGINT UNSIGNED NOT NULL,
    entry_date      DATE NOT NULL,
    entry_type      VARCHAR(24) NOT NULL,
    debit_paise     BIGINT UNSIGNED NOT NULL DEFAULT 0,
    credit_paise    BIGINT UNSIGNED NOT NULL DEFAULT 0,
    source_type     VARCHAR(32) NOT NULL,
    source_id       BIGINT UNSIGNED NOT NULL,
    memo            VARCHAR(500) NULL,
    created_by      BIGINT UNSIGNED NULL,
    created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_account_ledger_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
    CONSTRAINT fk_account_ledger_user FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL,
    CONSTRAINT ck_account_ledger_type CHECK (entry_type IN ('opening_balance','invoice','payment','adjustment','reversal')),
    CONSTRAINT ck_account_ledger_one_side CHECK ((debit_paise > 0 AND credit_paise = 0) OR (credit_paise > 0 AND debit_paise = 0)),
    UNIQUE KEY uq_ledger_source_entry (source_type, source_id, entry_type),
    INDEX ix_account_ledger_customer_date (customer_id, entry_date, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_events (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    actor_user_id   BIGINT UNSIGNED NULL,
    action          VARCHAR(64) NOT NULL,
    entity_type     VARCHAR(64) NOT NULL,
    entity_id       VARCHAR(64) NULL,
    request_id      VARCHAR(100) NULL,
    before_data     JSON NULL,
    after_data      JSON NULL,
    occurred_at     DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_audit_events_user FOREIGN KEY (actor_user_id) REFERENCES app_users(id) ON DELETE SET NULL,
    INDEX ix_audit_events_entity (entity_type, entity_id, occurred_at),
    INDEX ix_audit_events_occurred_at (occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ====================================================================
-- Migration: 002_ledger_and_core_constraints.sql
-- ====================================================================
-- Madhukar Aqua ERP migration 002:
-- - Append-only DB triggers on account_ledger
-- - Confirmed bill-level discount/tax metadata and total invariant on invoices
-- - Void/reversal metadata on invoices and payments
-- - Generic atomic document_sequences table (format/reset deferred)
-- - Session revocation counter (token_version) on app_users

-- 1. Generic sequence counter table (no hardcoded prefix or FY reset rule).
CREATE TABLE document_sequences (
    sequence_key    VARCHAR(100) NOT NULL PRIMARY KEY,
    next_value      BIGINT UNSIGNED NOT NULL DEFAULT 1,
    updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT ck_document_sequences_next CHECK (next_value >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Server-side session revocation counter for password changes and forced logout.
ALTER TABLE app_users
    ADD COLUMN token_version INT UNSIGNED NOT NULL DEFAULT 1 AFTER is_active;

-- 3. Optional bill-level discount/tax metadata, total invariant, and void metadata on invoices.
ALTER TABLE invoices
    ADD COLUMN discount_type VARCHAR(16) NOT NULL DEFAULT 'none' AFTER subtotal_paise,
    ADD COLUMN discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER discount_type,
    ADD COLUMN tax_rate_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER discount_paise,
    ADD COLUMN voided_at DATETIME(6) NULL AFTER created_by,
    ADD COLUMN voided_by BIGINT UNSIGNED NULL AFTER voided_at,
    ADD COLUMN void_reason VARCHAR(500) NULL AFTER voided_by,
    ADD CONSTRAINT fk_invoices_voided_by FOREIGN KEY (voided_by) REFERENCES app_users(id) ON DELETE SET NULL,
    ADD CONSTRAINT ck_invoices_discount_type CHECK (discount_type IN ('none', 'fixed', 'percent')),
    ADD CONSTRAINT ck_invoices_discount_percent CHECK (discount_percent >= 0 AND discount_percent <= 100),
    ADD CONSTRAINT ck_invoices_discount_percent_match CHECK (
        (discount_type = 'percent' AND discount_percent >= 0) OR
        (discount_type <> 'percent' AND discount_percent = 0)
    ),
    ADD CONSTRAINT ck_invoices_discount_none CHECK (discount_type <> 'none' OR discount_paise = 0),
    ADD CONSTRAINT ck_invoices_tax_rate_percent CHECK (tax_rate_percent >= 0 AND tax_rate_percent <= 100),
    ADD CONSTRAINT ck_invoices_total_balance CHECK (subtotal_paise + tax_paise = total_paise + discount_paise),
    ADD CONSTRAINT ck_invoices_void_state CHECK (
        (status = 'void' AND voided_at IS NOT NULL) OR
        (status <> 'void' AND voided_at IS NULL)
    );

-- 4. Reversal metadata on payments (invoice_id already allows NULL for advance/unallocated payments).
ALTER TABLE payments
    ADD COLUMN reversed_at DATETIME(6) NULL AFTER created_by,
    ADD COLUMN reversed_by BIGINT UNSIGNED NULL AFTER reversed_at,
    ADD COLUMN reversal_reason VARCHAR(500) NULL AFTER reversed_by,
    ADD CONSTRAINT fk_payments_reversed_by FOREIGN KEY (reversed_by) REFERENCES app_users(id) ON DELETE SET NULL,
    ADD CONSTRAINT ck_payments_reversal_state CHECK (
        (status = 'posted' AND reversed_at IS NULL) OR
        (status = 'reversed' AND reversed_at IS NOT NULL)
    );

-- 5. Enforce append-only semantics on account_ledger at the database layer.
DELIMITER //

CREATE TRIGGER trg_account_ledger_no_update
BEFORE UPDATE ON account_ledger
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'account_ledger is append-only; updates are not allowed';
END //

CREATE TRIGGER trg_account_ledger_no_delete
BEFORE DELETE ON account_ledger
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'account_ledger is append-only; deletes are not allowed';
END //

DELIMITER ;

-- ====================================================================
-- Migration: 003_milk_water_support.sql
-- ====================================================================
-- Madhukar Aqua ERP migration 003:
-- Add confirmed Milk + Water tracking support.
-- - products.category ('water' | 'milk' | 'other')
-- - delivery_stops.milk_quantity for milk deliveries alongside water jar counts

ALTER TABLE products
    ADD COLUMN category VARCHAR(16) NOT NULL DEFAULT 'water' AFTER unit_name,
    ADD CONSTRAINT ck_products_category CHECK (category IN ('water', 'milk', 'other')),
    ADD INDEX ix_products_category_active (category, is_active);

ALTER TABLE delivery_stops
    ADD COLUMN milk_quantity DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER delivered_quantity,
    ADD CONSTRAINT ck_delivery_stops_milk_qty CHECK (milk_quantity >= 0);

-- ====================================================================
-- Migration: 004_admin_account_and_recovery.sql
-- ====================================================================
-- Madhukar Aqua ERP migration 004:
-- - Admin account contact details (email, phone)
-- - Free password recovery via one-time Recovery Codes (offline/online)
-- - Free Email OTP password reset tracking (requires optional SMTP env vars)

ALTER TABLE app_users
    ADD COLUMN email VARCHAR(254) NULL UNIQUE AFTER display_name,
    ADD COLUMN phone VARCHAR(32) NULL AFTER email;

CREATE TABLE account_recovery_codes (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id     BIGINT UNSIGNED NOT NULL,
    code_hash   CHAR(64) NOT NULL,
    used_at     DATETIME(6) NULL,
    created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_recovery_codes_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_recovery_user_hash (user_id, code_hash),
    INDEX ix_recovery_user_used (user_id, used_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE password_reset_otps (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id     BIGINT UNSIGNED NOT NULL,
    otp_hash    CHAR(64) NOT NULL,
    attempts    INT UNSIGNED NOT NULL DEFAULT 0,
    expires_at  DATETIME(6) NOT NULL,
    used_at     DATETIME(6) NULL,
    created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_reset_otps_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE,
    INDEX ix_reset_otps_user_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Record migrations as baselined
INSERT INTO schema_migrations (version, checksum, applied_mode) VALUES ('001_initial_schema.sql', 'bc3aecd2811401012fdf9e7ff3602553beb6f74d81f3fbf539815a5e2f97b38d', 'baseline');
INSERT INTO schema_migrations (version, checksum, applied_mode) VALUES ('002_ledger_and_core_constraints.sql', 'e7e39f792de1d5469a2aed69acfd5f6ec9e3ee407648eaeac97a7703cc959152', 'baseline');
INSERT INTO schema_migrations (version, checksum, applied_mode) VALUES ('003_milk_water_support.sql', '04fbb923da2330f2fe4e634a147204de10079b9e794e1bcd0fa56a8470bd5aa6', 'baseline');
INSERT INTO schema_migrations (version, checksum, applied_mode) VALUES ('004_admin_account_and_recovery.sql', '519c1203ecf8a063e0ccba6191f09da5cb5c642437cd62b39804dfb1b0524d7e', 'baseline');
