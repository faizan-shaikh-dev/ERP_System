# Madhukar Aqua ERP API

This backend uses plain JavaScript (Node.js ES modules), Fastify and MySQL 8.

## Local setup on Windows

1. Open a terminal in this `backend` folder.
2. Install the Node packages (Nodemon is included for auto-restart during development):

   ```powershell
   npm install
   ```

3. Make the private environment file in this `backend` folder and open it:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

4. In `.env`, set `DB_PASSWORD` to the password you chose for your local MySQL
   `root` account. Keep the password on your computer; do not commit `.env` or
   send the password in chat. The schema name must be `erp_system`.
   Keep `AUTH_SECRET` as a private random value with at least 32 characters.
   The project creates one automatically when it sets up your local `.env`.
5. Start the development API (Nodemon restarts it when you edit backend source files):

   ```powershell
   npm run dev
   ```

6. Open these URLs in a browser:

   - `http://127.0.0.1:5000/api/health/live` — API process check
   - `http://127.0.0.1:5000/api/health/ready` — API and MySQL connection check

Stop the server with **Ctrl+C** in the terminal.

The starter includes security headers, an origin allowlist for the local web
app, a 1 MB request body limit, and a per-IP request limit. Authentication and
its login routes are now enabled. Username failures are temporarily throttled
in the running API process; use Redis or a shared store before running multiple
API instances. Shared Redis rate limiting and carefully scoped read caching
belong in the deployment/reporting stage.

## Database migrations

Migrations live in `../db/migrations/` and are tracked in `schema_migrations`
with normalized SHA-256 checksums. Never edit an already-applied migration.

From the `backend` folder:

```powershell
npm run migrate:status
npm run migrate
```

If a baseline schema was already created manually before the runner existed
(such as `001_initial_schema.sql`), record it without re-running its SQL:

```powershell
npm run migrate:baseline -- 001_initial_schema.sql
```

## Create the first admin

From the `backend` folder, stop the dev server with **Ctrl+C**, then run:

```powershell
npm run admin:create
```

Enter a username, display name and a password of at least 8 characters. The
password prompts are hidden. This command refuses to create an account if an
admin already exists. Restart the API with `npm run dev` after the account is
created.

Login is `POST /api/auth/login` with JSON `{ "username": "...", "password": "..." }`.
The API returns the admin profile and `csrfToken`, and sets a short-lived,
HttpOnly `erp_session` cookie plus a readable `erp_csrf` cookie.
`GET /api/auth/me` returns the current profile. State-changing requests
(`POST /api/auth/change-password`, `POST /api/auth/logout`, and protected write
routes) require the `X-CSRF-Token` header matching the `erp_csrf` cookie.
Logout and password changes increment `app_users.token_version` so revoked
tokens cannot be replayed.

For local development this starter can connect as `root`; before deployment,
create a dedicated MySQL account limited to the ERP schema and use that account
in `.env`.
