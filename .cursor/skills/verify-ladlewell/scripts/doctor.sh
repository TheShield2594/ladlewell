#!/usr/bin/env bash
# Read-only: is the instance from this run (RUN_ID or latest) worth driving?
set -uo pipefail
source "$(dirname "$0")/common.sh"
fail=0; ok(){ echo "ok   $*"; }; bad(){ echo "FAIL $*"; fail=1; }
[ -f "$STATE" ] || { echo "FAIL no state for run '${RUN_ID:-}' under $VERIFY_ROOT (launch first)"; exit 1; }
source "$STATE"
kill -0 "$PID" 2>/dev/null && ok "pid $PID alive" || bad "pid $PID not running"
owner=$(lsof -nP -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1)
[ "$owner" = "$PID" ] && ok "port $PORT owned by our pid" || bad "port $PORT owned by '${owner:-nobody}', not $PID"
curl -s "$URL/login" | grep -q '· Ladlewell</title>' && ok "$URL/login serves Ladlewell" || bad "$URL/login is not Ladlewell"
code=$(curl -s -o /dev/null -w '%{http_code}' -b "$COOKIES" "$URL/api/lists")
[ "$code" = 200 ] && ok "session cookie valid (/api/lists 200)" || bad "session rejected (/api/lists $code)"
[ "$(cd "$REPO" && git rev-parse --short HEAD)" = "$GIT_REV" ] && ok "git HEAD $GIT_REV matches launch" || bad "HEAD moved since launch ($GIT_REV): relaunch"
stale=$(cd "$REPO" && find src static -type f -newer build/index.js | head -3)
[ -z "$stale" ] && ok "build/ newer than src" || bad "build/ older than: $stale (relaunch to rebuild)"
[ -f "$DATA/ladlewell.db" ] && ok "database $DATA/ladlewell.db" || bad "no database in $DATA"
exit $fail
