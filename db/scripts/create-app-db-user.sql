-- Madhukar Aqua ERP — Least-privilege MySQL 8 runtime account.
-- Run this as MySQL root/DBA AFTER applying migrations.
-- Replace CHANGE_ME_STRONG_PASSWORD with a unique random password before running.
-- Keep migrations on a separate DBA/migration account; do NOT use root in backend/.env for production.

CREATE USER IF NOT EXISTS 'erp_app'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_STRONG_PASSWORD';

-- Revoke any broad grants first if re-running.
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'erp_app'@'127.0.0.1';

-- Standard operational tables (no DROP, ALTER, CREATE, DELETE, FILE, or GRANT).
GRANT SELECT, INSERT, UPDATE ON erp_system.app_users              TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON erp_system.account_recovery_codes TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.password_reset_otps    TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.distributors       TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.customers          TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.products           TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.orders             TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.order_items        TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.invoices           TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.invoice_items      TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.payments           TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.delivery_runs      TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.delivery_stops     TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON erp_system.document_sequences TO 'erp_app'@'127.0.0.1';

-- Append-only ledger and audit tables: SELECT + INSERT only (defense-in-depth alongside triggers).
GRANT SELECT, INSERT ON erp_system.account_ledger TO 'erp_app'@'127.0.0.1';
GRANT SELECT, INSERT ON erp_system.audit_events   TO 'erp_app'@'127.0.0.1';

-- Migration tracking is read-only for the runtime user.
GRANT SELECT ON erp_system.schema_migrations TO 'erp_app'@'127.0.0.1';

FLUSH PRIVILEGES;

-- Verify grants:
SHOW GRANTS FOR 'erp_app'@'127.0.0.1';
