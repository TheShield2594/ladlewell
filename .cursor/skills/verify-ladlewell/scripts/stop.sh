#!/usr/bin/env bash
# Stop the server this run started and delete its data. Evidence is kept.
set -uo pipefail
source "$(dirname "$0")/common.sh"
[ -f "$STATE" ] || { echo "nothing to stop for run '${RUN_ID:-}'"; exit 0; }
source "$STATE"
if kill -0 "$PID" 2>/dev/null; then kill -- -"$PID" 2>/dev/null || kill "$PID"; for i in $(seq 1 20); do kill -0 "$PID" 2>/dev/null || break; sleep 0.25; done; kill -9 "$PID" 2>/dev/null; fi
cp -f "$RUN_DIR/server.log" "$EVIDENCE/server.log" 2>/dev/null
rm -rf "$RUN_DIR/data" "$RUN_DIR/cookies.txt" "$RUN_DIR/storage.json" "$RUN_DIR/server.log" "$STATE"
echo "stopped $RUN_ID (pid $PID). evidence kept: $EVIDENCE"
ls -1 "$EVIDENCE"
