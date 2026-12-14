# Trash

Deleting a recipe moves it to the trash for 30 days instead of removing it. It leaves the library, search, plans, lists, the timeline and share links (the API answers 404), and comes back with everything when restored.

## Sub-features

- Delete from the recipe page (⋯ → Delete): no prompt; lands on `/?trashed=<id>` with a status bar offering **Undo** and **Open the trash**.
- Bulk delete from the library's select mode: the same bar, Undo restores the whole batch.
- `/trash`: one row per recipe (who deleted it, when, days left), **Restore**, **Delete for good** (confirm), and **Restore all** / **Empty the trash** with two or more.
- Sidebar **Trash** link with a count while the trash isn't empty; also Settings → Your data.
- Purge after 30 days by the scheduler (off in launch.sh, so not driven); `DELETE /api/recipes/{slug}` trashes, `?permanent=true` purges.

## How to get to it (user POV)

Open a recipe, ⋯ (More), Delete. Then the bar on the library, or Trash in the sidebar.

## Driving it with Playwright (drive.mjs)

`getByRole('button', { name: 'More', exact: true })` then `{ name: 'Delete', exact: true }` (both names also match other buttons without `exact`). Wait for the URL to match `?trashed=`. The bar is a `status` role containing "is in the trash". Trash rows are `listitem`s; Restore is a button in the row; Delete for good is an icon button with that accessible name.

## Gotchas

- drive.mjs already accepts every `confirm()`: don't add your own dialog handler, accepting twice throws.
- The 30-day purge isn't driven here; vitest covers it (`recipe-lifecycle.test.ts`).
