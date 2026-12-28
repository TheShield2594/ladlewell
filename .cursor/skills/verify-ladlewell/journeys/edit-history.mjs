// Features: a recipe's edit history (what an edit replaced, restoring it, undoing the restore); an Undo on a shopping
// list that comes too late.
export default async ({ page, step, shot, aria, api, expect }) => {
  const soup = '/api/recipes/verify-tomato-soup';
  const until = async (read, ok, msg) => { let v; for (let i = 0; i < 24; i++) { v = await read(); if (ok(v)) break; await page.waitForTimeout(250); } expect(ok(v), msg); };
  const more = page.getByRole('button', { name: 'More', exact: true });

  step('a recipe nobody edited has no history to open');
  await page.goto('/r/verify-tomato-soup');
  await more.click();
  await page.getByRole('link', { name: 'Edit', exact: true }).waitFor();
  expect(await page.getByRole('link', { name: 'Edit history' }).count() === 0, 'no link yet');
  const before = await api(soup);

  step('after an edit, the version before it can be read and restored');
  await page.request.put(soup, { data: { description: 'Spoiled.', ingredients: ['1 kg salt'], steps: ['Throw away.'] } });
  await page.goto('/r/verify-tomato-soup');
  await more.click();
  await page.getByRole('link', { name: 'Edit history' }).click();
  await page.getByText(/Before the edit by Verify Cook on/).waitFor();
  await page.getByText(/Different from now: .*Ingredients, Steps/).waitFor();
  await page.getByText('Show this version').click();
  await page.locator('details').getByText('chicken stock').waitFor();
  await shot('history');
  await aria('history');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling on a phone');
  await shot('history-phone');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Restore' }).click();
  await page.waitForURL(/\/r\/verify-tomato-soup$/);
  const same = (a, b) => JSON.stringify({ ...a, updatedAt: '' }) === JSON.stringify({ ...b, updatedAt: '' });
  expect(same(await api(soup), before), 'the recipe is as it was');

  step('restoring is an edit too: the spoiled version is what is listed now');
  await page.goto('/r/verify-tomato-soup/history');
  await page.getByText('Show this version').click();
  await page.locator('details').getByText('Throw away.').waitFor();
  expect(await page.getByRole('button', { name: 'Restore' }).count() === 1, 'only versions that differ from now');

  step('an Undo that comes too late says so');
  await page.goto('/r/verify-tomato-soup');
  await page.getByRole('button', { name: 'Add to list' }).click();
  await page.getByRole('button', { name: 'Add for 4' }).click();
  await page.getByRole('link', { name: 'Open the list' }).click();
  await page.waitForURL(/\/lists\//);
  const list = `/api/lists/${page.url().split('/').pop()}`;
  await page.getByRole('button', { name: 'Remove onion' }).click();
  await until(() => api(list), (l) => l.items.length === 4, 'onion deleted');
  const [{ id }] = (await api(list)).items;
  // Stands in for a day passing: the server is asked for a row it doesn't have, and its answer is given the id the
  // page asked for.
  await page.route(`**${list}`, async (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    const asked = JSON.parse(r.request().postData());
    const res = await r.fetch({ postData: JSON.stringify([{ op: 'restore', id: `gone-${id}` }]) });
    const said = await res.json();
    expect(said.gone?.[0] === `gone-${id}`, 'the server names what it no longer has');
    await r.fulfill({ response: res, json: { ...said, gone: asked.map((o) => o.id) } });
  });
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('That can’t be undone any more.').waitFor();
  await page.getByRole('button', { name: 'Got onion' }).waitFor({ state: 'detached' });
  await shot('too-late');
};
