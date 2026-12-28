// Feature: small pages. Compressed answers, translations as a file kept for offline, food names only when the
// filters open, and foods in Organize a page at a time.
export default async ({ page, step, shot, api, save, expect, url }) => {
  const ctx = page.context();
  const recipe = (name, ingredients) => page.request.post('/api/recipes', { data: { name, ingredients, steps: ['Cook.'] } });
  await recipe('Hundred things', Array.from({ length: 130 }, (_, n) => `1 cup thing${String(n).padStart(3, '0')}`));

  step('pages, data and API answers are compressed');
  const seen = {};
  for (const path of ['/', '/__data.json', '/api/recipes/hundred-things']) {
    const r = await page.request.get(path, { headers: { 'accept-encoding': 'gzip' } });
    seen[path] = [r.headers()['content-encoding'], Number(r.headers()['content-length']), (await r.body()).length];
    expect(seen[path][0] === 'gzip' && seen[path][1] < seen[path][2] / 2, `${path} is gzipped`);
  }
  save('sizes', seen);

  step('the food filter loads its names when it opens');
  const asked = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(!asked.includes('/api/foods'), 'no food names with the page');
  await page.getByRole('button', { name: 'Filters' }).click();
  const box = page.getByRole('combobox', { name: 'Add a filter: Ingredients' });
  await box.fill('thing007');
  await box.press('Enter');
  await page.waitForURL('**food=thing007**');
  await page.getByRole('heading', { name: 'Results 1' }).waitFor();
  await shot('food-filter');

  step('Organize shows foods a page at a time and searches all of them');
  await page.goto('/organize?tab=foods');
  const names = page.getByRole('textbox', { name: 'Food name' });
  expect((await names.count()) === 100, '100 foods on the first page');
  await page.getByRole('link', { name: 'Next', exact: true }).click();
  await page.waitForURL('**page=2**');
  await page.getByText('2 / 2').waitFor();
  await page.getByRole('textbox', { name: 'Filter' }).fill('thing001');
  await page.waitForURL('**q=thing001**');
  await page.waitForFunction(() => document.querySelectorAll('input[aria-label="Food name"]').length === 1);
  await names.fill('thing001b');
  await names.press('Enter');
  // The box shows what was typed either way; the recipes say whether it was saved.
  const saved = async () => (await api('/api/recipes/hundred-things')).ingredients.some((i) => i.food === 'thing001b');
  for (let i = 0; i < 50 && !(await saved()); i++) await page.waitForTimeout(100);
  expect(await saved(), 'the new name is saved');
  await page.getByRole('link', { name: 'Foods & aisles' }).click();
  await page.waitForFunction(() => document.querySelector('input[aria-label="Filter"]')?.value === '');
  await shot('foods');

  step('in German the page names its translations, and keeps them for offline');
  const german = await ctx.browser().newContext({ baseURL: url, storageState: await ctx.storageState(), locale: 'de-DE' });
  const de = await german.newPage();
  const errors = [];
  de.on('console', (m) => m.type() !== 'log' && errors.push(m.text()));
  de.on('pageerror', (e) => errors.push(e.message));
  const html = await (await de.goto('/')).text();
  expect(!html.includes('Schnelle Feierabendküche'), 'the catalog is not in the page');
  await de.getByRole('link', { name: 'Rezepte' }).first().waitFor();
  await de.evaluate(() => navigator.serviceWorker.ready);
  const kept = await de.evaluate(async () => { const c = await caches.open((await caches.keys()).find((k) => k.startsWith('shell-'))); return (await c.keys()).map((k) => new URL(k.url).pathname).filter((p) => p.endsWith('.json')); });
  save('kept', kept);
  expect(kept.length === 1 && /\/de\.[^/]+\.json$/.test(kept[0]), 'only the German file is kept');
  await de.reload();
  await german.setOffline(true);
  await de.goto('/pantry');
  await de.getByRole('heading', { level: 1, name: 'Du bist offline' }).waitFor();
  await german.setOffline(false);

  step('changing the language in Settings changes the page at once');
  await de.goto('/settings');
  await de.locator('select[name="locale"]').selectOption('fr');
  await de.getByRole('link', { name: 'Recettes' }).first().waitFor();
  save('german-console', errors);
  // Svelte's own warnings name hydration. Chromium's "service worker resource mismatch" only says a preload wasn't used.
  expect(!errors.some((e) => /hydrat|TypeError/i.test(e)), 'nothing went wrong on the way');
  await german.close();
};
