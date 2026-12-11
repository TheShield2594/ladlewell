#!/usr/bin/env bash
# Run journeys, each on its own fresh instance (baseline state), and stop it afterwards.
# Usage: scripts/run-journeys.sh [journey-name ...]   (default: every journeys/*.mjs)
# Prints one PASS/FAIL line per journey and the evidence dir; exit 1 if any failed.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/common.sh"
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($(cd "$HERE/../journeys" && ls *.mjs | sed 's/\.mjs$//'))
fail=0; summary=()
for n in "${names[@]}"; do
  out=$(RUN_ID= "$HERE/launch.sh" 2>&1) || { echo "$out"; summary+=("FAIL $n (launch)"); fail=1; continue; }
  rid=$(echo "$out" | sed -n 's/^RUN_ID=//p')
  ev="$VERIFY_ROOT/$rid/evidence"
  if ! RUN_ID=$rid "$HERE/doctor.sh" >"$ev/doctor.txt" 2>&1; then
    cat "$ev/doctor.txt"; r="FAIL (doctor)"; fail=1
  elif RUN_ID=$rid "$HERE/drive.mjs" "$HERE/../journeys/$n.mjs" >/dev/null; then r=PASS
  else r=FAIL; fail=1; grep -h "RESULT" "$ev/$n/journey.log" 2>/dev/null; fi
  RUN_ID=$rid "$HERE/stop.sh" >/dev/null || { echo "stop failed for $rid"; fail=1; }
  summary+=("$r $n  evidence: $ev/$n")
done
printf '%s\n' "${summary[@]}"
exit $fail
