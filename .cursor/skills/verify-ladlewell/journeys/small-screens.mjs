// Features: layouts on phones and small tablets: the plan's picker, pantry, shopping list, Organize in German, recipe cards.
export default async ({ page, step, shot, api, expect }) => {
  const add = (data) => page.request.post('/api/recipes', { data });
  const word = 'Donaudampfschifffahrtsgesellschaftskapitänskuchen';
  await add({ name: word, ingredients: ['1 kg extra strong wholemeal bread flour'], steps: ['Bake.'], categories: ['Hauptgerichte'] });
  for (let i = 0; i < 15; i++) await add({ name: `A rather long recipe name, number ${i}`, ingredients: [`${i + 1} lemons`], steps: ['Mix.'], categories: ['Vorspeisen'] });
  const box = (l) => l.boundingBox();
  const inside = async (msg) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), msg);

  step('Plan → Add: search box, recipes and note each have their own place');
  for (const [width, height] of [[390, 844], [768, 1024], [1280, 700], [390, 480]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/plan');
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    const dlg = page.getByRole('dialog', { name: /Add to/ });
    await dlg.getByLabel('Repeat').selectOption('weekly');
    await dlg.getByRole('button', { name: /A rather long/ }).first().waitFor();
    const [search, list, note] = [await box(dlg.getByRole('searchbox')), await box(dlg.getByRole('list')), await box(dlg.getByRole('textbox', { name: 'Note' }))];
    expect(search.y + search.height <= list.y && list.y + list.height <= note.y && list.height >= 100, `${width}x${height}: nothing overlaps`);
    await shot(`picker-${width}x${height}`);
  }

  step('Pantry: name and amount share a line, with or without a date');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post('/api/pantry', { data: { food: 'rice', quantity: 2, unit: 'kg' } });
  await page.request.post('/api/pantry', { data: { food: 'milk', quantity: 1, unit: 'l', expiresOn: '2031-01-01' } });
  await page.request.post('/api/pantry', { data: { food: 'saffron' } });
  await page.goto('/pantry');
  const [name, amount] = [await box(page.getByRole('button', { name: 'rice', exact: true })), await box(page.getByText('2 kg'))];
  expect(Math.abs(name.y + name.height / 2 - (amount.y + amount.height / 2)) < 4 && name.x < amount.x, 'rice is level with 2 kg');
  await shot('pantry');

  step('Shopping list: the food has the width and the items start near the top');
  for (const slug of (await api('/api/recipes?limit=8')).items.map((r) => r.slug)) {
    await page.goto(`/r/${slug}`);
    await page.getByRole('button', { name: 'Add to list' }).click();
    await page.getByRole('button', { name: /^Add (for 4|ingredients)$/ }).click();
    await page.getByRole('link', { name: 'Open the list' }).waitFor();
  }
  await page.goto(`/r/${(await api(`/api/recipes?q=${encodeURIComponent(word)}`)).items[0].slug}`);
  await page.getByRole('button', { name: 'Add to list' }).click();
  await page.getByRole('button', { name: /^Add (for 4|ingredients)$/ }).click();
  await page.getByRole('link', { name: 'Open the list' }).click();
  const flour = page.getByRole('button', { name: /^extra strong wholemeal/ });
  await flour.waitFor();
  expect((await box(flour)).width > 180, 'the food is not squeezed');
  expect((await box(page.getByRole('region', { name: 'Recipes on this list' }))).height < 60, 'recipes take one line');
  await inside('the list fits');
  await shot('list');

  step('Organize in German, and long words on recipe cards');
  const german = await page.context().browser().newContext({ baseURL: new URL(page.url()).origin, storageState: await page.context().storageState(), locale: 'de-DE' });
  const de = await german.newPage();
  for (const width of [320, 360, 390]) {
    await de.setViewportSize({ width, height: 740 });
    await de.goto('/organize?tab=categories');
    const field = de.locator('input[name=name]').first();
    await field.waitFor();
    expect(await field.evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientWidth > 120), `${width}: the category name shows whole`);
  }
  await german.close();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/?sort=name&q=Donau');
    const h = page.getByRole('heading', { level: 3, name: word }).first();
    await h.waitFor();
    expect(await h.evaluate((el) => el.scrollWidth <= el.clientWidth + 6 /* the ellipsis */ && el.getBoundingClientRect().right <= el.closest('a').getBoundingClientRect().right), `${width}: the word stays on its card`);
    await shot(`cards-${width}`);
  }
};
