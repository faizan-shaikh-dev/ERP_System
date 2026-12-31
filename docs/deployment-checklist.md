# Deployment & Security Readiness Checklist

## 1. Environment Variables (`backend/.env`)
When `NODE_ENV=production`, [config.js](../backend/src/config.js) refuses to start unless:
- `DB_USER` is **not** `root` (use `erp_app` from [create-app-db-user.sql](../db/scripts/create-app-db-user.sql))
- `WEB_ORIGIN` starts with `https://`
- `AUTH_SECRET` is at least 32 random characters and not a placeholder

Recommended production values:
```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=5000
WEB_ORIGIN=https://erp.yourdomain.com
TRUST_PROXY=true
REQUEST_TIMEOUT_MS=30000
KEEP_ALIVE_TIMEOUT_MS=65000

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=erp_system
DB_USER=erp_app
DB_PASSWORD=<unique-strong-password>
DB_POOL_SIZE=10
DB_CONNECT_TIMEOUT_MS=10000
DB_SSL=true
# DB_SSL_CA=/path/to/mysql-ca.pem

AUTH_SECRET=<64-hex-or-random-chars>
```

## 2. MySQL Hardening
1. Create the least-privilege runtime account using [create-app-db-user.sql](../db/scripts/create-app-db-user.sql) — grants `SELECT, INSERT` only on `account_ledger` and `audit_events`, and no `DROP`/`ALTER`/`DELETE`/`FILE`/`GRANT`.
2. In your `my.ini` / `my.cnf`, set `bind-address = 127.0.0.1` (current local MySQL reports `bind_address = *`). Block port `3306` on the firewall so it is never exposed publicly.
3. Run migrations with a separate migration/DBA account (not `erp_app`).
4. Enable TLS (`DB_SSL=true`) whenever MySQL is on a different host.

## 3. Reverse Proxy, HTTPS & Cookies
- Terminate HTTPS in Nginx/Caddy/IIS and proxy `/api` to `http://127.0.0.1:5000`.
- Serve the built `frontend/dist/` from the same origin (or exact `WEB_ORIGIN`).
- Set `TRUST_PROXY=true` only when strictly behind your trusted reverse proxy so per-IP rate limiting reads the real client IP.
- Production automatically enables `Secure` cookies and `HSTS` headers.

## 4. Rate Limiting & Multi-Instance Scaling
- Current rate limiter (`@fastify/rate-limit`) and `LoginThrottle` are in-memory, which is safe for a **single** API process.
- Before running 2+ API processes/containers, attach a shared Redis store to `@fastify/rate-limit` and `LoginThrottle`.

## 5. Backups & Restore Verification
```powershell
# Daily backup (use a backup account, store encrypted off-machine)
mysqldump --single-transaction --routines --triggers -u root -p erp_system > erp_backup_YYYY-MM-DD.sql

# Test restore regularly into a separate verification database
mysql -u root -p -e "CREATE DATABASE erp_restore_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
mysql -u root -p erp_restore_test < erp_backup_YYYY-MM-DD.sql
```

## 6. Deferred Business Rules (Confirm Before Final Launch)
- **A1:** Auto-numbering prefixes/padding/FY reset
- **A5:** Tally export format (CSV vs Tally XML)
- **A6:** Historical legacy data import
- **A7:** Print paper size (A4/thermal) and hosting target
