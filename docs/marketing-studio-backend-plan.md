# Clarioft Marketing Studio — Backend Implementation Plan

**Status:** Design proposal only. No database migration, production data change, social connection, or publishing action has been performed.

## Current baseline

- Frontend: Next.js 16.4.6 / React 19.
- API: FastAPI.
- The current API exposes website enquiry submission and a health check.
- The repository README describes PostgreSQL, but the current backend has no database engine/session/models or Marketing Studio routes.
- Marketing Studio currently supports local draft editing, channel selection, preview, and a client-side approval label.
- Browser autosave is a convenience for non-sensitive draft content only. It is not account-backed storage and does not sync across devices.

## Proposed delivery sequence

1. **Authentication and authorization**
   - Protect the Marketing Studio behind an authenticated Clarioft administrator account.
   - Enforce authorization in FastAPI, not only in the frontend.
   - Use secure, HTTP-only, SameSite cookies or a vetted OAuth/OIDC session approach.
   - Add CSRF protection where cookie-based state-changing requests are used.
   - No social credentials are entered into the application directly.

2. **Persistent content management**
   - Store campaign drafts and platform-specific content in PostgreSQL.
   - Validate all fields and platform names on the server.
   - Add ownership/workspace scoping to every read and write.
   - Keep the current contact-enquiry API contract unchanged.

3. **Approval governance**
   - Store an immutable approval record linked to the exact post revision.
   - Any content, media, or destination change invalidates the previous approval.
   - Publishing endpoints must reject unapproved or outdated revisions.
   - Record actor, timestamp, action, and result in an audit trail.

4. **Social account connections**
   - Use official OAuth flows for each platform.
   - Validate OAuth state and redirect URIs; request the minimum required scopes.
   - Encrypt access and refresh tokens at rest using a managed secret/key service.
   - Never expose provider tokens to browser JavaScript or logs.
   - Show connection status and granted permissions without displaying token values.

5. **Publishing orchestration**
   - Queue each platform destination independently.
   - Use unique idempotency keys to prevent duplicate posts on retries.
   - Track queued, processing, published, failed, and needs-attention states.
   - Store provider post IDs and sanitized error details.
   - Do not publish automatically: require an explicit, authenticated user action.

6. **Operational readiness**
   - Add unit and integration tests for authorization, approval invalidation, token handling, retries, and audit events.
   - Add structured logs, health checks, rate limits, backups, and operational alerts.
   - Test in provider sandbox/developer environments before enabling any real publishing.

## Proposed data model for approval

| Table | Purpose |
|---|---|
| `marketing_posts` | Campaign, title, base caption, owner, timestamps, current revision |
| `marketing_post_targets` | One row per destination platform, platform-specific caption and media metadata |
| `marketing_approvals` | Approval tied to an exact content revision and approving user |
| `marketing_connections` | Provider account identity, scopes, encrypted tokens, expiry and connection status |
| `marketing_publish_jobs` | Per-platform publish attempts, idempotency key, provider ID and result |
| `marketing_audit_events` | Append-only record of content, approval, connection and publishing actions |

All records should be scoped to an authenticated workspace/owner. Token material must be encrypted and excluded from API responses, logs, exports and analytics.

## Proposed API surface

- `GET /api/marketing/posts`
- `POST /api/marketing/posts`
- `GET /api/marketing/posts/{post_id}`
- `PATCH /api/marketing/posts/{post_id}`
- `POST /api/marketing/posts/{post_id}/approve`
- `GET /api/marketing/connections`
- `POST /api/marketing/connections/{platform}/oauth/start`
- `GET /api/marketing/connections/{platform}/oauth/callback`
- `POST /api/marketing/posts/{post_id}/publish`
- `GET /api/marketing/publish-jobs`

Every route except the OAuth callback must require an authenticated and authorized user. The publish route must verify approval against the current content revision and create idempotent per-platform jobs.

## Approval required before implementation

Before adding database models or migrations, confirm:

1. The intended first use is Clarioft's own marketing workspace (single organization), not a multi-client SaaS product yet.
2. PostgreSQL is the approved persistence store for this feature and which development/production database should be used.
3. The authentication approach and administrator identity.
4. Whether to proceed with the proposed tables and API surface.

Until those points are approved, implementation remains limited to the existing frontend and safe local-only draft convenience. Social publishing stays disabled.
