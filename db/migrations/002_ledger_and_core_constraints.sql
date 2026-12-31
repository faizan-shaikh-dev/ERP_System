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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
