#!/usr/bin/env bash

set -Eeuo pipefail

cd "$(dirname "$0")/.."

COMPOSE=(
  docker compose
  -p startexel-test
  -f docker-compose.test.yml
)

# Prevent simultaneous runs from sharing or deleting test infrastructure.
LOCK_DIR="${TMPDIR:-/tmp}/startexel-test-isolated.lock"

if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  echo "ERROR: Another isolated test run is active or a stale lock exists." >&2
  echo "Lock directory: $LOCK_DIR" >&2
  exit 1
fi

release_lock() {
  rm -f "$LOCK_DIR/pid"
  rmdir "$LOCK_DIR"
}

trap release_lock EXIT

echo "$$" > "$LOCK_DIR/pid"

cleanup() {
  local status=$?
  trap - EXIT

  echo "Cleaning isolated test infrastructure..."

  if ! "${COMPOSE[@]}" down; then
    echo "ERROR: Test infrastructure cleanup failed." >&2
    if [ "$status" -eq 0 ]; then
      status=1
    fi
  fi

  if ! release_lock; then
    echo "ERROR: Failed to release test runner lock." >&2
    if [ "$status" -eq 0 ]; then
      status=1
    fi
  fi

  exit "$status"
}

export TEST_DATABASE_URL='postgresql://startexel_app:local_test_app_password@127.0.0.1:15432/startexel_test?schema=public'

export TEST_DIRECT_URL='postgresql://startexel_test_owner:local_test_owner_password@127.0.0.1:15432/startexel_test?schema=public'

export NODE_ENV=test
export APP_DB_PASSWORD=''
export AUDIT_ALERT_WEBHOOK_URL=''
export JWT_SECRET='local-isolated-test-secret-not-for-production'

echo "Starting fresh isolated test infrastructure..."

"${COMPOSE[@]}" config --quiet
"${COMPOSE[@]}" down

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"${COMPOSE[@]}" up -d --wait

echo "Creating isolated test database..."

"${COMPOSE[@]}" exec -T postgres \
  psql -v ON_ERROR_STOP=1 \
  -U startexel_test_owner \
  -d postgres \
  -c "CREATE DATABASE startexel_test;"

echo "Applying Prisma migrations..."

(
  cd apps/api

  DATABASE_URL="$TEST_DIRECT_URL" \
  DIRECT_URL="$TEST_DIRECT_URL" \
  pnpm exec prisma migrate deploy
)

echo "Configuring isolated application role..."

"${COMPOSE[@]}" exec -T postgres \
  psql -v ON_ERROR_STOP=1 \
  -U startexel_test_owner \
  -d startexel_test \
  -c "ALTER ROLE startexel_app WITH PASSWORD 'local_test_app_password';" \
  -c "GRANT CONNECT ON DATABASE startexel_test TO startexel_app;"

echo "Seeding isolated database..."

(
  cd apps/api

  DATABASE_URL="$TEST_DATABASE_URL" \
  DIRECT_URL="$TEST_DIRECT_URL" \
  pnpm exec prisma db seed
)

echo "Running complete backend regression..."

pnpm --filter @startexel/api exec jest --runInBand

echo "All isolated tests completed successfully."
