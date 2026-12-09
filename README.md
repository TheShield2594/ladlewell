<p align="center"><img src="docs/brand/logo-mark.svg" width="88" alt="Ladlewell logo: a ladle whose bowl is a circle" /></p>
<h1 align="center">Ladlewell</h1>
<p align="center"><em>Your recipes, kept well.</em><br/>A calm, self-hosted recipe keeper, cook-along timer, meal planner, shopping list and pantry.</p>

<p align="center">
  <img src="docs/screenshots/home.jpg" width="62%" alt="Recipe library with tonight's plan and the week ahead" />
  <img src="docs/screenshots/cook-phone.jpg" width="24%" alt="Cook mode on a phone: the plate inside a heat-coloured progress ring above a large countdown" />
</p>

## What it does

- **Recipes.** Import from any recipe website, paste text, HTML or JSON, write them by hand, read a cookbook page from a photo or ask AI for one (with an AI provider), or bring a whole library over (see below). Link sub-recipes with `[[Recipe name]]`, attach PDFs and scans, switch between metric and US units, duplicate, lock, and tag or delete many at once. Ingredients are parsed into amount / unit / food, so recipes **scale** and **shop** properly. Sections, notes, nutrition, tools, tags and categories are all supported.
- **Cook mode.** One step at a time on a full screen. The plate sits inside a progress ring, with a big countdown under it. Timers are picked up from the step text ("simmer for 20 minutes"), several can run at once, and you get a chime, a vibration and a notification when one finishes. It also highlights the ingredients the step uses, keeps the screen awake, and lets you move with swipes or the arrow keys.
- **Kitchen journal.** Log "I made this" with a photo and notes for next time. Ratings and favorites are per person.
- **Cookbooks.** Saved shelves (by category, tag, tool, time or favorites) in the sidebar that fill themselves as you add recipes. **Organize** renames and merges tags, categories, tools, foods and units everywhere at once.
- **Meal plan.** A week view with breakfast through dessert. You can drag entries between days, add a note-only entry ("eating out"), or press "surprise me" to get a recipe you haven't cooked lately. **Rules** (e.g. Friday dinner → #pizza) steer the picks, **Fill the week** plans every empty dinner, and a private **calendar feed** puts the plan in your phone's calendar. **Shop for the week** builds the list in one tap.
- **Shopping lists.** Items are grouped by aisle (change one and it's remembered), and ingredients merge across recipes. Tap to edit, drag to reorder. Anything already in the pantry is skipped. The list keeps working offline (changes queue up and sync when you're back). **Put away** moves checked items into the pantry.
- **Pantry.** Track locations, use-by dates and minimum stock, and send whatever is running low to your list with **Restock**. **What can I make?** ranks recipes by what you already have.
- **Household.** Multiple accounts with invite links and reset links, light and dark themes, ⌘K / `/` search, share links for single recipes, printing, and a full export. Recipes you've opened work offline.
- **Admin.** Scheduled full backups with restore, webhooks (daily meal plan and events), API tokens with a REST API (reference at `/api/docs`), an OpenAI-compatible AI provider (OpenAI, OpenRouter or a local Ollama), and a maintenance page.

## Coming from Mealie

Mealie is the priority import and is tested against the real data shapes, both camelCase API responses and snake_case backup rows, for Mealie v1 to v3 (including the redesign fork's pantry):

| Source | What comes over |
| --- | --- |
| **Live Mealie server** (URL + API token) | Recipes, photos, sections, parsed ingredients (units and foods), steps (step durations become timers), notes, nutrition, tags, categories, tools, **your** ratings and favorites, timeline "made it" events, comments, meal plans, shopping lists, pantry |
| **Mealie admin backup** (`mealie_*.zip`) | The same as above, offline. Ratings come from the Mealie user whose email matches yours. |
| **Mealie recipe export** zip or single `.json` | Recipes and photos |

Unparsed Mealie ingredients (amounts switched off) are re-parsed, so scaling works afterwards. Re-running an import is safe: you choose whether existing recipes are skipped, updated or duplicated.

Try it without your real server: `npm run demo:mealie` writes `mealie_demo_backup.zip`, which you can import from **Import → From a file**.

**Other apps:** Paprika (`.paprikarecipes`), Tandoor, Nextcloud Cookbook, Chowdown, Copy Me That, Recipe Keeper, My Recipe Box, Cook'n, Plan to Eat / CSV, schema.org JSON, and Ladlewell's own export.

What Ladlewell does and doesn't do compared with the Mealie fork is tracked in [PARITY.md](PARITY.md).

## Run it

```bash
docker compose up -d
```

Open http://localhost:3000 and create the first account. If you serve it from a different address, set `ORIGIN` in `docker-compose.yml` to that address. Data (a SQLite database and photos) lives in the `/data` volume.

### Develop

Needs Node 22.13 or newer. It uses the built-in `node:sqlite`, so there are no native dependencies.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # importer and parser tests
npm run check      # type-check
```

| Env var | Default | |
| --- | --- | --- |
| `LADLEWELL_DATA` | `./data` | Where the database and images live |
| `ORIGIN` | | Public URL, needed behind a proxy or on another host/port |
| `PORT` | `3000` | |
| `BODY_SIZE_LIMIT` | `Infinity` in Docker | Max upload size, which large Mealie backups need |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_VISION_MODEL` | | Optional AI provider; overrides Settings → AI |
| `LADLEWELL_NO_SCHEDULER` | | Set to turn off scheduled backups and daily webhooks (e.g. on a second instance) |

Backups go to `/data/backups`. **Restore** in Settings → Backups is applied when Ladlewell next starts; with Docker's `restart: unless-stopped` the **Restart now** button does that for you.

## Design

The palette is ink `#000000`, cream `#FFFAEF` and blush `#F5E2D4`, with a single ember accent for heat and progress. Headings and recipe text use Playfair Display, the display numerals (the cook-mode clock, step numbers) use Italiana, and UI labels use Inter. The logo is a ladle whose bowl is a full circle. That circle comes back as the plate in cook mode and as the timer ring around it. Early concepts are in `docs/brand/`.

## Stack

SvelteKit 2 + Svelte 5, Node's built-in SQLite, no ORM, and fflate for archives. It ships as one small Node server.

See [PARITY.md](PARITY.md) for how this compares, feature by feature, with the Mealie fork it replaces.
