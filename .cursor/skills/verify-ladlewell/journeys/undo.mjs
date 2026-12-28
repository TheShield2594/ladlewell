// Features: Undo for list items, the basket, pantry items and planned meals; leaving the pantry editor;
// the list link and the share link on a recipe page; what a share link shows.
export default async ({ page, step, shot, api, expect }) => {
  const until = async (read, ok, msg) => { let v; for (let i = 0; i < 24; i++) { v = await read(); if (ok(v)) break; await page.waitForTimeout(250); } expect(ok(v), msg); };
  const undo = page.getByRole('button', { name: 'Undo' });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

  step('adding to a list says so until it is closed, with a way to the list');
  await page.goto('/r/verify-tomato-soup');
  await page.getByRole('button', { name: 'Add to list' }).click();
  await page.getByRole('button', { name: 'Add for 4' }).click();
  await page.getByText('Added 5 items to your list').waitFor();
  await page.waitForTimeout(3500); // longer than a passing message stays
  await shot('added');
  await page.getByRole('link', { name: 'Open the list' }).click();
  await page.waitForURL(/\/lists\//);
  const list = `/api/lists/${page.url().split('/').pop()}`;
  const before = await api(list);

  step('a deleted item comes back, still belonging to its recipe');
  await page.getByRole('button', { name: 'Remove onion' }).click();
  await page.getByText('Removed onion.').waitFor();
  await until(() => api(list), (l) => l.items.length === 4, 'onion deleted');
  await shot('item-removed');
  await undo.click();
  await page.getByRole('button', { name: 'Got onion' }).waitFor();
  await until(() => api(list), (l) => JSON.stringify(l) === JSON.stringify(before), 'the list is as it was');

  step('clear the basket, offline, and take it back');
  for (const f of ['onion', 'salt']) await page.getByRole('button', { name: `Got ${f}` }).click();
  await until(() => api(list), (l) => l.items.filter((i) => i.checked).length === 2, 'two ticked');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.getByText('Removed 2 items.').waitFor();
  await undo.click();
  await page.getByRole('button', { name: 'Put onion back' }).waitFor();
  await page.context().setOffline(false);
  await page.getByText('Offline').waitFor({ state: 'detached', timeout: 20000 });
  await page.reload();
  await page.getByRole('button', { name: 'Put salt back' }).waitFor();
  await page.getByRole('button', { name: 'Clear' }).click();
  await until(() => api(list), (l) => l.items.length === 3, 'cleared');
  await undo.click();
  await until(() => api(list), (l) => l.items.filter((i) => i.checked).length === 2 && l.items.length === 5, 'both back in the basket');

  step('pantry: Escape and Cancel leave an item as it was; removing it can be undone');
  await page.goto('/pantry');
  await page.getByRole('textbox', { name: 'Item' }).fill('2 kg rice');
  await page.getByRole('textbox', { name: 'Item' }).press('Enter');
  const rice = page.getByRole('button', { name: 'rice', exact: true });
  for (const leave of [() => page.keyboard.press('Escape'), () => page.getByRole('button', { name: 'Cancel' }).click()]) {
    await rice.click();
    await page.getByRole('textbox', { name: 'Food' }).fill('changed');
    await leave();
    await rice.waitFor();
    expect(await rice.evaluate((el) => el === document.activeElement), 'focus is back on the item');
  }
  const stock = await api('/api/pantry');
  await page.getByRole('button', { name: 'Remove rice' }).click();
  await page.getByText('Removed rice.').waitFor();
  expect((await api('/api/pantry')).length === 0, 'rice removed');
  await undo.click();
  await rice.waitFor();
  expect(JSON.stringify(await api('/api/pantry')) === JSON.stringify(stock), 'rice is back as it was');
  await undo.waitFor({ state: 'detached' });

  step('plan: a removed meal comes back');
  const plan = '/api/mealplans?start=2031-01-01&end=2031-01-31';
  await page.request.post('/api/mealplans', { data: { date: '2031-01-07', meal: 'dinner', recipe: 'verify-tomato-soup' } });
  const planned = await api(plan);
  await page.goto('/plan?week=2031-01-06');
  await page.getByRole('button', { name: 'More about Verify Tomato Soup' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByText('Removed Verify Tomato Soup.').waitFor();
  expect((await api(plan)).length === 0, 'meal removed');
  await shot('meal-removed');
  await undo.click();
  await page.getByRole('button', { name: 'More about Verify Tomato Soup' }).waitFor();
  expect(JSON.stringify(await api(plan)) === JSON.stringify(planned), 'the meal is back as it was');

  step('creating a share link copies it; when that is refused, it can be copied from the message');
  await page.request.post('/api/recipes', { data: { name: 'Verify Shared', ingredients: [{ section: 'Sauce', food: 'cream' }], steps: ['Stir.'], notes: [{ title: 'Tip', text: 'Keeps a week.' }], sourceUrl: 'https://example.com/x' } });
  await page.goto('/r/verify-shared');
  await page.evaluate(() => { window.realCopy = navigator.clipboard.writeText; navigator.clipboard.writeText = async () => { throw new Error('no'); }; document.execCommand = () => false; });
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Create share link' }).click();
  await page.getByText(/Couldn’t copy. The link is/).waitFor();
  await shot('copy-refused');
  await page.evaluate(() => { navigator.clipboard.writeText = window.realCopy; });
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await page.getByText('Share link copied').waitFor();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(/\/share\/\w/.test(link), 'the link is on the clipboard');
  await page.goto(link);
  for (const text of ['Sauce', 'cream', 'Tip', 'Keeps a week.', 'Original recipe']) await page.getByText(text, { exact: true }).waitFor();
  await shot('share-page');
};
