# Feature parity with the Mealie redesign fork

The goal is 1:1 with [TheShield2594/mealie](https://github.com/TheShield2594/mealie), which is upstream Mealie v3.31 plus the redesign, pantry and offline-queue work. This file tracks every fork feature and where Ladlewell stands, so nothing gets lost in the move.

✅ done · 🟡 partly there (the note says what's missing) · ⬜ not started

## Recipes

| Fork feature | Status | Notes |
| --- | --- | --- |
| Create from URL (schema.org / JSON-LD scraper) | ✅ | Handles `@graph`, HowToSection, microdata fallback, and duplicate-URL warnings |
| Bulk URL import | ✅ | Runs in the background with a progress page |
| Create manually | ✅ | Text-first editor: one ingredient per line, `## Section` headers, live parse preview |
| Create from pasted text / HTML | 🟡 | Pasted text is sorted into ingredients and steps. Pasting raw HTML or JSON isn't supported yet (use Import for JSON) |
| Create from image (OCR / AI) | ⬜ | Needs an AI provider setting |
| Create with AI | ⬜ | |
| Scraper debug page | ⬜ | |
| Recipe zip import | ✅ | Mealie export zip |
| Edit recipe | ✅ | |
| Duplicate recipe | ⬜ | |
| Delete recipe | ✅ | |
| Photo upload / replace | ✅ | Upload, or fetched from the source page |
| Recipe assets (attachments) | ⬜ | |
| Ingredient sections | ✅ | |
| Parsed ingredients (qty / unit / food / note) | ✅ | Rule-based parser. Mealie's parsed data is kept as-is |
| Ingredient parser page (NLP / brute / AI) | 🟡 | Live preview in the editor. No NLP or AI parser |
| Foods / units / labels management | ⬜ | Ladlewell stores food and unit as text. A data-management screen (rename, merge, aliases) is still to do |
| Unit conversion / standard units | ⬜ | |
| Referenced sub-recipes | 🟡 | Imported as an ingredient line with the recipe name, not as a link |
| Ingredient ↔ step linking | 🟡 | Cook mode works out each step's ingredients automatically. There are no manual links yet |
| Servings scaler | ✅ | Stepper on the recipe page; scale is carried to plan and shopping list |
| Round ingredient checkboxes | ✅ | |
| Step timers from text | ✅ | Compound durations ("1 hour 30 minutes") and ranges |
| Notes | ✅ | |
| Nutrition | ✅ | |
| Tools | ✅ | |
| Ratings (per user) | ✅ | |
| Favorites (per user) | ✅ | Favorites filter on home |
| Timeline / "I made this" | ✅ | Kitchen journal. Last-made date shown |
| Timeline photos | ⬜ | |
| Comments | ✅ | Merged into the journal |
| Public share link | ✅ | Revocable |
| Print | ✅ | Print stylesheet |
| Export single recipe | ✅ | schema.org JSON-LD |
| Recipe settings (public/locked/disable amounts) | ⬜ | |
| Recipe actions (custom links) | ⬜ | |
| Bulk actions (tag / categorise / delete / export many) | ⬜ | |

## Cook mode (fork redesign)

| Fork feature | Status | Notes |
| --- | --- | --- |
| Full-window, one step at a time | ✅ | |
| Highlights the step's ingredients | ✅ | |
| Working countdown timers | ✅ | Several at once, +1 min, chime, vibration, notification |
| Step list and ingredients panel | ✅ | Drawer |
| Arrow keys / swipe | ✅ | Space toggles the timer |
| Screen stays awake | ✅ | Wake Lock API |
| Custom timer | ✅ | Wheel picker sheet |

## Organisers

| Fork feature | Status | Notes |
| --- | --- | --- |
| Categories, tags, tools on recipes | ✅ | |
| Filter by category / tag | ✅ | Chips on home |
| Organiser management pages (rename / merge / delete) | ⬜ | |
| Cookbooks | ⬜ | The table exists. Saved-filter cookbooks in the sidebar are next |
| Recipe finder | ✅ | "What can I make?" uses the pantry plus extra ingredients you type |
| Search (⌘K and `/`) | ✅ | Name, description, ingredients, tags |
| Sorting (newest, A–Z, rating, quickest, random) | ✅ | |

## Meal planner

| Fork feature | Status | Notes |
| --- | --- | --- |
| Week view | ✅ | Monday first |
| Entry types (breakfast … dessert, drink) | ✅ | |
| Note-only entries | ✅ | |
| Random recipe | ✅ | Avoids recent meals; matches a category named after the meal when there is one |
| Meal-plan rules | ⬜ | |
| Drag to move | ✅ | |
| Add the week to a shopping list | ✅ | Skips pantry items |
| "Tonight" and "This week" on home | ✅ | |
| iCal feed | ⬜ | |

## Shopping lists

| Fork feature | Status | Notes |
| --- | --- | --- |
| Multiple lists | ✅ | |
| Add a recipe's ingredients, merging duplicates | ✅ | |
| Recipe reference on items | ✅ | |
| Sections / labels | 🟡 | Aisle is guessed automatically. Labels can't be edited by hand yet |
| Check off, clear checked | ✅ | |
| Offline queue | ✅ | localStorage queue, replayed in order, idempotent |
| Edit item inline | ⬜ | The API supports it; there's no UI yet |
| Reorder items | ⬜ | |
| Move checked items to the pantry | ✅ | "Put away" |

## Pantry (fork feature)

| Fork feature | Status | Notes |
| --- | --- | --- |
| Items with quantity, unit, location, use-by date, note | ✅ | |
| Minimum quantity and restock | ✅ | "Add to shopping list" |
| Add from shopping list | ✅ | |
| Expiry highlighting | ✅ | |

## Users, households, admin

| Fork feature | Status | Notes |
| --- | --- | --- |
| Multiple users | ✅ | The admin creates accounts with a temporary password |
| First-run setup | ✅ | |
| Invite links / self-registration | ⬜ | |
| Password reset by email | ⬜ | No email support yet |
| API tokens | ⬜ | The table exists |
| Groups and households (multi-tenant) | ⬜ | One kitchen per server for now |
| OIDC / LDAP | ⬜ | |
| Backups | 🟡 | Export / import the whole library as a zip. No scheduled backups yet |
| Webhooks / notifiers | ⬜ | |
| AI providers | ⬜ | |
| Admin maintenance / debug pages | ⬜ | |
| Site settings / custom logo | ⬜ | |

## App

| Fork feature | Status | Notes |
| --- | --- | --- |
| Light and dark themes | ✅ | Auto, light or dark, with no flash on load |
| Sidebar on desktop, compact bar on phones | ✅ | Plus a bottom tab bar on phones |
| Installable PWA | 🟡 | Manifest and icon. No service worker for offline browsing yet |
| Translations (35+ languages) | ⬜ | English only |
| Full REST API | 🟡 | JSON endpoints for search, list sync and import status |

## Importers

| Source | Status |
| --- | --- |
| Mealie (live API, backup, recipe export, JSON) | ✅ |
| Paprika | ✅ |
| Tandoor | ✅ |
| Nextcloud Cookbook | ✅ |
| Plan to Eat / CSV | ✅ |
| schema.org JSON | ✅ |
| Chowdown, Copy Me That, Recipe Keeper, My Recipe Box, Cook'n | ⬜ |
