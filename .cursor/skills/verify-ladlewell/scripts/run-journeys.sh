#!/usr/bin/env bash
# Run journeys, each on its own fresh instance (baseline state), and stop it afterwards.
# Usage: scripts/run-journeys.sh [journey-name ...]   (default: every journeys/*.mjs)
# Prints one PASS/FAIL line per journey and the evidence dir; exit 1 if any failed.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($(cd "$HERE/../journeys" && ls *.mjs | sed 's/\.mjs$//'))
fail=0; summary=()
for n in "${names[@]}"; do
  out=$("$HERE/launch.sh" 2>&1) || { echo "$out"; summary+=("FAIL $n (launch)"); fail=1; continue; }
  rid=$(echo "$out" | sed -n 's/^RUN_ID=//p')
  if RUN_ID=$rid "$HERE/doctor.sh" >/dev/null && RUN_ID=$rid "$HERE/drive.mjs" "$HERE/../journeys/$n.mjs" >/dev/null; then r=PASS; else r=FAIL; fail=1; fi
  RUN_ID=$rid "$HERE/stop.sh" >/dev/null
  summary+=("$r $n  evidence: $(cd "$HERE/../../../.." && pwd)/.verify/$rid/evidence/$n")
done
printf '%s\n' "${summary[@]}"
exit $fail
