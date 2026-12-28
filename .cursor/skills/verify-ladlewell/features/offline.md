# Offline

Ladlewell is an installable web app. The service worker (`src/service-worker.ts`) precaches the app shell (WOFF2 fonts only) and a server-rendered `/offline` page; pages and their data are network-first, falling back to the saved copy when there's no answer within 4 seconds; photos are cache-first. Of the translation files only languages used on this device are kept, the earlier one too: pages saved in it need it. Whenever a page's partial data is saved, its whole data is saved again too, so a recipe opened by moving inside the app opens later from the offline page. An opened recipe's cook mode (page and data) is saved a second later, whether or not it's opened; one copy serves every `?step=`. Sign-out, the sign-in page and a change of signed-in account clear every offline copy; nothing fetched before a clear is written after it.

## Sub-features

- Manifest: name, localized description and shortcuts, maskable icon, screenshots, `launch_handler`, share target.
- Offline banner across the app (not on a shopping list, which shows its own sync status).
- `/offline`: shown for a page never opened; lists recipes opened on this device whose whole data is saved; reloads when the connection returns.
- `+error.svelte`: an offline load failure reads "You're offline", a 404 "Page not found".
- Settings → On this device: install button (Chrome/Edge), Safari steps on iPhone, storage used, Clear offline copies.
- New deploys: polled every 15 minutes; the next move between pages loads the new version whole.
- Cook-mode timers notify through the service worker, so they work on Android.

## How to get to it (user POV)

Open recipes as usual, then lose the connection. Settings → On this device to install or clear.

## Driving it with Playwright (drive.mjs)

`page.context().setOffline(true)` cuts the network for the page and its service worker. Wait for `navigator.serviceWorker.ready`, then reload once so the page is controlled before testing.

## Gotchas

- The first requests after an offline reload can reach the server although the page is told they failed. To prove something goes out later, use a change made after the reload.
- `page.waitForFunction` doesn't wait for an async predicate: poll the caches with `page.evaluate`.
- Moving between pages inside the app only fetches `__data.json`, never the page itself; a full reload of such a page offline gets the offline page. Its whole data lets it open offline by moving inside the app (from the offline page's list, for one).
- The install prompt (`beforeinstallprompt`) never fires headless, so the Install button can't be driven.
