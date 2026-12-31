# Feature parity with the Mealie redesign fork

The goal is 1:1 with [TheShield2594/mealie](https://github.com/TheShield2594/mealie), which is upstream Mealie v3.31 plus the redesign, pantry and offline-queue work. This file tracks every fork feature and where Ladlewell stands, so nothing gets lost in the move.

✅ done · 🟡 partly there (the note says what's missing) · ⬜ not started

## Recipes

| Fork feature | Status | Notes |
| --- | --- | --- |
| Create from URL (schema.org / JSON-LD scraper) | ✅ | Handles `@graph`, HowToSection, microdata fallback, and duplicate-URL warnings |
| Import from videos | ✅ | Not in the fork. YouTube (watch, youtu.be, Shorts), TikTok and Instagram links, in the link box, bulk import, the share menu and the API: the recipe comes from the description, a recipe page it links to, or (with AI) the title, description and captions. `YOUTUBE_API_KEY` is optional, for servers YouTube turns away |
| Bulk URL import | ✅ | Runs in the background with a progress page; up to 500 links at a time |
| Create manually | ✅ | Text-first editor: one ingredient per line, `## Section` headers, live parse preview |
| Create from pasted text / HTML | ✅ | Plain text, a page's HTML source, or schema.org JSON. "Tidy with AI" when a provider is set |
| Create from a PDF | ✅ | Not in the fork. Paste tab: reads the PDF's text (up to 12 pages) into the editor, tidied with AI if you like. A scanned page has no text, so it points to the photo tab |
| Create from image (OCR / AI) | ✅ | Up to six photos per recipe, read by your AI provider's vision model |
| Create with AI | ✅ | "Ask AI" tab; results are tagged *ai* |
| Scraper debug page | ✅ | `/r/new/debug`: JSON-LD blocks, microdata, and what Ladlewell read |
| Recipe zip import | ✅ | Mealie export zip |
| Edit recipe | ✅ | The last 20 versions are kept (not in the fork): ⋯ → **Edit history** shows what each edit replaced and restores it, photo included. Settings, attachments and bulk changes aren't part of it |
| Duplicate recipe | ✅ | Opens the copy in the editor |
| Delete recipe | ✅ | Goes to a trash for 30 days (Undo right after, Restore or delete for good from **Trash**); the API's `DELETE` does the same, `?permanent=true` skips it |
| Photo upload / replace | ✅ | Upload, or fetched from the source page |
| Recipe assets (attachments) | ✅ | Up to 50 MB each; PDFs, images and video open in the browser, everything else downloads |
| Ingredient sections | ✅ | |
| Parsed ingredients (qty / unit / food / note) | ✅ | Rule-based parser. Mealie's parsed data is kept as-is |
| Ingredient parser page (NLP / brute / AI) | ✅ | ⋯ → Parse & link ingredients: edit amount / unit / food / note per line, re-parse a line or all by rules, or parse with AI. Lines without a food are highlighted |
| Foods / units / labels management | ✅ | Organize → Foods & aisles / Units / Aisles: rename or merge everywhere at once. Foods have a plural, other names, an aisle, “always on hand” and substitutes; units have a plural, an abbreviation (shown or not), other names and fraction or decimal display; aisles have colours. Plurals, other names and abbreviations are read as the record when parsing and when merging list items. **Add defaults** seeds common foods, units and aisles in each supported language |
| Recipe cost and estimated nutrition | ✅ | Not in the fork. Food records hold a price (amount for a quantity and unit, in the currency set in Settings → Site), nutrition per 100 g (by hand or from USDA FoodData Central), the weight of one piece and of 1 ml; recipe pages show cost per serving and in all, and estimated nutrition when the recipe has none, with how many ingredients each covers |
| Allergens and diets | ✅ | Not in the fork. Worked out from ingredient names (in all 16 languages of the app; recipes with unrecognised foods are left out of the filters) and food records (Organize → Foods: diet, allergens by hand); shown on each recipe and filterable in the library and API (`diet=`, `without=`). Labelled as a guide, not a label |
| Unit conversion / standard units | ✅ | As written / Metric / US switch on every recipe, remembered per device. Also converts temperatures, amounts and tin sizes written inside the steps (English and symbols) |
| Referenced sub-recipes | ✅ | Write `[[Recipe name]]` in an ingredient line. Mealie, Chowdown and Cook'n references link up on import; recipes show "Used in". Shopping lists and cost and nutrition estimates take the sub-recipe's ingredients for the share used: from its yield, or as set on the ingredients page, or else one whole batch, which is said |
| Ingredient ↔ step linking | ✅ | Pick each step's ingredients on the parser page (or guess from the text). They show under the step and in cook mode, survive edits, and come over from Mealie's `ingredientReferences` |
| Servings scaler | ✅ | Stepper on the recipe page, or **Scale…**: a multiple, how much of one ingredient you have, or another pan's size. Works without a serving count too. Carried to cook mode, plan and shopping list |
| Round ingredient checkboxes | ✅ | |
| Step timers from text | ✅ | Compound durations ("1 hour 30 minutes") and ranges |
| Notes | ✅ | |
| Nutrition | ✅ | |
| Ask about a recipe (AI) | ✅ | Not in the fork. On the recipe and in cook mode when a provider is set; it's given the recipe at the amounts on screen and the step you're on |
| Tools | ✅ | |
| Ratings (per user) | ✅ | |
| Favorites (per user) | ✅ | Favorites filter on home |
| Timeline / "I made this" | ✅ | Kitchen journal on each recipe, last-made date shown, and a household-wide **Timeline** page filtered by kind, person, words and dates. Choose the day when logging "I made this"; authors and admins can edit an entry's text and date, or delete it |
| Timeline photos | ✅ | Add a photo when you log "I made this" |
| Comments | ✅ | Merged into the journal |
| Public share link | ✅ | Revocable |
| Print | ✅ | Print stylesheet, or **Download PDF** (⋯ menu) |
| Export single recipe | ✅ | schema.org JSON-LD |
| Recipe settings (public/locked/disable amounts) | ✅ | Public (the share link), show attachments, landscape view, turn off notes and comments, don't scale amounts, hide nutrition, locked. Each household sets the defaults new recipes start with, and can keep other households from editing its recipes (Settings → Household). Library select mode: **Change settings** on many at once. Mealie's settings come over on import |
| Recipe actions (custom links) | ✅ | Settings → Site, with `{name}`, `{slug}`, `{id}`, `{url}` placeholders. Each opens a link or sends the recipe as JSON (see below) |
| Bulk actions (tag / categorise / delete / export many) | ✅ | Select on the library: add a tag, category or tool, remove a tag, favorite, add to list, change settings, export, delete. Categories and tools can't be removed in bulk, only one recipe at a time or from every recipe in Organize |

## Cook mode (fork redesign)

| Fork feature | Status | Notes |
| --- | --- | --- |
| Full-window, one step at a time | ✅ | |
| Highlights the step's ingredients | ✅ | |
| Working countdown timers | ✅ | Several at once, +1 min, chime, vibration, notification; they go on outside cook mode |
| Step list and ingredients panel | ✅ | Drawer |
| Left and right arrow keys / swipe | ✅ | Space toggles the timer |
| Screen stays awake | ✅ | Wake Lock API |
| Scaled amounts, units, text size | ✅ | Not in the fork. Uses the servings and units picked on the recipe; **Aa** changes the text size |
| Custom timer | ✅ | Wheel picker sheet |

## Organisers

| Fork feature | Status | Notes |
| --- | --- | --- |
| Categories, tags, tools on recipes | ✅ | |
| Filter by category / tag | ✅ | Chips on home |
| Organiser management pages (rename / merge / delete) | ✅ | Organize page |
| Cookbooks | ✅ | Saved filters (categories, tags, tools, any/all, favorites, max time, words) listed in the sidebar |
| Recipe finder | ✅ | "What can I make?" uses the pantry plus extra ingredients you type, and the tools your household has: recipes needing others come last (or are hidden), with the missing ingredients and tools shown. Recipes that use up what the pantry has to use soon come first |
| Search (⌘K or Ctrl+K) | ✅ | Name, description, ingredients, tags. When nothing matches, close spellings (“zuchini”), missing accents and words in another order are tried |
| Filter by nutrition | ✅ | Not in the fork. Per serving, from the recipe or its estimate when that covers at least 80% of the ingredients |
| Sorting (newest, recently edited, last made, A–Z, rating, quickest, random) | ✅ | Random keeps its order across “Show more” |

## Meal planner

| Fork feature | Status | Notes |
| --- | --- | --- |
| Week view | ✅ | Starts on the day the household picks (Settings → Household), Monday by default |
| Change a planned meal | ✅ | Its meal, servings and note, besides moving it |
| Copy last week | ✅ | Not in the fork. Leaves out what is already planned |
| Cost and nutrition of the week | ✅ | Not in the fork. What cooking it costs, and nutrition a day for a serving of each meal, with how many meals each covers |
| Entry types (breakfast … dessert, drink) | ✅ | |
| Note-only entries | ✅ | |
| Random recipe | ✅ | Avoids recent meals; matches a category named after the meal when there is one |
| Meal-plan rules | ✅ | Day and/or meal → categories or tags; used by shuffle and "Fill the week" |
| Drag to move | ✅ | |
| Repeating meals | ✅ | Not in the fork. Daily, weekly, every two weeks or monthly until a day you pick (a year at most); each can be moved or removed alone, or removed with all later ones |
| Add the week to a shopping list | ✅ | Skips pantry items. Sub-recipes can be bought ready-made instead |
| "Tonight" and "This week" on home | ✅ | |
| iCal feed | ✅ | Private link in Settings |

## Shopping lists

| Fork feature | Status | Notes |
| --- | --- | --- |
| Multiple lists | ✅ | |
| Add a recipe's ingredients, merging duplicates | ✅ | Plurals and other names of a food merge too |
| Recipes on a list, remove one | ✅ | The list shows the recipes added to it (with scale); taking one off subtracts only what it added |
| Recipe reference on items | ✅ | |
| Sections / labels | ✅ | Guessed automatically; change an item's aisle and optionally remember it for that food (needs permission to manage data). Each list has its own **store order** (drag the aisles, or use the arrows), and aisles show their colour |
| Check off, clear checked | ✅ | |
| Offline queue | ✅ | localStorage queue, replayed in order, idempotent |
| Live while open | ✅ | Not in the fork. An open list asks every few seconds whether anything changed, and never overwrites what you're editing or haven't sent yet |
| Edit item inline | ✅ | Tap an item; works offline through the queue |
| Reorder items | ✅ | Drag on desktop, arrows while editing on phones |
| Move checked items to the pantry | ✅ | "Put away" |

## Pantry (fork feature)

| Fork feature | Status | Notes |
| --- | --- | --- |
| Items with quantity, unit, location, use-by date, note | ✅ | |
| Minimum quantity and restock | ✅ | "Add to shopping list" |
| Use a recipe's ingredients when you cook it | ✅ | The recipe marks what the pantry has; “I made this” offers to take the amounts used (scaled to your servings, converted between weights or volumes, editable) off the pantry. API: `GET /api/pantry/usage/{slug}`, `POST /api/pantry/use` |
| Add from shopping list | ✅ | |
| Expiry highlighting | ✅ | |

## Users, households, admin

| Fork feature | Status | Notes |
| --- | --- | --- |
| Multiple users | ✅ | The admin creates accounts with a temporary password |
| First-run setup | ✅ | The first account, an admin's, takes the setup code from the server's log |
| Invite links / self-registration | ✅ | Invite links (uses, admin or not, 7 days); open sign-up switch in Settings → Site |
| Password reset by email | ✅ | Built-in SMTP (STARTTLS / TLS / plain, AUTH PLAIN or LOGIN) set in Settings → Site or `SMTP_*`. “Forgot password?” emails a 2-hour link; admins can email reset links and invites |
| API tokens | ✅ | Settings → API tokens; `Authorization: Bearer`. A new password ends them, and so do **Sign out others** and a restore |
| Groups and households (multi-tenant) | ✅ | Households share recipes, cookbooks and foods; each has its own meal plan, lists, pantry, rules, webhooks and invites. Admins add, rename and delete households and move people between them. A household can also keep a **separate recipe library** (admins only, Settings → Household): its recipes and cookbooks are its own, it doesn't see anyone else's, and renaming, merging or deleting tags, foods, units and aisles in Organize leaves other libraries' recipes, lists and pantries alone (admins: changes everywhere). The records behind foods, units and aisles (plurals, allergens, prices…) are one set for the server, so while any library is separate only admins change them. Deleting the household takes its recipes and cookbooks with it (Mealie's separate “groups” level is folded into the server: one recipe library per server) |
| OIDC / LDAP / reverse proxy | ✅ | Mealie's env var names. OIDC: PKCE + nonce, ID tokens checked against the provider's keys, user and admin groups, auto-redirect, sign-up on first login. LDAP: query bind, user filter, admin filter, StartTLS / LDAPS. Existing accounts are matched by email (OIDC: one the provider has verified), and then open only through the provider, except admins'. A trusted reverse proxy's user header can sign people in too |
| Backups | ✅ | Full backups (database + photos + attachments) on a schedule, keep N, download, restore on restart (checked first; the data stays as it was when it can't be applied). The database is also copied before each upgrade |
| Webhooks / notifiers | ✅ | Daily meal-plan post plus events (recipe added/edited/deleted/made, meal planned, list changed, import finished). Generic JSON POST, no Apprise URLs |
| AI providers | ✅ | Any number of OpenAI-compatible APIs (OpenAI, OpenRouter, Ollama…), in Settings or env vars, chosen per task |
| Admin maintenance / debug pages | ✅ | Storage, clean unused files and tags, compact, sign out others, import log, background jobs that failed |
| Site settings / custom logo | ✅ | Site name, sign-up, email, and a custom logo that also becomes the browser icon and the iPhone / Android home-screen icon |

## App

| Fork feature | Status | Notes |
| --- | --- | --- |
| Light and dark themes | ✅ | Auto, light or dark, with no flash on load |
| Sidebar on desktop, compact bar on phones | ✅ | Plus a bottom tab bar on phones |
| Installable PWA | ✅ | Share target: on Android, sharing a page or text to Ladlewell imports it (a bookmarklet in Settings does the same elsewhere). Service worker: recipes you've opened work offline (the saved copy shows after 4 s on a weak signal), an offline page lists what this device can open, and everything is cleared on sign-out. Install button and storage in Settings → On this device; localized manifest with screenshots and shortcuts; new versions load on the next page change. PNG home-screen icons and full-screen mode on iPhone (apple-touch-icon, web-app meta, safe areas) |
| Translations (35+ languages) | 🟡 | 16 languages: English, Deutsch, Español, Français, Italiano, Nederlands, Português, Polski, Čeština, Magyar, Svenska, Dansk, Norsk bokmål, Українська, 日本語, 简体中文; per-person choice or the browser's language. Fewer than Mealie's 35+; more can be added as one JSON file each (`node scripts/i18n.mjs --missing <code>` lists the keys) |
| Full REST API | 🟡 | Create, read, change and delete recipes, planned meals, shopping lists and their items (from recipes too), pantry items, journal entries and cookbooks; take amounts off the pantry; read ratings and favorites, and set your own rating and favorites; profile pictures, AI providers and prompts, export, import progress. Reference at `/api/docs`. Only in the app: meal-plan rules, Organize, starting a file import, and most settings |

## Importers

| Source | Status |
| --- | --- |
| Mealie (live API, backup, recipe export, JSON) | ✅ |
| Paprika | ✅ |
| Tandoor | ✅ |
| Mela, Cookmate, Cooklang, MealMaster | ✅ |
| Nextcloud Cookbook | ✅ |
| Plan to Eat / CSV | ✅ |
| schema.org JSON | ✅ |
| Chowdown, Copy Me That, Recipe Keeper, My Recipe Box, Cook'n | ✅ |

## Gaps found in a code audit against the fork

An audit of the fork's own pages and API routers (not this file) found these, roughly in order of how much a home user would notice:

| Fork feature | Status | Notes |
| --- | --- | --- |
| Use a recipe's ingredients from the pantry when you cook it | ✅ | “I made this” lists the pantry items the recipe uses with editable amounts, and deducts the ticked ones |
| Remove a recipe from a shopping list | ✅ | Lists keep their recipes and scale, and how much of each item each recipe added |
| Ingredient substitutions (per line and per food) | ✅ | Per line on the ingredient parser page, per food in Organize → Foods. Shown on the recipe page and in cook mode; imported from Mealie (API and backups) |
| Advanced search (several tags/categories/tools/foods, AND/OR) | ✅ | **Filters** on the library: several categories, tags, tools and ingredients, each matching any or all, plus favorites and seven sorts (recently edited, last made, random…). Everything lives in the URL, so a search can be bookmarked or shared; `GET /api/recipes` takes the same parameters. Saved query filters stay as cookbooks |
| Public explore pages (browse without signing in) | ✅ | Off until an admin turns it on (Settings → Site). `/explore` browses and searches recipes with the **Public** setting on, by name, ingredient, category and tag; `/explore/cookbooks` lists cookbooks marked public, holding only their public recipes. Nothing else shows: no ratings, favorites, names, extras, settings, or links to private sub-recipes |
| Recipe and cookbook PDF downloads | ✅ | `/r/{slug}/pdf` (⋯ → Download PDF) and `/cookbooks/{slug}/pdf` (**PDF** on a cookbook): title page, linked contents with page numbers and PDF bookmarks, one recipe per page. Photos are included when they're JPEG or PNG (WebP photos, as Mealie stores them, are left out); letters outside the Latin, Cyrillic and Greek alphabets are left out, and the page says so before you download |
| Finer permissions (can invite / manage / organize) | ✅ | Per person (Settings → Household → **Permissions**): *invite people* (invite links to their own household), *manage household* (members' permissions, recipe defaults and invites in their household), *organize* (categories, tags, tools) and *manage data* (foods, units, aisles). Admins have them all and edit anyone's; household managers edit non-admins in their household, and hand out or take away only permissions they have themselves. Members keep organizing and managing data as before; inviting and managing the household start off. Webhooks stay admin-only |
| Profile pictures | ✅ | Settings → You: upload, crop to a square (drag, zoom, arrow keys) and remove. Shown in the sidebar, the members list, recipe journal comments and the timeline; initials otherwise. `POST`/`DELETE /api/users/{user name}/image` (yours; admins: anyone's) |
| Two-step sign-in (authenticator app) | ✅ | Not in the fork. Settings → You: scan a QR code, confirm a code, get ten recovery codes. Password sign-in (local and LDAP) then asks for a code; each code works once, wrong ones count toward the lockout, and a password reset still asks for it. Admins can turn it off for someone who lost their phone (Household). OIDC and proxy sign-in are left to the provider |
| Sign-in lockout after failed attempts, admin unlock | ✅ | After 5 wrong passwords in a row (Settings → Site; 0 turns it off) an account is locked for 30 minutes, and isn't even tried meanwhile. Admins (and household managers, for their household) **Unlock** it in Household; a good sign-in or a password reset clears the count (with two-step sign-in a reset doesn't, as wrong codes count too). OIDC sign-in isn't affected. The name typed counts, with an account or without, so the answers don't tell which emails have one |
| Sign-in from a trusted reverse-proxy header | ✅ | `REVERSE_PROXY_TRUSTED_PROXIES` (addresses or CIDR ranges) turns it on; the user header (`Remote-User` by default; email, name and groups headers too) is only believed on connections straight from those addresses. Accounts are made or linked by email like OIDC, with optional user and admin groups. Any page signs in; `/auth/reverse-proxy` does it explicitly; sign-out can go to the proxy's logout page |
| AI: several providers, custom headers, prompt overrides | ✅ | Settings → AI: any number of OpenAI-compatible providers, each with extra headers, extra request parameters and a timeout; a provider per task (ingredient parsing, text import and Create with AI, photos). Every prompt can be edited and reset. `/api/admin/ai-providers` and `/api/admin/prompts/{name}`; `AI_*` env vars add a read-only provider |
| Recipe actions that POST JSON | ✅ | “Send the recipe” actions POST `{action, content, recipeScale}` (Mealie's shape; the recipe at the servings shown) from the server, with a toast for success or the error. Webhooks, these actions, downloads and the Mealie import share a guard (an admin's Mealie import may also reach localhost, unless home-network addresses are blocked; a member's reaches public addresses only): http(s) only, no redirects, never localhost or loopback, link-local or cloud-metadata addresses, checked on every resolved address; `LADLEWELL_BLOCK_PRIVATE_NETWORKS=true` also blocks home-network addresses |
| Custom recipe “extras” fields | ✅ | Key/value fields under **Notes, tools, nutrition & extras** in the editor, shown on the recipe page (links open) and in the PDF. Imported from Mealie (API, exports and backups' `api_extras`), and kept in the zip export, the JSON-LD export (as `additionalProperty`) and the API |
| View another person's favorites | ✅ | **Filters → Whose favorites** on the library (`?favorites=<user name>`), or **Favorites** beside a member in Household; the stars then show their ratings. Only for people in your household (admins: anyone). `GET /api/users/{user name}/favorites` and `/ratings` |
| Sign in by user name | ✅ | Everyone has a unique user name (chosen at sign-up or in Settings, otherwise made from the email; OIDC and LDAP accounts take the provider's login name). The sign-in form takes either |
| Meal-plan rules that filter by food or by source household | ✅ | Besides categories and tags, a rule can ask for any of some foods, leave out foods (“without peanuts”), and pick only recipes added by chosen households |
| Per-household and public cookbooks | ✅ | A cookbook is seen by every household or only one (new ones start in yours when there are several), and can be marked public for the explore pages. One shared with every household is changed or deleted only by the household that made it, and admins |

