# Marketing Assistant and Social Platform Setup

## AI provider

The Marketing Assistant runs through the authenticated FastAPI backend. The Anthropic API key must never be placed in Next.js public environment variables or browser code.

Configure these Render service environment variables for `clarioft-marketing-api`:

- `ANTHROPIC_API_KEY`: secret key from the Anthropic Console.
- `MARKETING_ANTHROPIC_MODEL`: a model ID enabled for the Anthropic account.
- `MARKETING_MCP_TOKEN`: the existing high-entropy bearer token used by the deployed Clarioft Marketing MCP server.
- `MARKETING_MCP_URL`: optional; defaults to `https://clarioft-marketing-api.onrender.com/api/marketing/mcp`.

Do not paste secrets into GitHub issues, source files, screenshots, or chat messages. Add secrets directly in Render's Environment settings. Updating Render environment variables triggers a new deployment.

The assistant uses read-only MCP tools for brand identity/assets, campaign templates, campaign/post records, analytics readiness and imported analytics summaries. It does not receive MCP write tools. AI output remains a proposal. The user must save and approve content separately.

## Social platform integration

The supported channel targets are Facebook Pages, Instagram professional accounts, LinkedIn Pages/organisations, and TikTok accounts. OAuth and publishing are deliberately disabled until the provider developer apps and production security work are completed.

Create developer apps using the official portals:

- Meta for Facebook Pages and Instagram: https://developers.facebook.com/
- LinkedIn: https://www.linkedin.com/developers/
- TikTok: https://developers.tiktok.com/

Register exact HTTPS callback URLs after the backend callback routes have been implemented and deployed. Never use an arbitrary callback URL or expose client secrets in the frontend.

Expected backend environment names:

- Meta: `META_CLIENT_ID`, `META_CLIENT_SECRET`, `META_REDIRECT_URI`
- LinkedIn: `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REDIRECT_URI`
- TikTok: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REDIRECT_URI`

Before enabling a provider, implement and test: state/nonce and PKCE where supported; exact redirect URI validation; signed, short-lived OAuth state; server-side code exchange; least-privilege scopes; encrypted token-at-rest storage with key rotation; token refresh and revocation; account ownership checks; audit events; disconnect/delete flows; and rate limiting. Provider app review and permissions may be required, especially for publishing and organisation/page access.

Publishing requires a separate provider adapter and server-side check that the exact post revision is approved, the correct business account is selected, media format and platform rules are met, and an idempotent publish job is recorded. A connected account must not automatically mean permission to publish. Do not enable publishing until provider-specific tests and explicit operator approval are complete.

## Current limitations

- The connections screen is a readiness/status view; its Connect buttons are intentionally disabled.
- No OAuth credentials or access tokens are stored by the new UI.
- Manual aggregate CSV analytics import remains the only active analytics ingestion method.
- The assistant's campaign, post and analytics context is read from the current Marketing Studio database; missing metrics must be described as unavailable, not zero.
