#!/usr/bin/env bash
# Read-only: is the instance from this run (RUN_ID or latest) worth driving?
set -uo pipefail
source "$(dirname "$0")/common.sh"
fail=0; ok(){ echo "ok   $*"; }; bad(){ echo "FAIL $*"; fail=1; }; skip(){ echo "skip $*"; }
[ -f "$STATE" ] || { echo "FAIL no state for run '${RUN_ID:-}' under $VERIFY_ROOT (launch first)"; exit 1; }
source "$STATE"
if kill -0 "$PID" 2>/dev/null && [ "$(proc_start "$PID")" = "$PID_START" ]; then ok "pid $PID alive (started $PID_START)"; else bad "pid $PID is not the server this run started"; fi
owner=$(listener_pid "$PORT")
[ "$owner" = "$PID" ] && ok "port $PORT owned by our pid" || bad "port $PORT owned by '${owner:-nobody}', not $PID"
curl -s --max-time 5 "$URL/login" "$URL/setup" | grep -q '· Ladlewell</title>' && ok "$URL serves Ladlewell" || bad "$URL is not Ladlewell"
if [ -f "$COOKIES" ]; then
  code=$(curl -s --max-time 5 -o /dev/null -w '%{http_code}' -b "$COOKIES" "$URL/api/lists")
  [ "$code" = 200 ] && ok "session cookie valid (/api/lists 200)" || bad "session rejected (/api/lists $code)"
else
  skip "no seeded session (launched with SEED=0)"
fi
[ "$(cd "$REPO" && git rev-parse --short HEAD)" = "$GIT_REV" ] && ok "git HEAD $GIT_REV matches launch" || bad "HEAD moved since launch ($GIT_REV): relaunch"
[ "$(build_mtime)" = "$BUILD_MTIME" ] && ok "build/ is the one this run loaded" || bad "build/ was rebuilt after this run launched: relaunch"
stale=$(cd "$REPO" && find "${BUILD_INPUTS[@]}" -type f -newer build/index.js 2>/dev/null | head -3)
[ -z "$stale" ] && ok "build/ newer than its inputs (incl. uncommitted edits)" || bad "build/ older than: $stale (relaunch to rebuild)"
[ -f "$DATA/ladlewell.db" ] && ok "database $DATA/ladlewell.db" || bad "no database in $DATA"
exit $fail
