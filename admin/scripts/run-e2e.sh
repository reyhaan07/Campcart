#!/usr/bin/env bash
# End-to-end test runner: seeds a local throwaway database, starts the real backend against it,
# builds and serves the admin portal, then runs Playwright. Needs a local Postgres (TEST_PG_ADMIN_URL).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd .. && pwd)"
SUPA="https://ptzjfymlhixeizixruvn.supabase.co"
SECRET="e2e-secret-at-least-32-characters-long"

python3 "$ROOT/backend/scripts/e2e_seed.py" > /tmp/e2e_seed.json

(cd "$ROOT/backend" && DATABASE_URL="postgresql://postgres@/campcart_e2e?host=/tmp&port=5433" \
  SUPABASE_URL="$SUPA" SUPABASE_JWT_SECRET="$SECRET" ENVIRONMENT=test CORS_ORIGINS="http://localhost:4173" \
  RATE_LIMIT_PER_MINUTE=10000 LOG_LEVEL=WARNING python3 -m uvicorn app.main:app --port 8001 >/tmp/e2e_api.log 2>&1) &
API=$!
VITE_SUPABASE_URL="$SUPA" VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_e2e" VITE_API_URL="http://localhost:8001" npx vite build >/dev/null
npx vite preview --port 4173 --strictPort >/tmp/e2e_web.log 2>&1 &
WEB=$!
trap 'kill $API $WEB 2>/dev/null' EXIT
for i in $(seq 1 30); do curl -sf http://localhost:8001/health >/dev/null && curl -sf http://localhost:4173 >/dev/null && break; sleep 0.5; done

E2E_SUPABASE_URL="$SUPA" E2E_JWT_SECRET="$SECRET" E2E_SEED_FILE=/tmp/e2e_seed.json E2E_API_URL=http://localhost:8001 \
  npx playwright test "$@"
