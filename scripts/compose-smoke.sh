#!/usr/bin/env bash
# The single command, end to end, on the free mock model: start the stack, run one mock
# experiment through real Hermes inside the worker's sandbox (one OS user per slot), and check
# that no run errored and the careful agent passed. Uses no model key and spends nothing.
#
#   scripts/compose-smoke.sh          # leaves the stack running
#   scripts/compose-smoke.sh --down   # CI: also stops it and deletes its volumes afterwards
#
# Locally, with the database published by compose.dev.yaml, keep that override so Compose
# doesn't recreate the database container: COMPOSE_FILE=compose.yaml:compose.dev.yaml
set -euo pipefail
cd "$(dirname "$0")/.."

API=http://127.0.0.1:8080/api
TASK=agency-core/lead-source-conversion

if [ "${1:-}" = "--down" ]; then
  trap 'docker compose down --volumes --remove-orphans >/dev/null 2>&1 || true' EXIT
fi

docker compose up -d --wait api worker
for _ in $(seq 1 60); do curl -sf "$API/health" >/dev/null && break; sleep 1; done

json() { python3 -I -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

[ "$(curl -sf "$API/health" | json "d['hermesAvailable']")" = True ] || {
  echo "Hermes is not available to the stack" >&2; exit 1; }

id=$(curl -sf -X POST "$API/experiments" -H 'content-type: application/json' -d @- <<JSON | json "d['id']"
{"name": "Compose smoke test", "hypothesis": "The stack runs real Hermes in its sandbox.",
 "suiteId": "agency-core", "baselineConfigId": "mock-sloppy", "candidateConfigId": "mock-careful",
 "trialsPerTask": 1, "budgetUsd": 1, "taskIds": ["$TASK"]}
JSON
)
echo "experiment $id"

for _ in $(seq 1 120); do
  status=$(curl -sf "$API/experiments/$id" | json "d['status']")
  case "$status" in completed | cancelled | stopped_budget) break ;; esac
  sleep 2
done

# One line per run: arm, outcome, error kind.
outcomes=$(curl -sf "$API/experiments/$id/runs" | json \
  "'\n'.join(f\"{r['arm']} {r['outcome']} {r['errorKind']}\" for r in d)")
echo "$status"; echo "$outcomes"

# The careful mock writes the reference solution, so it must pass (the mock is seeded by run,
# so this experiment always draws the same outcomes). Neither run may error: an error here
# means the sandbox, Hermes or the runner is broken.
[ "$status" = completed ] &&
  grep -q '^candidate passed' <<<"$outcomes" &&
  ! grep -q ' errored ' <<<"$outcomes" || { echo "compose smoke test failed" >&2; exit 1; }
echo "compose smoke test passed"
