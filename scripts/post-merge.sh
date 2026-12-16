#!/bin/bash
set -euo pipefail
pnpm install --frozen-lockfile
# Do not run an unattended schema push: the current database planner has
# dropped policy predicates during schema sync. Schema changes need a reviewed
# development migration, followed by these security acceptance tests.
pnpm run typecheck
pnpm --filter @workspace/api-server test
