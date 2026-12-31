---
name: verify-ladlewell
description: Launch a disposable Ladlewell (SvelteKit recipe keeper / meal planner / shopping list / pantry) and drive its web UI with Playwright to prove a feature works end to end, with screenshots, ARIA snapshots and a read-back of stored state through the REST API. Use when asked to verify, demo, screenshot or confirm a Ladlewell change in the real app rather than only in vitest.
---

# Verify Ladlewell

Ladlewell is a SvelteKit app built with `@sveltejs/adapter-node`. The surface users touch is the **web UI** (desktop and phone). A REST API under `/api/*` (reference at `/api/docs`) is the secondary surface; the skill uses it to seed data and to read stored state back as proof. There is no CLI.

Everything lives in this directory:

| Path | What it is |
| --- | --- |
| `scripts/launch.sh` | Build if stale, start one instance on a free port with its own data dir, create the admin through `/setup`, seed one recipe |
| `scripts/doctor.sh` | Read-only health check of that instance |
| `scripts/drive.mjs` | Runs a journey file in Playwright with the seeded session and writes evidence |
| `scripts/stop.sh` | Stops the instance this run started and deletes its data; keeps evidence |
| `scripts/run-journeys.sh` | Runs journeys, each on its own fresh launch, and stops each instance |
| `journeys/*.mjs` | One green journey per mapped feature (start from these) |
| `features/` | The feature map: what to drive and what proves it. Read `features/README.md` first |

All commands below run from the repo root. Runs live in `.verify/<RUN_ID>/` (git-ignored); `.verify/latest` names the newest run, and every script uses it unless `RUN_ID` is set.

## Launch

```bash
.cursor/skills/verify-ladlewell/scripts/launch.sh
```

What it does:

1. `npm ci` if `node_modules` is missing (Node >= 22.13 is required: the app uses built-in `node:sqlite`).
2. `npm run build` when `build/index.js` is missing or anything under `src/`, `static/` or the configs is newer. Build output goes to `.verify/build.log`.
3. Picks a free port in 4300-4399 (never 3000 or 5173, where the user's own instance may run) and starts `node build` with:
   `LADLEWELL_DATA=.verify/<RUN_ID>/data`, `ORIGIN=http://127.0.0.1:<port>`, `HOST=127.0.0.1`, `LADLEWELL_NO_SCHEDULER=1` (no backups or webhooks fire), `BODY_SIZE_LIMIT=Infinity`.
4. Ready = `GET /` answers `303 -> /setup`. That only happens once the SQLite database has been opened and migrated, so the instance is usable, not just listening. Each readiness request times out after 5 s and the whole wait after 30 s, so a server that accepts connections but never answers fails the launch instead of hanging it (setup and seeding requests time out after 15 s, doctor's after 5 s).
5. Seeds through the real first-run path: POSTs the `/setup` form (the setup code from `server.log`, name `Verify Cook`, email `cook@verify.test`, user name `cook`, password `verify-pass-123`; this account is admin, household `home`), then `POST /api/recipes` with **Verify Tomato Soup** (slug `verify-tomato-soup`, serves 4, five parsed ingredients: olive oil, onion, tomatoes, chicken stock, salt; three steps, the first two with 5 and 20 minute timers, the last with none; tag `verify`).
6. Writes `.verify/<RUN_ID>/state.env` (PID and its start time, PORT, URL, DATA, cookie jar, Playwright storage state, git rev, build mtime; `state.json` holds the same for `drive.mjs`) and prints the RUN_ID and URL.

If anything fails after the server has started (not ready in 30 s, another process answering on the port, setup or seeding failing), launch stops that server before exiting non-zero.

`SEED=0` skips step 5 (use it to verify the first-run `/setup` page itself; doctor then prints `skip` for the session check and `drive.mjs` opens the browser signed out). `PORT=4321` pins the port. Several runs can be live at once: each has its own port, data dir and session; pass `RUN_ID=...` to address an older one.

Teardown is `scripts/stop.sh` (see Cleanup).

## Doctor

Run first, and again whenever anything looks off:

```bash
.cursor/skills/verify-ladlewell/scripts/doctor.sh
```

It checks, without changing anything: the PID is alive and is still the process launch started (same start time); that PID owns the port (via `lsof`); the app serves a page titled `… · Ladlewell`; the seeded session cookie gets `200` from `/api/lists` (skipped after `SEED=0`); git HEAD equals the rev at launch; `build/` is the same build this run loaded (another launch may have rebuilt it) and is newer than every build input (`src/`, `static/`, the Svelte/Vite configs, `package.json`, `package-lock.json`, uncommitted edits included); the database file exists in this run's data dir. Any `FAIL` line means stop and relaunch (`stop.sh` then `launch.sh`); do not drive a stale build, and never drive an instance this skill did not start.

## Drive

```bash
.cursor/skills/verify-ladlewell/scripts/drive.mjs .cursor/skills/verify-ladlewell/journeys/shopping-from-recipe.mjs
```

`drive.mjs` opens Chromium (headless; `HEADED=1` to watch) at 1280x900, `en-US`, already signed in as `cook`, with `baseURL` set so `page.goto('/plan')` works. A journey is an ES module:

```js
export default async ({ page, url, state, step, shot, aria, api, save, expect }) => {
  step('what the user does');                       // logged to journey.log
  await page.goto('/');
  await page.getByRole('link', { name: /Verify Tomato Soup/ }).first().click();
  await shot('recipe-page');                       // full-page PNG
  await aria('recipe-page');                       // ARIA snapshot (YAML)
  const stored = await api('/api/lists');          // GET through the same session
  save('lists', stored);                           // JSON evidence
  expect(stored.length === 1, 'one list exists');  // throws -> RESULT FAIL + failure.png
};
```

To run every journey (or some, by name), each against a fresh baseline instance:

```bash
.cursor/skills/verify-ladlewell/scripts/run-journeys.sh                       # all
.cursor/skills/verify-ladlewell/scripts/run-journeys.sh pantry cook-mode      # some
```

It prints `PASS|FAIL <journey>  evidence: <dir>` per journey (under `$VERIFY_ROOT` if set), saves doctor output as `evidence/doctor.txt`, prints the doctor or `RESULT` line on failure, and exits 1 if any failed. A full run takes about 30 seconds after the build.

Exit code of `drive.mjs` is 0 only when the journey printed `RESULT PASS`. Browser `console.error`, page errors and accepted `confirm()` dialogs are logged to `journey.log` (dialogs are auto-accepted, because delete/remove buttons in the app ask for confirmation).

Selector rules for this app:

- Use roles and accessible names. Inputs with a `list=` datalist (pantry `Location`) are `combobox`, not `textbox`. The app labels icon buttons well: `Add to favorites`, `More`, `Got onion`, `Put onion back`, `Remove onion`, `Previous step`, `Next step`, `Step 2`, `Leave cook mode`, `Random dinner for Mon`, `Use one rice`, `All lists`, `Recipes on this list` (region), `Add item` (textbox), `List name`.
- Text buttons are matched by their English label (`Add to list`, `Add to plan`, `Plan it`, `I made this`, `Log it`, `Save recipe`, `Sort it out`). The browser locale is pinned to `en-US` so labels stay English; the user's language is per account (Settings) and the seeded account has none set.
- Main nav links: `Recipes` (/), `Plan` (/plan), `Shopping` (/lists), `Pantry` (/pantry), `New recipe` (/r/new), `Timeline`, `Organize`, `Import`, `Settings`.
- Recipe pages are `/r/<slug>`, cook mode is `/r/<slug>/cook` (optional `?step=<n>`).
- Forms post with SvelteKit `use:enhance`: after a submit, wait for the resulting element (or `networkidle`), not a fixed sleep.

For a quick check without a browser (still the real server), reuse the cookie jar: `source .verify/$(cat .verify/latest)/state.env && curl -s -b "$COOKIES" "$URL/api/recipes/verify-tomato-soup"`.

## Evidence

Each drive writes to `.verify/<RUN_ID>/evidence/<journey>/`: numbered `NN-label.png`, `NN-label.aria.yml`, `NN-label.json`, `journey.log` (steps, PASS/FAIL lines, console errors, rev and URL) and `failure.png` on failure. `stop.sh` adds `server.log`.

Proof standards:

- Drive the real user path: click what a person clicks. Use `/api/*` to seed preconditions and to read results back, never to perform the action under test (unless the API itself is what is being verified).
- Capture the action and the resulting state: a shot before the action, a shot/ARIA snapshot after it.
- Verify the side effect from a second view: read it back with `api(...)` (for example `/api/lists/<id>`, `/api/mealplans?start=&end=`, `/api/pantry`, `/api/recipes/<slug>`) or reload the page. A toast or optimistic UI change alone is not proof: lists and ticks are optimistic and sync later.
- External systems: recipe import from a URL, webhooks, SMTP, OIDC/LDAP and AI providers reach the network. The container may not reach them; report such a journey as blocked with the error, do not mock it. `LADLEWELL_NO_SCHEDULER=1` keeps scheduled backups and the daily webhook off, it does not stop webhooks fired by actions you take.
- Report the RUN_ID, git rev (`journey.log` first line) and evidence path with every claim.

## Cleanup

```bash
.cursor/skills/verify-ladlewell/scripts/stop.sh            # latest run
RUN_ID=<id> .cursor/skills/verify-ladlewell/scripts/stop.sh # a specific run
```

Kills only the PID (and its process group) recorded in that run's `state.env`, and only while that PID still has the start time recorded at launch, never by process name. If the server will not die, stop exits 1 and keeps the state file so you can retry. Deletes the run's data dir, cookies, storage state and state file. Copies `server.log` into the evidence dir first (if the copy fails, the original stays where it was). **Evidence stays** in `.verify/<RUN_ID>/evidence/`; remove it by hand when no longer needed. Run `stop.sh` after every failed attempt too, so ports and processes are not stranded.

## Isolation notes

- Instances never share state: one data dir, port and session per run. The user's own `./data` and ports 3000/5173 are never touched.
- `npm run dev` (Vite, port 5173) is not used: it reads `./data` by default and hot-reloads mid-journey. If you must verify dev-only behavior, set `LADLEWELL_DATA` to a scratch dir yourself.
- Rebuilding (`launch.sh` after editing `src/`) rewrites `build/` under any running instance; stop older runs first, or doctor will flag them as stale.
