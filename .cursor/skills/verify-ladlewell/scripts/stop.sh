#!/usr/bin/env bash
# Stop the server this run started and delete its data. Evidence is kept.
set -uo pipefail
source "$(dirname "$0")/common.sh"
[ -f "$STATE" ] || { echo "nothing to stop for run '${RUN_ID:-}'"; exit 0; }
source "$STATE"
# Signal only if the PID is still the process launch.sh started (same start time), never a reused PID.
if kill -0 "$PID" 2>/dev/null; then
  if [ "$(proc_start "$PID")" = "$PID_START" ]; then
    kill -- -"$PID" 2>/dev/null || kill "$PID"
    for i in $(seq 1 20); do kill -0 "$PID" 2>/dev/null || break; sleep 0.25; done
    kill -0 "$PID" 2>/dev/null && kill -9 -- -"$PID" 2>/dev/null; sleep 0.25
    if kill -0 "$PID" 2>/dev/null && [ "$(proc_start "$PID")" = "$PID_START" ]; then
      echo "FAIL pid $PID did not stop; state kept in $STATE"; exit 1
    fi
  else
    echo "pid $PID now belongs to another process; not signalling it"
  fi
fi
if [ -f "$RUN_DIR/server.log" ]; then
  mkdir -p "$EVIDENCE"
  cp -f "$RUN_DIR/server.log" "$EVIDENCE/server.log" && rm -f "$RUN_DIR/server.log" \
    || echo "could not copy server.log into evidence; kept at $RUN_DIR/server.log"
fi
rm -rf "$RUN_DIR/data" "$RUN_DIR/cookies.txt" "$RUN_DIR/storage.json" "$RUN_DIR/state.json" "$STATE"
echo "stopped $RUN_ID (pid $PID). evidence kept: $EVIDENCE"
ls -1 "$EVIDENCE"
