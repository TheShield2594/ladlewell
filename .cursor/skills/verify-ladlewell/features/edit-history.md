# Edit history

Every save of a recipe (editor, ingredient page, API, import) first keeps the recipe as it was, with its photo. The last 20 versions stay.

## Sub-features

- `/r/{slug}/history`: one row per version that differs from the recipe now, saying whose edit replaced it, when, and which parts differ. **Show this version** opens its text; **Restore** saves it as a new edit, so the restore can be undone the same way.
- Settings, ratings, the journal, attachments and bulk tag changes aren't part of a version.
- Only people who may edit the recipe see it.

## How to get to it (user POV)

Open a recipe, ⋯ (More), Edit history. The link is there once the recipe has been edited.

## Driving it with Playwright (drive.mjs)

`PUT /api/recipes/{slug}` is the quickest edit. See `journeys/edit-history.mjs`.

## Gotchas

- Versions past the 20th are dropped by the scheduler (off in launch.sh); vitest covers it (`recipe-history.test.ts`).
