# DealFlow launch readiness

## Status

The CRM preview works and has automated API/security and browser tests.
**Do not market it as production-ready or use it for live customer data yet.**

## Implemented and verified in development

- Isolated PostgreSQL workspaces and a restricted runtime role with database RLS.
- Server-side member/admin authorization, cross-workspace relation checks, composite tenant foreign keys.
- Companies and contacts: creation, search, pagination, editing and deletion.
- Company detail with linked contacts and deals.
- Deals, owner/company/contact links, close dates, pipeline ordering and stage administration.
- Instant drag moves, persisted positions, friendly conflict failures and rollback.
- Open value, per-stage counts/value, monthly won/lost counts/value and lifetime win rate.
- Last-admin protection, including simultaneous demotion requests.
- CSV export with formula-injection escaping; destructive confirmations; session revocation on member removal/password change.
- Argon2id, secure session cookies, CSRF, validation, parameterized SQL, headers and safe structured logs.
- Verification and reset token consumption, invitation acceptance, seven-day expiry, revocation and reuse protection.
- Database-aware health endpoint that refuses a broken isolation configuration.
- Draft privacy/terms pages linked at signup.

## Blocking public launch

### 1. Connect and implement email delivery

The user explicitly continued without an email integration. `src/lib/mail.ts`
therefore fails explicitly rather than silently pretending to deliver.

Connect an approved transactional email provider and verified sender domain.
Implement verification/reset/invitation templates with the real public HTTPS
origin and fragment-based tokens. Add delivery failure handling/retries without
logging tokens or addresses. Update the privacy policy for that processor.
Then enable `emailAvailable` and run real inbox verification, reset and invite
tests; the underlying token routes already have automated tests.

### 2. Configure and verify a separate production/staging environment

Production has not been published or tested. This build used only the managed
development database. Keep staging and production data and secrets separate.
Obtain the actual production URL from deployment tools before setting
`APP_ORIGIN` or constructing email links.

**The approved runtime role and GRANTs do not transfer through Publish.** The
production database owner must manually create the equivalent NOLOGIN,
NOSUPERUSER, NOBYPASSRLS `dealflow_runtime` role, grant the application connection
permission to assume it, grant schema usage, and grant the required table
SELECT/INSERT/UPDATE/DELETE privileges. Keep object ownership with the managed
owner. Arrange this with the production operator before release.

Review the schema-diff migration and all six RLS policy predicates. Do not add
startup-time DDL or a deployment-build migration hook. The application
intentionally refuses to serve requests when role or policy configuration is
missing; do not disable that guard to get through deployment.

### 3. Enable backups and perform a restore drill

This has **not been configured or verified**. No backup job was added inside
the application.

Official settings: Database → Production → Settings → Advanced:

- Point-in-time recovery: enabled by default when a production DB is created,
  normally with seven days of history. The operator must confirm its actual setting.
- Scheduled backups: **off by default**. Enable daily backups and choose an
  appropriate retention window (the platform offers up to 28 days on eligible plans).

Document a restore drill against non-live staging with an agreed recovery point
and acceptable data-loss window. Confirm every provider-managed retained copy
expires within 30 days after a deletion, including any operator-created exports
and diagnostic files. Do not promise a 30-day purge or tested restore until
the operator has verified them. Restoring old data must not reintroduce deleted
accounts or revoked access without review.

Official reference: https://docs.replit.com/features/data-and-storage/data-recovery

### 4. Configure monitoring and operational retention

Safe structured error logs and `/api/healthz` are implemented. External alerting,
uptime monitoring, on-call ownership and error retention have not been connected.
If adding monitoring, send only operational metadata; do not transmit CRM fields,
contact details, passwords, session cookies or tokens.

Before launch, test restart/recovery and provider outages; set appropriate request
and database pool limits for the hosting environment; implement scheduled removal
of expired anonymous sessions, auth tokens, rate-limit buckets and expired
development demo accounts. Do not confuse this cleanup with a backup system.

### 5. Finalize legal/privacy information

Privacy and terms pages are explicitly preliminary drafts. Supply the real
operator/controller identity, contact channel, processor list, retention policy,
applicable jurisdiction, and reviewed commercial terms. Verify account/workspace
deletion and backup retention against those statements.

## Verification commands

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server test
node scripts/tests/dealflow-smoke.mjs
```

The browser test uses its own development demo workspace and removes that
workspace afterward. It exercises company/contact/deal creation, persisted drag
movement, a simulated 409 rollback and a mobile layout. Generated screenshots
are ignored, not committed or deployed.

Never run fixture-based acceptance tests against production.
