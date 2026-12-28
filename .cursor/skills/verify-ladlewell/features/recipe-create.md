# Create a recipe

A user adds a recipe by pasting text (sorted into ingredients and steps for review), writing it by hand, or importing from a web link, and lands on the saved recipe page with parsed, scalable ingredients.

## Sub-features

- `recipe-paste` turns pasted text into a draft in the editor.
- `recipe-manual` saves a hand-written recipe.
- `recipe-link` imports from a website (needs outbound network).
- `recipe-scale` changes servings on the recipe page and scales amounts.

## How to get to it (user POV)

- Sidebar `New recipe` → `/r/new` with tabs `From a link`, `Paste`, `Write it`, `Many links`, `From a photo`, `Ask AI`.
- `Ask AI`, `From a photo` and the `Tidy with AI` button only work with an AI provider configured (Settings → AI or `AI_*` env vars).

## Driving it with Playwright (drive.mjs)

Preconditions:

- Baseline. No recipe named `Verify Pasted Scones`.

- **Paste.** `page.goto('/r/new')`, click `getByRole('tab', { name: 'Paste' })`, fill the textarea (`page.locator('textarea[name=text]')`, it has no label) with a recipe whose lines are a title, `Serves 8`, `Ingredients`, `350g self-raising flour`, `85g butter, cubed`, `Method`, `1. Heat the oven to 220°C.` Click `Sort it out`. The `Write it` tab opens with the editor filled: textbox `Name` holds the title.
- **Save.** Click `Save recipe`. The URL becomes `/r/<slug>` and heading level 1 is the title.
- **Read back.** `api('/api/recipes/<slug>')`: `ingredients[]` have parsed `quantity`, `unit`, `food`.
- **Scale.** On the recipe page click `More servings` eight times (8 → 16); the `listitem` containing `self-raising flour` goes from `350 g` to `700 g`. Proof: the before/after row text saved as JSON plus shots.
- **Journey:** `../journeys/recipe-create.mjs` covers paste, draft-not-stored check, save, read-back (350 g flour, 85 butter, 150 ml milk, 12 minute timer on step 2, 8 servings) and scaling. `recipe-link` is not covered (network).
- **Journey:** `../journeys/editor-keeps-typing.mjs` covers what keeps typed text: a failed save (`src/lib/enhance.svelte.ts` keeps the page and shows an alert, for every form), the question before leaving with changes, tabs on `/r/new` that keep their contents, and the 409 when someone else saved first (`Save anyway`, `Open their version`).
- **Link import.** `From a link` tab, textbox `Recipe URL`, button `Import`. Success redirects to `/r/<slug>?imported=1`. In a sandbox without network expect an alert with the fetch error: report it as blocked.

## Gotchas

- Pasting a second recipe from the same source URL returns `You already have this one.` with an `import again` button.
- The textarea in `Paste` has a placeholder but no accessible name; use `textarea[name=text]`.
- `Sort it out` does not save; nothing is stored until `Save recipe`.
- Slugs are derived from the name; a duplicate name gets a suffix. Read the slug from the URL, do not guess it.
