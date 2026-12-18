# Clarioft Marketing Studio — Backend Implementation

**Status:** Local foundation implemented and tested. Not deployed. No production database has been changed. Social OAuth and publishing remain disabled.

## Architecture decision

Marketing Studio is a first-party Clarioft workspace inside the Clarioft website. Its code is a reusable module in Clarioft's internal module library, but the current deployment is for Clarioft's own organization only. A future customer-facing module catalogue and multi-tenant workspace model will be designed separately; customer data must not share an unscoped workspace.

## Implemented locally

- Frontend: Next.js 16.4.6 / React 19.
- API: FastAPI with a same-origin Next.js rewrite at `/api/marketing/*`.
- Database: dedicated local SQLite development database, `backend/marketing_studio_local.db`.
- Migration: Alembic revision `20261218_01`, applied locally.
- Tables: `marketing_campaigns`, `marketing_posts`, `marketing_sessions`, `marketing_approvals`, `marketing_connections`, `marketing_publish_jobs`, and `marketing_audit_events`.
- Authentication: administrator email plus PBKDF2 password hash, random hashed session token, HttpOnly session cookie, and CSRF validation for state-changing requests.
- Content: create/list/read/update posts and create/list campaigns.
- Governance: approval record is tied to the current revision; editing a post increments its revision and clears the current approval.
- Audit: login, logout, campaign creation, post creation, post update and approval events are recorded.
- Safety: publishing endpoint is intentionally disabled and returns HTTP 501. Connection endpoint reports integrations disabled without returning token data.
- Frontend: login, database-backed draft library, campaign association, explicit save, approval and sign-out.

## Current API routes

- `POST /api/marketing/auth/login`
- `GET /api/marketing/auth/me`
- `POST /api/marketing/auth/logout`
- `GET /api/marketing/campaigns`
- `POST /api/marketing/campaigns`
- `GET /api/marketing/posts`
- `POST /api/marketing/posts`
- `GET /api/marketing/posts/{post_id}`
- `PATCH /api/marketing/posts/{post_id}`
- `POST /api/marketing/posts/{post_id}/approve`
- `GET /api/marketing/connections` (disabled placeholder)
- `POST /api/marketing/posts/{post_id}/publish` (intentionally disabled)

## Local setup

1. Open a terminal in `D:\Development\Clarioft Technologies\backend`.
2. Run `.\venv\Scripts\python.exe scripts\configure_marketing_admin.py`.
3. Enter the administrator email and a unique password of at least 14 characters when prompted. Password is stored as a salted PBKDF2 hash in the ignored `.env` file; do not paste it into chat or commit it.
4. Restart the local API process so it reloads `backend/.env`.
5. Keep the local development database URL as `sqlite:///./marketing_studio_local.db`. This is not the production database setting.

The frontend local `.env.local` uses `MARKETING_API_PROXY_TARGET=http://127.0.0.1:8000`. The backend runs locally on port 8000 and the frontend on port 3000.

## Verification

- Backend automated suite: 19 tests passing.
- Frontend changed-file ESLint: passing.
- TypeScript check: passing.
- Next.js production build: passing.
- Local migration: applied and Alembic reports `20261218_01 (head)`.
- Local API is reachable through the Next.js same-origin proxy. Unauthenticated requests correctly receive HTTP 401.
- Full repository ESLint still reports five pre-existing apostrophe-escaping errors in `frontend/src/components/ContactForm.tsx`; that unrelated file was not changed.

## Not implemented yet

- Production PostgreSQL provisioning, credentials and migration.
- Administrator login verification in the browser (requires the owner to run the local setup script).
- Per-platform target records and platform-specific caption/media variations.
- OAuth state/callback handling and encrypted provider token storage.
- Social publishing adapters, idempotent worker execution and provider result reconciliation.
- Multi-user roles, customer workspaces and tenant isolation.
- Backups, production secrets management, monitoring and rate limiting for login.

## Next acceptance gate

After the owner configures the local administrator, verify sign-in, draft creation, save, refresh persistence, approval, edit-after-approval invalidation, and sign-out. Only then select/provision a dedicated PostgreSQL database and prepare a reviewed production migration. Do not point this feature at another Clarioft product database or a customer database.
