# Local Setup Notes

These notes expand the short setup section in the root README. The schema is **DB-first**: SQL files define tables, then Prisma introspects SQLite and generates a typed client.

## Prerequisites

- Node.js 22 or later
- pnpm
- SQLite CLI (`sqlite3`) or another SQLite client

## Environment

Copy `backend/.env.example` to `backend/.env` and fill in placeholders only. Do not commit `.env`.

| Variable | Purpose |
|----------|---------|
| `PORT` | Express listen port (`3000`) |
| `DATABASE_URL` | SQLite path in Prisma form (`file:./dev.db`) |
| `BETTER_AUTH_SECRET` | Session signing secret, at least 32 characters |
| `BETTER_AUTH_URL` | Backend URL (`http://localhost:3000`) |
| `FRONTEND_URL` | Frontend origin (`http://localhost:5500`) |
| `MFA_ENABLED` | Set to `true` to enable email OTP MFA |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seed credentials for the platform admin |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | SMTP settings; Ethereal is used in development |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Create a free Ethereal inbox at [ethereal.email](https://ethereal.email), then copy the SMTP host, port, username, and password into `.env`. Development mail is captured at [ethereal.email/messages](https://ethereal.email/messages).

## Database

From `backend/`:

```bash
sqlite3 dev.db < sql/001_better_auth_tables.sql
sqlite3 dev.db < sql/002_custom_tables.sql
# sql/003_remove_user_role.sql drops user.role on older databases.
# Skip it on a fresh install: 001 never created that column.
sqlite3 dev.db < sql/004_add_platform_admin_role.sql
sqlite3 dev.db < sql/005_add_providers.sql
sqlite3 dev.db < sql/006_add_username_support.sql
pnpm db:pull
```

`pnpm db:pull` runs `prisma db pull` and `prisma generate`. Prisma 7 reads `DATABASE_URL` from `prisma.config.ts`, not from `schema.prisma`. Do not hand-edit `prisma/schema.prisma`; re-run `pnpm db:pull` after SQL changes.

Better Auth's Prisma adapter expects `Boolean` and `DateTime` columns. In SQLite, declaring those columns as `INTEGER` or `TEXT` causes Prisma to infer `Int` or `String`, which then fails writes.

Primary-key columns must be `TEXT NOT NULL PRIMARY KEY`. A bare `TEXT PRIMARY KEY` is inferred as nullable and breaks `@id`.

## Seed

After `.env` contains `ADMIN_EMAIL` and `ADMIN_PASSWORD`:

```bash
pnpm tsx src/seed.ts
```

The seed creates the platform admin, marks that email verified, ensures the sentinel **Platform Clinic** (`id = '1'`) exists, and attaches a `platform_admin` membership. It is safe to run more than once.

## Run

```bash
# backend/
pnpm dev
```

Serve `frontend/` as static files, for example with VS Code Live Server on port 5500. Every browser `fetch` to the API must include `{ credentials: 'include' }` so the session cookie is sent.

`GET http://localhost:3000/api/auth/get-session` should return `null` before login.

## Optional production email

Development uses Nodemailer + Ethereal. For production, either keep SMTP and change the four `EMAIL_*` host credentials, or replace the transporter in `backend/src/email.ts` with another provider.

## Troubleshooting

**`datasource property url is no longer supported in schema files`**  
Remove `url = env("DATABASE_URL")` from `schema.prisma`. Prisma 7 reads the URL from `prisma.config.ts`.

**`prisma db pull` misses custom tables**  
Confirm the SQL files ran and `DATABASE_URL` points at the same `dev.db` (including the `file:` prefix).

**CORS errors**  
`FRONTEND_URL` must match the browser origin exactly, including port, with no trailing slash.

**Login blocked by email verification**  
Email accounts require a verified address. Open the verification message in Ethereal. Invited users are marked verified when they accept an invitation. The seed marks the platform admin as verified.

**Invitation token invalid**  
Tokens expire after 72 hours and cannot be reused after acceptance.
