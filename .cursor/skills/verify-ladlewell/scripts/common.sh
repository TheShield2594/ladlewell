#!/usr/bin/env bash
# Shared paths for the verify-ladlewell helpers. Sourced, not run.
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
VERIFY_ROOT="${VERIFY_ROOT:-$REPO/.verify}"
# The run is chosen by $RUN_ID, else the most recent launch.
if [ -z "${RUN_ID:-}" ] && [ -f "$VERIFY_ROOT/latest" ]; then RUN_ID="$(cat "$VERIFY_ROOT/latest")"; fi
RUN_DIR="$VERIFY_ROOT/${RUN_ID:-none}"
STATE="$RUN_DIR/state.env"
EVIDENCE="$RUN_DIR/evidence"
