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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
