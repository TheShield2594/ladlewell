#!/usr/bin/env bash
# Build (if stale) and start a disposable Ladlewell on its own port and data dir,
# then create the admin account through /setup and seed one recipe through the API.
# Usage: scripts/launch.sh            -> prints RUN_ID, URL and paths
set -euo pipefail
RUN_ID="${RUN_ID:-$(date +%Y%m%d-%H%M%S)-$$}"
source "$(dirname "$0")/common.sh"
cd "$REPO"
[ -d node_modules ] || npm ci --no-audit --no-fund
newest_src=$(find src static svelte.config.js vite.config.ts package.json -type f -newer build/index.js 2>/dev/null | head -1 || true)
if [ ! -f build/index.js ] || [ -n "$newest_src" ]; then echo "building (stale: ${newest_src:-no build})" >&2; npm run build >"$VERIFY_ROOT/build.log" 2>&1 || { mkdir -p "$VERIFY_ROOT"; tail -30 "$VERIFY_ROOT/build.log"; exit 1; }; fi
mkdir -p "$RUN_DIR/data" "$EVIDENCE"
echo "$RUN_ID" > "$VERIFY_ROOT/latest"
# Free port in 4300-4399 (never 3000/5173, which a user's own instance may hold).
PORT="${PORT:-}"
if [ -z "$PORT" ]; then for p in $(shuf -i 4300-4399); do if ! (exec 3<>/dev/tcp/127.0.0.1/$p) 2>/dev/null; then PORT=$p; break; fi; done; fi
URL="http://127.0.0.1:$PORT"
LADLEWELL_DATA="$RUN_DIR/data" ORIGIN="$URL" PORT="$PORT" HOST=127.0.0.1 LADLEWELL_NO_SCHEDULER=1 BODY_SIZE_LIMIT=Infinity \
  setsid node build >"$RUN_DIR/server.log" 2>&1 < /dev/null &
PID=$!
cat > "$STATE" <<S
RUN_ID=$RUN_ID
PID=$PID
PORT=$PORT
URL=$URL
DATA=$RUN_DIR/data
COOKIES=$RUN_DIR/cookies.txt
STORAGE=$RUN_DIR/storage.json
GIT_REV=$(git rev-parse --short HEAD)
S
# Ready = the first-run redirect to /setup answers (DB opened and migrated).
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$URL/" || true)
  case "$code" in "303 $URL/setup"|"303 $URL/login"*) break;; esac
  kill -0 $PID 2>/dev/null || { echo "server exited"; cat "$RUN_DIR/server.log"; exit 1; }
  sleep 0.5
done
[ "${SEED:-1}" = 1 ] || { echo "RUN_ID=$RUN_ID URL=$URL (unseeded)"; exit 0; }
# Seed through the real first-run form (Origin header satisfies SvelteKit's CSRF check).
C="$RUN_DIR/cookies.txt"
code=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' -c "$C" -H "Origin: $URL" -H 'x-sveltekit-action: true' \
  --data-urlencode 'name=Verify Cook' --data-urlencode 'email=cook@verify.test' --data-urlencode 'username=cook' --data-urlencode 'password=verify-pass-123' \
  "$URL/setup")
grep -q ladlewell_session "$C" || { echo "setup failed: $code"; exit 1; }
# Seed recipe: ingredients that parse; steps 1-2 carry timers, step 3 has none (cook mode only offers
# "Done · I made this" on a last step without a timer).
curl -sf -b "$C" -H 'content-type: application/json' "$URL/api/recipes" -d '{
  "name":"Verify Tomato Soup","description":"Seed recipe for verification runs.","servings":4,
  "ingredients":["2 tbsp olive oil","1 onion, chopped","800 g tomatoes","500 ml chicken stock","1 tsp salt"],
  "steps":["Soften the onion in the olive oil for 5 minutes.","Add the tomatoes and stock and simmer for 20 minutes, then blend.","Season with the salt and serve."],
  "tags":["verify"]}' > "$RUN_DIR/seed-recipe.json"
# Playwright storage state from the curl cookie jar.
node -e '
const fs=require("fs");const [jar,out,url]=process.argv.slice(1);
const c=fs.readFileSync(jar,"utf8").split("\n").filter(l=>l.includes("ladlewell_session")).map(l=>l.replace(/^#HttpOnly_/,"").split("\t"))[0];
fs.writeFileSync(out,JSON.stringify({cookies:[{name:c[5],value:c[6],domain:"127.0.0.1",path:"/",expires:-1,httpOnly:true,secure:false,sameSite:"Lax"}],origins:[]}));
' "$C" "$RUN_DIR/storage.json" "$URL"
echo "RUN_ID=$RUN_ID"
echo "URL=$URL  PID=$PID"
echo "login: cook / verify-pass-123   seed recipe: /r/$(node -p 'require(process.argv[1]).slug' "$RUN_DIR/seed-recipe.json")"
echo "evidence: $EVIDENCE"
