# Share target

The web app manifest declares a `share_target` (GET `/r/new` with `title`, `text`, `url`), so an installed Ladlewell appears in Android's Share menu. `/r/new` takes the first web link from whichever field the sharing app filled and imports it straight away; words without a link pre-fill the Paste tab. Settings offers a bookmarklet that opens `/r/new?go=1&url=<page>`.

## Sub-features

- Manifest `share_target`.
- Shared words → Paste tab pre-filled.
- Shared link (in `url`, or inside `text`/`title`) → link box filled, form submitted on load.
- Settings → "Save recipes from anywhere": bookmarklet link and Copy button.

## How to get to it (user POV)

On Android: Share a page → Ladlewell. Elsewhere: Settings → Save recipes from anywhere → drag "Save to Ladlewell" to the bookmarks bar, then tap it on a recipe page.

## Driving it with Playwright (drive.mjs)

Open `/r/new?title=&text=...` directly; that is exactly what the browser opens for a share. For a link, wait for the POST to `/r/new?/url` rather than for the import to finish.

## Gotchas

- The real Share sheet can't be driven headless; the journey opens the URL the sheet would.
- Importing a real link needs outbound network, so the journey uses `recipes.invalid` and only checks the import was sent.

A link is imported on its own only when the person opened the page themselves (`Sec-Fetch-Site: none` or
`same-origin`: the Share menu, the address bar, a link inside Ladlewell). Arriving from another site (a
bookmarklet tapped on a recipe page, or any other site's link) fills the box and waits for **Import**, so
another site can't add recipes to someone's library. A Share-menu launch may carry only `url`.
