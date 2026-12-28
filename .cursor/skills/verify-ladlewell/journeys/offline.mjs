// Feature: offline (the installable app: manifest, service worker, offline page).
// Pages opened online keep working with no connection; a page never opened shows the offline page,
// which lists the recipes this device can still open, and each of them opens.
export default async ({ page, step, shot, save, expect }) => {
  const ctx = page.context();

  step('the manifest is complete enough to install');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  save('manifest', manifest);
  expect(manifest.display === 'standalone' && manifest.icons.some((i) => i.purpose === 'maskable'), 'standalone with a maskable icon');
  expect(manifest.screenshots?.length >= 2 && manifest.shortcuts?.length === 3, 'screenshots and shortcuts');

  step('the service worker takes over and precaches the shell and the offline page');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const shell = await page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith('shell-'));
    const keys = (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname);
    return { controlled: !!navigator.serviceWorker.controller, offline: keys.includes('/offline'), woff: keys.filter((k) => k.endsWith('.woff')).length };
  });
  save('shell', shell);
  expect(shell.controlled && shell.offline, 'page controlled, offline page precached');
  expect(shell.woff === 0, 'only WOFF2 fonts precached');

  step('open the seed recipe online, then go elsewhere');
  await page.getByRole('link', { name: /Verify Tomato Soup/ }).first().click();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  // Its cook mode is saved along with it a moment later, without having been opened.
  const cookSaved = () => page.evaluate(async () => {
    const keys = (await (await caches.open('pages')).keys()).map((k) => new URL(k.url));
    return ['/r/verify-tomato-soup/cook', '/r/verify-tomato-soup/cook/__data.json'].every((p) => keys.some((k) => k.pathname === p));
  });
  for (let i = 0; i < 50 && !(await cookSaved()); i++) await page.waitForTimeout(100);
  expect(await cookSaved(), 'cook mode saved without being opened');
  await page.getByRole('link', { name: 'Plan' }).first().click();
  await page.waitForURL('**/plan');
  await page.waitForLoadState('networkidle');

  step('offline: a banner says so, and the recipe still opens');
  await ctx.setOffline(true);
  await page.getByRole('status').filter({ hasText: 'You’re offline' }).waitFor();
  await shot('offline-banner');
  await page.goBack();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();

  step('offline: its cook mode opens at a step, and survives a reload');
  await page.getByRole('link', { name: '20m timer' }).click();
  await page.waitForURL('**/cook?step=1');
  await page.getByText('Add the tomatoes and stock').waitFor();
  await page.reload();
  await page.getByText('Add the tomatoes and stock').waitFor();
  await page.keyboard.press('ArrowRight');
  await page.getByText('Season with the salt and serve.').waitFor();
  await shot('offline-cook');

  step('a page never opened shows the offline page, listing the saved recipe');
  await page.goto('/pantry');
  await page.getByRole('heading', { level: 1, name: 'You’re offline' }).waitFor();
  const nested = await page.goto('/r/never-opened/cook').then(() => page.evaluate(async () => (await Promise.all([...document.querySelectorAll('link[rel="modulepreload"]')].map((l) => fetch(l.href).then((r) => r.ok, () => false)))).every(Boolean)));
  expect(nested, 'the offline page finds its scripts at a longer address too');
  await page.goto('/pantry');
  await page.getByRole('heading', { level: 1, name: 'You’re offline' }).waitFor();
  const saved = page.getByRole('link', { name: 'Verify Tomato Soup' });
  await saved.waitFor();
  await shot('offline-page');

  step('a cold start offline opens the home page with its styles from the precache');
  await page.goto('/');
  await page.getByRole('link', { name: /Verify Tomato Soup/ }).first().waitFor();
  const styled = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  expect(styled !== '', 'app.css applied offline');
  await page.goto('/pantry');
  await page.getByRole('heading', { level: 1, name: 'You’re offline' }).waitFor();

  step('the saved recipe opens from the offline page');
  await saved.click();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  await shot('offline-recipe');
  await ctx.setOffline(false);

  step('Settings clears the offline copies and says so only once they are gone');
  await page.goto('/settings');
  await page.getByRole('heading', { name: 'On this device' }).waitFor();
  await page.getByRole('button', { name: 'Clear offline copies' }).click();
  await page.getByRole('status').filter({ hasText: 'Offline copies cleared.' }).waitFor();
  const afterClear = await page.evaluate(async () => (await caches.keys()).filter((k) => k === 'pages' || k === 'images').length);
  expect(afterClear === 0, 'no page or photo cache left after Clear');

  step('signing out clears the offline copies');
  await page.goto('/r/verify-tomato-soup');
  await page.waitForLoadState('networkidle');
  await page.goto('/settings');
  await page.getByRole('heading', { name: 'On this device' }).waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/login**');
  const left = await page.evaluate(async () => ({ pages: (await caches.has('pages')) ? (await (await caches.open('pages')).keys()).length : 0, list: localStorage.getItem('ladlewell:offline-recipes') }));
  save('after-sign-out', left);
  expect(left.pages === 0 && left.list === null, 'no saved pages or recipe list after sign-out');
};
