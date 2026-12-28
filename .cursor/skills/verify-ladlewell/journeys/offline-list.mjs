// Feature: shopping list without a connection, and over plain HTTP.
// Changes made offline stay on screen after leaving the list, go out from any page once the connection is back,
// and a list deleted meanwhile says so instead of syncing forever.
export default async ({ page, step, shot, api, save, expect, url }) => {
  const ctx = page.context();
  const post = (path, form) => page.request.post(path, { form, headers: { origin: url, 'x-sveltekit-action': 'true' } });
  // What a browser leaves out at an http:// address that isn't localhost.
  await page.addInitScript(() => { delete Crypto.prototype.randomUUID; Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined }); });
  const add = async (text) => { await page.getByRole('textbox', { name: 'Add item' }).fill(text); await page.keyboard.press('Enter'); };
  const items = async (id) => (await api(`/api/lists/${id}`)).items.map((i) => `${i.food}${i.checked ? ' ✓' : ''}`).sort();
  const until = async (test, what) => { for (let i = 0; i < 100 && !(await test()); i++) await page.waitForTimeout(100); expect(await test(), what); };

  step('add items without crypto.randomUUID, as over plain HTTP');
  await post('/lists?/create', { name: 'Market' });
  const { id } = (await api('/api/lists')).find((l) => l.name === 'Market');
  await page.goto(`/lists/${id}`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await add('2 lemons');
  await add('3 eggs');
  await until(async () => (await items(id)).join() === 'eggs,lemons', 'both items saved');
  await page.goto('/lists');
  await page.getByRole('link', { name: /Market/ }).click();
  await page.getByRole('button', { name: 'Got lemons' }).waitFor();

  step('offline: tick one, add one, leave and come back');
  await ctx.setOffline(true);
  await page.getByRole('button', { name: 'Got lemons' }).click();
  await add('1 kg rice');
  await page.getByText('Offline · 2 saved').waitFor();
  await page.getByRole('link', { name: 'All lists' }).click();
  await page.waitForURL('**/lists');
  await page.getByRole('link', { name: /Market/ }).click();
  await page.getByRole('button', { name: 'Put lemons back' }).waitFor();
  await page.getByRole('button', { name: 'Got rice' }).waitFor();
  await shot('offline-list');
  await page.reload();
  await page.getByRole('button', { name: 'Put lemons back' }).waitFor();
  // Chromium can let the first requests after an offline reload out while telling the page they failed, so what's
  // proved to go out later is a change made after it.
  await page.getByRole('button', { name: 'Got eggs' }).click();
  await page.getByRole('button', { name: 'Put eggs back' }).waitFor();

  step('back online on another page, the changes go out by themselves');
  await page.getByRole('link', { name: 'All lists' }).click();
  await page.waitForURL('**/lists');
  expect((await items(id)).includes('eggs'), 'the last tick is still waiting');
  await ctx.setOffline(false);
  await until(async () => (await items(id)).join() === 'eggs ✓,lemons ✓,rice', 'sent from the lists page');
  save('list', await api(`/api/lists/${id}`));

  step('put away without a connection keeps the changes; with one, it sends them first and says what went where');
  await page.getByRole('link', { name: /Market/ }).click();
  await page.getByRole('button', { name: 'Got rice' }).waitFor();
  await ctx.setOffline(true);
  await add('2 l milk');
  await page.getByRole('button', { name: 'Got milk' }).click();
  await page.getByRole('button', { name: 'Put away' }).click();
  await page.getByRole('alert').filter({ hasText: 'didn’t go through' }).waitFor();
  await page.getByRole('button', { name: 'Put milk back' }).waitFor();
  await shot('put-away-offline');
  await ctx.setOffline(false);
  await page.getByRole('button', { name: 'Put away' }).click();
  await page.getByText('3 items added to your').waitFor();
  await shot('put-away');
  expect((await items(id)).join() === 'rice', 'what was ticked left the list');
  expect((await api('/api/pantry')).some((i) => i.food === 'milk' && i.quantity === 2 && i.unit === 'l'), 'the milk ticked offline is in the pantry');
  await page.getByRole('link', { name: 'All lists' }).click();
  await page.waitForURL('**/lists');

  step('changes made by someone else are turned down, not taken as this account');
  const other = await page.request.post(`/api/lists/${id}`, { data: [{ op: 'add', id: 'x1', text: 'salt' }], headers: { 'x-ladlewell-user': 'someone-else' } });
  expect(other.status() === 409 && !(await items(id)).includes('salt'), 'refused with 409');

  step('changes to a list deleted meanwhile are given up, and it says so');
  await page.getByRole('link', { name: /Market/ }).click();
  await page.getByRole('button', { name: 'Got rice' }).waitFor();
  await ctx.setOffline(true);
  await page.getByRole('button', { name: 'Got rice' }).click();
  await post('/lists?/delete', { id });
  await ctx.setOffline(false);
  await page.getByRole('alert').filter({ hasText: 'couldn’t be saved' }).waitFor();
  await shot('deleted-list');
  const left = await page.evaluate((id) => Object.keys(localStorage).filter((k) => k.startsWith(`ladlewell:queue:${id}`)), id);
  expect(left.length === 0, 'nothing left in the queue');
};
