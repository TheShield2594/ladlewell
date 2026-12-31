#!/usr/bin/env bash
# Build (if stale) and start a disposable Ladlewell on its own port and data dir,
# then create the admin account through /setup and seed one recipe through the API.
# Usage: scripts/launch.sh            -> prints RUN_ID, URL and paths
# Env:   SEED=0 (no account, no recipe)   PORT=<n> (pin the port)   RUN_ID=<id>   VERIFY_ROOT=<dir>
set -euo pipefail
RUN_ID="${RUN_ID:-$(date +%Y%m%d-%H%M%S)-$$}"
source "$(dirname "$0")/common.sh"
cd "$REPO"
mkdir -p "$VERIFY_ROOT"
[ -d node_modules ] || npm ci --no-audit --no-fund
newest_src=$(find "${BUILD_INPUTS[@]}" -type f -newer build/index.js 2>/dev/null | head -1 || true)
if [ ! -f build/index.js ] || [ -n "$newest_src" ]; then
  echo "building (stale: ${newest_src:-no build})" >&2
  npm run build >"$VERIFY_ROOT/build.log" 2>&1 || { tail -30 "$VERIFY_ROOT/build.log"; exit 1; }
fi
mkdir -p "$RUN_DIR/data" "$EVIDENCE"
echo "$RUN_ID" > "$VERIFY_ROOT/latest"
# Free port in 4300-4399 (never 3000/5173, which a user's own instance may hold). The probe does not
# reserve it; the readiness loop below only accepts answers from a listener that is our own PID.
PORT="${PORT:-}"
if [ -z "$PORT" ]; then for p in $(shuf -i 4300-4399); do if ! (exec 3<>/dev/tcp/127.0.0.1/$p) 2>/dev/null; then PORT=$p; break; fi; done; fi
[ -n "$PORT" ] || { echo "no free port in 4300-4399"; exit 1; }
URL="http://127.0.0.1:$PORT"
LADLEWELL_DATA="$RUN_DIR/data" ORIGIN="$URL" PORT="$PORT" HOST=127.0.0.1 LADLEWELL_NO_SCHEDULER=1 BODY_SIZE_LIMIT=Infinity \
  setsid node build >"$RUN_DIR/server.log" 2>&1 < /dev/null &
PID=$!
# Any failure from here on stops the server we started, so a failed launch strands nothing.
cleanup_on_fail() { kill -- -"$PID" 2>/dev/null || kill "$PID" 2>/dev/null || true; echo "launch failed; stopped pid $PID. log: $RUN_DIR/server.log" >&2; }
trap cleanup_on_fail ERR
sleep 0.2
PID_START=$(proc_start "$PID")
# state.env is sourced by bash (values %q-quoted); state.json is the same for drive.mjs.
{
  for kv in "RUN_ID=$RUN_ID" "PID=$PID" "PID_START=$PID_START" "PORT=$PORT" "URL=$URL" "DATA=$RUN_DIR/data" \
            "COOKIES=$RUN_DIR/cookies.txt" "STORAGE=$RUN_DIR/storage.json" "GIT_REV=$(git rev-parse --short HEAD)" "BUILD_MTIME=$(build_mtime)"; do
    printf '%s=%q\n' "${kv%%=*}" "${kv#*=}"
  done
} > "$STATE"
node -e 'const o={};for(const a of process.argv.slice(2)){const i=a.indexOf("=");o[a.slice(0,i)]=a.slice(i+1)}require("fs").writeFileSync(process.argv[1],JSON.stringify(o,null,2))' \
  "$RUN_DIR/state.json" "RUN_ID=$RUN_ID" "PID=$PID" "PORT=$PORT" "URL=$URL" "DATA=$RUN_DIR/data" "STORAGE=$RUN_DIR/storage.json" "GIT_REV=$(git rev-parse --short HEAD)"
# Ready = our own process answers the first-run redirect (DB opened and migrated).
# Each request has its own timeout and the whole wait has a 30 s deadline, so a server that accepts
# connections but never answers cannot hang launch.
ready=0
deadline=$((SECONDS + 30))
while [ "$SECONDS" -lt "$deadline" ]; do
  kill -0 "$PID" 2>/dev/null || { echo "server exited:"; cat "$RUN_DIR/server.log"; false; }
  if [ "$(listener_pid "$PORT")" = "$PID" ]; then
    code=$(curl -s --max-time 5 -o /dev/null -w '%{http_code} %{redirect_url}' "$URL/" || true)
    case "$code" in "303 $URL/setup"|"303 $URL/login"*) ready=1; break;; esac
  fi
  sleep 0.5
done
[ "$ready" = 1 ] || { echo "not ready after 30s (port $PORT listener: $(listener_pid "$PORT"), ours: $PID)"; false; }
if [ "${SEED:-1}" != 1 ]; then trap - ERR; echo "RUN_ID=$RUN_ID"; echo "URL=$URL  PID=$PID  (unseeded: open $URL/setup, code in $RUN_DIR/server.log)"; exit 0; fi
# Seed through the real first-run form (Origin header satisfies SvelteKit's CSRF check), with the setup code from the log.
SETUP_CODE=$(sed -n 's/.*Setup code for the first one: //p' "$RUN_DIR/server.log" | tail -1)
C="$RUN_DIR/cookies.txt"
code=$(curl -s --max-time 15 -o /dev/null -w '%{http_code} %{redirect_url}' -c "$C" -H "Origin: $URL" -H 'x-sveltekit-action: true' \
  --data-urlencode "code=$SETUP_CODE" --data-urlencode 'name=Verify Cook' --data-urlencode 'email=cook@verify.test' --data-urlencode 'username=cook' --data-urlencode 'password=verify-pass-123' \
  "$URL/setup")
grep -q ladlewell_session "$C" || { echo "setup failed: $code"; false; }
# Seed recipe: ingredients that parse; steps 1-2 carry timers, step 3 has none.
curl -sf --max-time 15 -b "$C" -H 'content-type: application/json' "$URL/api/recipes" -d '{
  "name":"Verify Tomato Soup","description":"Seed recipe for verification runs.","servings":4,
  "ingredients":["2 tbsp olive oil","1 onion, chopped","800 g tomatoes","500 ml chicken stock","1 tsp salt"],
  "steps":["Soften the onion in the olive oil for 5 minutes.","Add the tomatoes and stock and simmer for 20 minutes, then blend.","Season with the salt and serve."],
  "tags":["verify"]}' > "$RUN_DIR/seed-recipe.json"
# Playwright storage state from the curl cookie jar.
node -e '
const fs=require("fs");const [jar,out]=process.argv.slice(1);
const c=fs.readFileSync(jar,"utf8").split("\n").filter(l=>l.includes("ladlewell_session")).map(l=>l.replace(/^#HttpOnly_/,"").split("\t"))[0];
fs.writeFileSync(out,JSON.stringify({cookies:[{name:c[5],value:c[6],domain:"127.0.0.1",path:"/",expires:-1,httpOnly:true,secure:false,sameSite:"Lax"}],origins:[]}));
' "$C" "$RUN_DIR/storage.json"
trap - ERR
echo "RUN_ID=$RUN_ID"
echo "URL=$URL  PID=$PID"
echo "login: cook / verify-pass-123   seed recipe: /r/$(node -p 'require(process.argv[1]).slug' "$RUN_DIR/seed-recipe.json")"
echo "evidence: $EVIDENCE"
