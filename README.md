<p align="center"><img src="docs/brand/logo-mark.svg" width="88" alt="Ladlewell logo: a ladle hanging from its hook, forming the L, with a bowl of ember-coloured broth" /></p>
<h1 align="center">Ladlewell</h1>
<p align="center"><em>Your recipes, kept well.</em><br/>A calm, self-hosted recipe keeper, cook-along timer, meal planner, shopping list and pantry.</p>

<p align="center">
  <img src="docs/screenshots/home.jpg" width="62%" alt="Recipe library with tonight's plan and the week ahead" />
  <img src="docs/screenshots/cook-phone.jpg" width="24%" alt="Cook mode on a phone: the plate inside a heat-coloured progress ring above a large countdown" />
</p>

## What it does

- **Recipes.** Import from any recipe website or a cooking video (YouTube, TikTok, Instagram: from its description, the recipe page it links to, or with AI what's said in it), paste text, HTML or JSON, read a PDF, write them by hand, read a cookbook page from a photo or ask AI for one (with an AI provider), or bring a whole library over (see below). Link sub-recipes with `[[Recipe name]]` (their ingredients go on the shopping list and into the cost, by how much of them is used), attach PDFs and scans, switch between metric and US units (temperatures and amounts inside the steps too), **scale** by servings, by a multiple, by how much of one ingredient you have or for another pan, duplicate, lock, and tag or delete many at once. Deleted recipes go to a **trash** for 30 days, so a delete can be undone, and each recipe keeps its last 20 versions (⋯ → **Edit history**), so a bad edit can be too. Ingredients are parsed into amount / unit / food, so recipes **scale** and **shop** properly. Sections, notes, nutrition, tools, tags and categories are all supported, and any ingredient can list **substitutes** (“or Greek yogurt”). Each recipe shows the **allergens** (the EU 14) and **diet** (vegan, vegetarian, pescatarian) its ingredient names point to, and the library filters by them (“vegetarian, without nuts”); a food's record can correct what its name suggests. Names are read in all 16 languages of the app; a recipe with an ingredient Ladlewell doesn't recognise says so and stays out of those filters until you fill in that food's record. Give foods a **price** and **nutrition** (typed from a label, or looked up at USDA FoodData Central) and every recipe shows an estimated **cost** per serving and, when it has none of its own, estimated nutrition. The **ingredient parser** page lets you fix amount / unit / food / note line by line (by rules or with AI) and pick exactly which ingredients each step uses.
- **Cook mode.** One step at a time on a full screen. The plate sits inside a progress ring, with a big countdown under it. Timers are picked up from the step text ("simmer for 20 minutes", "bake 1 1/2 hours"), several can run at once, and you get a chime, a vibration and a notification when one finishes, wherever in Ladlewell you are by then. It also highlights the ingredients the step uses, keeps the screen awake, and lets you move with swipes or the left and right arrow keys. It keeps the servings and units you picked on the recipe, the text gets larger with **Aa**, and with an AI provider you can **ask** about the recipe while you cook (“I’m out of eggs”).
- **Kitchen journal.** Log "I made this" with a photo and notes for next time. Ratings and favorites are per person.
- **Cookbooks.** Saved shelves (by category, tag, tool, time or favorites) in the sidebar that fill themselves as you add recipes. **Organize** renames and merges tags, categories, tools, foods and units everywhere at once, and keeps food and unit records: plurals, other names, abbreviations, fraction display, each food's aisle, “always on hand” and substitutes, with starter sets in English, German, Spanish, French, Italian, Dutch and Portuguese.
- **Meal plan.** A week view with breakfast through dessert. You can drag entries between days, add a note-only entry ("eating out"), or press "surprise me" to get a recipe you haven't cooked lately. **Rules** (e.g. Friday dinner → #pizza) steer the picks, a meal can **repeat** daily, weekly, every two weeks or monthly, **Fill the week** plans every empty dinner, and a private **calendar feed** puts the plan in your phone's calendar. **Copy last week** plans it again, and each planned meal has its own servings and note. Below the week you see what it costs to cook and its nutrition a day. Your household picks the day its weeks start on. **Shop for the week** builds the list in one tap.
- **Shopping lists.** Items are grouped by colour-coded aisles in each list's own store order (change an item's aisle and it's remembered, if you may manage foods and aisles; otherwise only that item changes), and ingredients merge across recipes. The list shows which recipes are on it, and taking one off removes only what it added. A recipe made with another one adds that one's ingredients, or you choose to buy it ready-made. Tap to edit, drag to reorder. Anything already in the pantry is skipped. The list keeps working offline (changes queue up and sync when you're back), and while it's open, what someone else ticks off or adds shows up within seconds. **Put away** moves checked items into the pantry.
- **Pantry.** Track locations, use-by dates and minimum stock, and send whatever is running low to your list with **Add to shopping list**. Recipes show what the pantry has, and “I made this” takes what you used off it. **What can I make?** ranks recipes by what you already have, those that use up what expires soon first.
- **Households.** Several households can share one server: recipes, cookbooks and foods are shared, while each household keeps its own meal plan, shopping lists, pantry, rules and webhooks. An admin can give a household a **separate recipe library** (Settings → Household), for a friend with their own account: it then sees only its own recipes and cookbooks, and no one else sees them. Accounts come by invite link (emailed if you set up SMTP), with **Forgot password** by email, **two-step sign-in** with an authenticator app (and recovery codes), sign-in with **OpenID Connect** (Authentik, Authelia, Keycloak, Google…) or **LDAP**, light and dark themes, ⌘K / `/` search, share links for single recipes, printing, PDF downloads of a recipe or a whole cookbook, and an export of your recipes, plan, lists, pantry and cookbooks (what it leaves out is [below](#coming-from-mealie)). It installs as an app (Settings → On this device), and recipes you've opened work offline, even with a weak signal in the shop.
- **Languages.** English, Deutsch, Español, Français, Italiano, Nederlands, Português, Polski, Čeština, Magyar, Svenska, Dansk, Norsk bokmål, Українська, 日本語 and 简体中文. Each person picks theirs in Settings, otherwise the browser's language is used. Adding a language is one JSON file in `src/lib/i18n/`; `node scripts/i18n.mjs --missing <code>` lists every key a new or incomplete one needs. PDFs can't show Japanese, Chinese and other scripts beyond Latin, Cyrillic and Greek: they use English labels for those languages and leave out such letters, which the page says before you download one.
- **On your phone.** Add it to your iPhone or Android home screen and it opens full-screen like an app, with your own logo as the icon if you upload one (Settings → Site). On Android it also shows up in the **Share** menu: share a recipe page to Ladlewell and it's imported. On iPhone or a computer, the bookmarklet in Settings does the same.
- **Admin.** Your own logo, scheduled full backups with restore, webhooks (daily meal plan and events), API tokens with a REST API (reference at `/api/docs`), an OpenAI-compatible AI provider (OpenAI, OpenRouter or a local Ollama), and a maintenance page.

## Coming from Mealie

Mealie is the priority import and is tested against the real data shapes, both camelCase API responses and snake_case backup rows, for Mealie v1 to v3 (including the redesign fork's pantry):

| Source | What comes over |
| --- | --- |
| **Live Mealie server** (URL + API token) | Recipes, photos, sections, parsed ingredients (units and foods), steps (step durations become timers), notes, nutrition, tags, categories, tools, **your** ratings and favorites, timeline "made it" events, comments, meal plans, shopping lists, pantry |
| **Mealie admin backup** (`mealie_*.zip`) | The same as above, offline. Ratings come from the Mealie user whose email matches yours. |
| **Mealie recipe export** zip or single `.json` | Recipes and photos |

Unparsed Mealie ingredients (amounts switched off) are re-parsed, so scaling works afterwards. Re-running an import is safe: you choose whether existing recipes are skipped, updated or duplicated. Pantry items and planned meals that are already here stay as they are, and a shopping list with the same name only gets the items it doesn't have.

Try it without your real server: `npm run demo:mealie` writes `mealie_demo_backup.zip`, which you can import from **Import → From a file**.

**Other apps:** Paprika (`.paprikarecipes`), Tandoor, Mela (`.melarecipes`), Cookmate (`.mcb`), Cooklang (`.cook`), MealMaster (`.mmf`), Nextcloud Cookbook, Chowdown, Copy Me That, Recipe Keeper, My Recipe Box, Cook'n, Plan to Eat / CSV, schema.org JSON, and Ladlewell's own export.

**Moving between Ladlewell servers:** Settings → Your data → **Export recipes** makes a zip the Import page reads. It brings recipes with photos and attachments, your ratings and favorites, kitchen journals (other people's entries come without their account), the meal plan, shopping lists, pantry and cookbooks. It leaves out recipes in the trash with their journals, attachments and planned meals (restore them first to bring them), food, unit and aisle records, meal plan rules, share links, other people's ratings, and which recipe a list item came from, and recipes' edit history. Update the new server first: an older version reads only the parts it knows. To keep everything, accounts included, an admin can make a [backup](#run-it) under Settings → Backups and restore it on the new server.

What Ladlewell does and doesn't do compared with the Mealie fork is tracked in [PARITY.md](PARITY.md).

## Run it

With Docker, using the published image (linux/amd64 and linux/arm64):

```bash
curl -O https://raw.githubusercontent.com/TheShield2594/ladlewell/main/docker-compose.yml
docker compose up -d
```

or without Compose:

```bash
docker run -d --name ladlewell --restart unless-stopped -p 3000:3000 \
  -e ORIGIN=http://localhost:3000 -e TZ=Europe/Berlin -v ladlewell-data:/data \
  ghcr.io/theshield2594/ladlewell:latest
```

Open http://localhost:3000 and create the first account. It asks for a setup code, so that nobody else can claim the server first: Ladlewell writes it to its log when it starts without accounts (`docker logs ladlewell`), and each start makes a new one. If you serve it from a different address, set `ORIGIN` in `docker-compose.yml` to that address. Set `TZ` to your own time zone, or "today" on the plan and the hour daily webhooks go out follow UTC. Data (a SQLite database and photos) lives in the `/data` volume. Photos are kept as you uploaded them; pages and PDFs use smaller versions, made the first time they're needed and kept in `/data/image-sizes`.

The image has no npm, yarn or corepack in it, only Node and the app.

### Develop

Needs Node 22.13 or newer. It uses the built-in `node:sqlite`; the only native dependency is [sharp](https://sharp.pixelplumbing.com), which resizes photos and installs ready-built. Where it can't run, photos are served full size.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit and route tests
npm run check      # type-check
```

| Env var | Default | |
| --- | --- | --- |
| `LADLEWELL_DATA` | `./data` | Where the database, photos and their smaller versions live |
| `ORIGIN` | | Public URL, needed behind a proxy or on another host/port, and for “Forgot password?” emails: without it none are sent, as the link’s address would be the visitor’s word |
| `PORT` | `3000` | |
| `TZ` | `UTC` in Docker | Your time zone, e.g. `America/New_York`: when "today" starts on the home page and the plan, and what time daily webhooks go out |
| `BODY_SIZE_LIMIT` | `Infinity` in Docker | Max upload size for signed-in people, which large Mealie backups need. Import takes up to 4 GB; other requests are capped at 250 MB, and at 1 MB for anyone not signed in |
| `FRAME_ANCESTORS` | `'self'` | Other sites that may show Ladlewell in a frame, such as a dashboard: `'self' https://home.example.com` |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_VISION_MODEL` | | Optional AI provider, listed first in Settings → AI (more can be added there, each with its own headers, parameters and timeout) |
| `YOUTUBE_API_KEY` | | Optional YouTube Data API key, for video imports when YouTube won't show its pages to your server |
| `USDA_API_KEY` | `DEMO_KEY` | Key for **Look up nutrition** in Organize → Foods (free from api.data.gov; the demo key allows only a few lookups an hour) |
| `LADLEWELL_BLOCK_PRIVATE_NETWORKS` | | Set to `true` to stop webhooks, recipe actions and downloads (web recipes, photos, the Mealie import) reaching home-network addresses (10.x, 192.168.x…). Localhost and loopback, link-local and cloud-metadata addresses are always refused (the server's own LAN address is a home-network address), except that an admin's Mealie import may use localhost while this is off. The Mealie import and the scraper debug page (both for members only) and links in video descriptions never reach home-network addresses |
| `LADLEWELL_NO_SCHEDULER` | | Set to turn off scheduled backups, daily webhooks and the clearing of old trash, sign-ins and recipe versions (e.g. on a second instance) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY` (`starttls`, `tls` or `none`), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | | Outgoing email; overrides Settings → Site → Email |

#### Single sign-on

These use the same names as Mealie's, so an existing Mealie setup can be copied over.

| Env var | Default | |
| --- | --- | --- |
| `OIDC_AUTH_ENABLED` | on when a configuration URL is set | |
| `OIDC_CONFIGURATION_URL` (or `OIDC_ISSUER`) | | e.g. `https://auth.example.com/application/o/ladlewell/.well-known/openid-configuration` |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | | Redirect URI to register: `<your address>/auth/oidc/callback` |
| `OIDC_PROVIDER_NAME` | `OAuth` | Button text: “Sign in with …” |
| `OIDC_SIGNUP_ENABLED` | `true` | Make accounts for new people on first sign-in |
| `OIDC_USER_GROUP`, `OIDC_ADMIN_GROUP` | | Only let a group in / make a group admins |
| `OIDC_GROUPS_CLAIM`, `OIDC_USER_CLAIM`, `OIDC_NAME_CLAIM` | `groups`, `email`, `name` | |
| `OIDC_AUTO_REDIRECT` | `false` | Skip the sign-in page (add `?direct=1` to reach it) |
| `OIDC_REQUIRES_EMAIL_VERIFICATION` | `true` | Match an existing account by email only when the provider says it checked the address (`email_verified`). Turn it off for a provider that leaves this out and doesn't let people choose their own address |
| `OIDC_SCOPES_OVERRIDE` | `openid profile email` (+`groups`) | |
| `SSO_SESSION_DAYS` | `14` | Days until someone who signed in with OIDC is sent to the provider again, which is when leaving a group there takes effect here. Their API tokens pause after as long, until they sign in there again |
| `LDAP_AUTH_ENABLED`, `LDAP_SERVER_URL`, `LDAP_BASE_DN` | | e.g. `ldaps://ldap.example.com`, `ou=people,dc=example,dc=com` |
| `LDAP_QUERY_BIND`, `LDAP_QUERY_PASSWORD` | | Account used to look people up |
| `LDAP_USER_FILTER`, `LDAP_ADMIN_FILTER` | | e.g. `(memberOf=cn=ladlewell,ou=groups,dc=example,dc=com)` |
| `LDAP_ID_ATTRIBUTE`, `LDAP_MAIL_ATTRIBUTE`, `LDAP_NAME_ATTRIBUTE` | `uid`, `mail`, `name` | |
| `LDAP_ENABLE_STARTTLS`, `LDAP_TLS_INSECURE`, `LDAP_TLS_CACERTFILE` | | |

People the directory no longer lets in are signed out within the hour. While a provider is set up, accounts linked to it sign in there and not with a password here (admins may do both). An LDAP or proxy account isn’t matched to an admin’s account by its email unless the provider says it’s an admin.

Existing accounts are matched by email, so people keep their ratings and favorites when you switch them to single sign-on. From then on the account opens only that way: its password, API tokens and other sessions end, because nobody checked who first made it with that address. Admins keep their password, for when the provider is down.

#### Reverse proxy sign-in

If a proxy in front of Ladlewell already signs people in (Authelia, Authentik's proxy outpost, oauth2-proxy…), Ladlewell can trust the user header it sets. The header is only believed on connections that come straight from an address in `REVERSE_PROXY_TRUSTED_PROXIES`; from anywhere else it is ignored. Accounts are made or linked (by email) as with OpenID Connect. Signing in happens on any page; `/auth/reverse-proxy?next=/plan` does it explicitly.

| Env var | Default | |
| --- | --- | --- |
| `REVERSE_PROXY_TRUSTED_PROXIES` | | Required. The proxy's addresses or ranges, comma-separated, e.g. `172.18.0.0/16, 10.0.0.5` |
| `REVERSE_PROXY_AUTH_ENABLED` | on when trusted proxies are set | |
| `REVERSE_PROXY_USER_HEADER` | `Remote-User` | The user name; also the email if it looks like one |
| `REVERSE_PROXY_EMAIL_HEADER`, `REVERSE_PROXY_NAME_HEADER`, `REVERSE_PROXY_GROUPS_HEADER` | `Remote-Email`, `Remote-Name`, `Remote-Groups` | Groups are comma-separated |
| `REVERSE_PROXY_USER_GROUP`, `REVERSE_PROXY_ADMIN_GROUP` | | Only let a group in / make a group admins |
| `REVERSE_PROXY_SIGNUP_ENABLED` | `true` | Make accounts for new people on first sign-in |
| `REVERSE_PROXY_LOGOUT_URL` | | Where **Sign out** goes, e.g. your proxy's own logout page (otherwise its header signs you straight back in) |

Make sure the proxy removes these headers from what clients send, and that nothing but the proxy can reach Ladlewell from a trusted address.

To upgrade, `docker compose pull && docker compose up -d`; the database is migrated on start. Before that, a copy of it as it was goes to `/data/backups/ladlewell-before-upgrade-from-<number>.db` (the last three are kept, so there has to be room for one more). An older version refuses to open a database a newer one has changed. To go back, stop Ladlewell, delete `ladlewell.db-wal` and `ladlewell.db-shm`, put that copy in place of `/data/ladlewell.db`, and start the older version; what was changed since the upgrade is lost. Releases and their notes are on the [Releases page](https://github.com/TheShield2594/ladlewell/releases).

`/healthz` answers `ok` while the server and its database are up; the Docker image's health check uses it.

Backups go to `/data/backups`. They hold the original photos, not the smaller versions, which are made again when needed. **Restore** in Settings → Backups is applied when Ladlewell next starts; with Docker's `restart: unless-stopped` the **Restart now** button does that for you. The backup is checked when you upload it and unpacked beside your data before anything is replaced, so there has to be room for both. After a restore everyone signs in again, and API tokens and invite links have to be made again. One that can't be applied changes nothing: it's set aside as `/data/restore-failed.zip`, and Settings → Backups says why.

When a scheduled backup or another background job fails, the others still run, and Settings → Maintenance shows what went wrong until it works again.

## Design

The palette is ink `#111010`, cream `#FFFAEF` and blush `#F5E2D4`, with a single ember accent for heat and progress. Headings and recipe text use Playfair Display, the display numerals (the cook-mode clock, step numbers) use Italiana, and UI labels use Inter. The logo is a ladle whose bowl is a full circle. That circle comes back as the plate in cook mode and as the timer ring around it. Early concepts are in `docs/brand/`.

## Stack

SvelteKit 2 + Svelte 5, Node's built-in SQLite, no ORM, sharp for resizing photos, and fflate for archives. It ships as one small Node server.

See [PARITY.md](PARITY.md) for how this compares, feature by feature, with the Mealie fork it replaces.

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to set up, test and propose a change, and [SECURITY.md](SECURITY.md) for reporting a security problem.

Ladlewell is free software under the [GNU Affero General Public License](LICENSE), version 3 or later. If you run a changed version for other people, offer them its source.
