# DealFlow

A private, multi-tenant CRM for sales teams: companies, contacts, a deal pipeline,
workspace administration and sales metrics.

## Run and verify

- Managed workflows: `artifacts/api-server: API Server` and `artifacts/dealflow: web`.
- `pnpm run typecheck` — workspace-wide TypeScript validation.
- `pnpm --filter @workspace/api-server test` — automated real-PostgreSQL security/API acceptance tests.
- `node scripts/tests/dealflow-smoke.mjs` — browser smoke test against the shared proxy; requires Chromium at `/repl/tools/bin/chromium`.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate client hooks and Zod validators after API changes.
- Browser screenshots are generated into ignored `generated-artifacts/dealflow/`.
- Tests create uniquely named fixtures and remove only their own rows. Run against development, never production.

## Product and current availability

- `/` dashboard; `/pipeline`; `/companies` and `/companies/:id`; `/contacts`; `/settings`.
- Auth routes include signup/login/verification/reset/invitation/onboarding.
- New real workspaces start empty with Lead, Qualified, Proposal, Negotiation, Won and Lost.
- Currency is USD; dashboard win rate is a percentage from 0 to 100; month boundaries use database time.
- One workspace per user in version 1. Admins cannot remove or demote the last admin.
- Email integration was declined. Email-dependent signup, resets and sending invitations explicitly return unavailable; no email is claimed to have been sent.
- Development-only **Explore demo** creates a fresh, private workspace with fictional sample CRM records. It is never automatically entered and is disabled in production. Demo access expires after 12 hours.
- This is a working, tested preview, **not yet approved for public production launch**. See `docs/launch-readiness.md`.

## Architecture

- React/Vite frontend: `artifacts/dealflow`.
- Express API: `artifacts/api-server/src/routes`; reusable security/data helpers under `src/lib`.
- API contract: `lib/api-spec/openapi.yaml`. Do not change `info.title`.
- PostgreSQL/Drizzle schema: `lib/db/src/schema`; versioned schema baseline in `lib/db/drizzle`.
- CRM records share a relational, kind-discriminated table. Composite foreign keys enforce tenant consistency, while server validation enforces entity kinds.
- Identity/session/token tables are global authentication infrastructure, not CRM data.
- Every application transaction explicitly assumes the approved `dealflow_runtime` non-owner, non-superuser, non-BYPASSRLS role. Workspace context comes from the authenticated server session and membership, never a browser workspace ID.
- Each tenant table has exactly one RLS policy with USING and WITH CHECK. Membership discovery also allows the authenticated user's own membership; invite lookup also allows the presented token hash.
- Argon2id passwords, opaque hashed session tokens, hashed single-use action tokens, Secure/HttpOnly/SameSite cookies and session-bound CSRF headers. Tokens are read from URL fragments, not query parameters.
- All CRM edits require a version; stale saves/moves/deletes return 409. Drag moves are optimistic and revert on failure.
- Request logs contain only safe request metadata. Audit messages contain generic actions, not CRM fields or emails.
- No third-party fonts, analytics or CRM-data tracking scripts in the production UI.

## Critical schema and deployment constraints

- The development database is Replit-managed.
- Database ownership must stay with the managed owner in production. Do not transfer ownership to the runtime role.
- **Role creation, role membership and GRANTs do not publish automatically.** The user approved and installed the restricted role/grants in development only. Production needs the equivalent manual setup.
- The initial development schema push created RLS policies without USING/WITH CHECK predicates. Those predicates were explicitly applied in development and are represented in the Drizzle schema and versioned baseline.
- **Do not blindly run `drizzle-kit push` or `push-force`.** A later dry attempt also tried to replace referenced uniqueness constraints. Review development migrations, verify the actual `pg_policies` predicates, and run the isolation tests after any schema work.
- The server checks the runtime role and all six tenant policies before accepting traffic and in each transaction. Missing restrictions fail closed; health returns 503. Never remove this guard to make a publish appear healthy.
- The post-merge script installs dependencies and runs typechecks/security tests; it deliberately avoids an unattended schema push.
- Production schema changes use the supported Publish schema-diff flow, not startup/build-time DDL or custom production migration scripts. Inspect RLS predicates in the generated migration before approving it.
- `SESSION_SECRET` is required. `DATABASE_URL` is managed. Use secret tooling, never print values.
- Recommended production `APP_ORIGIN` is the verified public HTTPS origin; do not guess it from development environment variables.

## Further pointers

- Launch blockers, operator configuration and backup/restore verification: `docs/launch-readiness.md`.
- Database platform behavior: https://docs.replit.com/help/troubleshooting/databases
