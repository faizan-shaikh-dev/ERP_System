# Hostinger Node.js Shared / Business / Cloud Deployment Guide

Ye guide **Madhukar Aqua Pure Water ERP** ko Hostinger ke **Node.js Web App** feature par **ek hi single app** (Backend API + React frontend same domain par) ke roop mein deploy karne ke liye hai.

> **Important:** Ye sirf us Hostinger plan par chalega jisme **Node.js Web Apps** supported hain (e.g., Business / Cloud Hosting ya VPS). PHP-only Single/Premium Shared Hosting par Node.js backend nahi chalta.

---

## Step 1: Hostinger Database Banana & Schema Import
1. Hostinger **hPanel → Databases → Management** mein jayein.
2. Naya MySQL/MariaDB database banayein (e.g. `u123456789_erp`), user (`u123456789_erp`) aur strong password note kar lein.
3. Us database ka **phpMyAdmin** open karein.
4. **Import** tab mein project ki file upload karein:
   - **`db/hostinger-mariadb-schema.sql`** *(MariaDB aur MySQL 8 dono ke liye compatible — `utf8mb4_unicode_ci`)*
5. Import successful hone ke baad verify karein ki **17 tables** (`schema_migrations`, `app_users`, `distributors`, `customers`, `products`, `orders`, `order_items`, `invoices`, `invoice_items`, `payments`, `delivery_runs`, `delivery_stops`, `account_ledger`, `audit_events`, `document_sequences`, `account_recovery_codes`, `password_reset_otps`) aur `account_ledger` par **2 triggers** (`trg_account_ledger_no_update`, `trg_account_ledger_no_delete`) ban gaye hain.
   - *Note:* Agar Hostinger phpMyAdmin `DELIMITER //` trigger error de, to `CREATE TRIGGER` wala block alag se **SQL tab** mein Delimiter box ko `//` set karke run karein.

---

## Step 2: Build & Start Settings (Hostinger Node.js App)
1. **hPanel → Websites → Add Website → Node.js Web App** (ya GitHub repo connect karein).
2. Settings rakhein:
   - **Node.js Version:** `20.x` ya `22.x`
   - **Root Directory:** `/` (repo root)
   - **Build Command:** `npm run build`
     *(Ye automatically `backend` prod dependencies install karega aur `frontend/dist/` build karega.)*
   - **Start Command:** `npm start`
     *(Ye `node backend/src/server.js` run karega.)*
   - **Entry File (agar maange):** `backend/src/server.js`

*(Tip: Agar shared hosting build ke waqt RAM limit hit kare, to apne PC par `Set-Location frontend; npm run build` chalao aur `frontend/dist/` build folder ko upload kar do, phir server par sirf `npm --prefix backend install --omit=dev` chalana.)*

---

## Step 3: Environment Variables Set Karein
**hPanel → Node.js App → Environment Variables** mein [backend/.env.hostinger.example](../backend/.env.hostinger.example) ke values daalein:
- `NODE_ENV=production`
- `HOST=0.0.0.0`
- `PORT=3000` *(agar Hostinger apna PORT inject kare to default wahi use hota hai)*
- `WEB_ORIGIN=https://erp.yourdomain.com` *(exact HTTPS domain, bina trailing slash ke!)*
- `SERVE_STATIC=true` *(taaki backend `frontend/dist/` bhi same domain par serve kare)*
- `TRUST_PROXY=true`
- `DB_HOST=127.0.0.1` *(ya hPanel mein diya hua hostname)*
- `DB_NAME`, `DB_USER`, `DB_PASSWORD` *(root NAHI — Hostinger ka user)*
- `DB_SSL=false` *(localhost MySQL ke liye)*
- `AUTH_SECRET` — strong random 64-hex secret generate karein:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- Optional (Free Email OTP): `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`

---

## Step 4: Admin User Banayein
Hostinger SSH / Terminal open karke repo root se run karein:
```bash
npm run admin:create
```
*(Ye username, display name aur kam se kam 8-character ka password poochega.)*

---

## Step 5: Deploy Ke Baad Quick Verification
1. **`https://erp.yourdomain.com/api/health/live`** → `{"status":"ok"}`
2. **`https://erp.yourdomain.com/api/health/ready`** → `{"status":"ready","database":"connected"}`
3. **`https://erp.yourdomain.com/`** → Login page load hona chahiye (blue Madhukar Aqua theme + `English / हिन्दी / मराठी` switcher).
4. Login karke **`/dashboard`** par page **refresh (`F5`)** karein — bina 404 ke dubara load hona chahiye (SPA fallback verify).
5. **Settings → Edit Account Details** mein apna real **Mobile Number & Email ID** save karein.
6. **Settings → Generate 8 Recovery Codes** dabakar saare 8 backup codes `.txt` download / safe jagah save kar lein.
7. **WhatsApp Bill** test karein: 1 dummy customer + product + bill banakar `wa.me` share text EN/HI/MR mein check karein.

---

## Troubleshooting (Common Shared Hosting Errors)
- **`argon2` native module install/load error:** Node version `20` / `22` Linux x64 select karein aur `npm --prefix backend rebuild argon2` run karein.
- **`Refusing to start in production...`:** `config.js` ke security guards trigger hue hain — check karein `DB_USER` `root` nahi hai, `WEB_ORIGIN` `https://` se start hota hai, aur `AUTH_SECRET` >= 32 random chars hai.
- **Login successful but immediately logged out / 403 CSRF:** `WEB_ORIGIN` aur browser URL **exactly match** hone chahiye (including `https://` and `www.` vs non-`www`).
- **404 on `/api/...`:** Check karein `SERVE_STATIC=true` aur build mein `frontend/dist/index.html` maujood hai.
