#!/usr/bin/env bash
# Shared paths for the verify-ladlewell helpers. Sourced, not run.
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
VERIFY_ROOT="${VERIFY_ROOT:-$REPO/.verify}"
# The run is chosen by $RUN_ID, else the most recent launch.
if [ -z "${RUN_ID:-}" ] && [ -f "$VERIFY_ROOT/latest" ]; then RUN_ID="$(cat "$VERIFY_ROOT/latest")"; fi
RUN_DIR="$VERIFY_ROOT/${RUN_ID:-none}"
STATE="$RUN_DIR/state.env"
EVIDENCE="$RUN_DIR/evidence"
# Files whose change means build/ is stale (launch.sh rebuilds, doctor.sh fails).
BUILD_INPUTS=(src static svelte.config.js vite.config.ts package.json package-lock.json)
# Start time of a process: with the PID it identifies the process even if the PID is reused later.
proc_start() { ps -o lstart= -p "$1" 2>/dev/null | tr -s ' ' || true; }
build_mtime() { node -p 'Math.floor(require("fs").statSync(process.argv[1]).mtimeMs)' "$REPO/build/index.js" 2>/dev/null; }
listener_pid() { lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -1; }
