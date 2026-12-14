// Feature: trash (recipe-delete, undo, restore, delete for good).
// Delete the seeded soup -> library offers Undo -> undo -> delete again -> Trash page -> Restore -> delete -> Delete for good.
export default async ({ page, step, shot, aria, api, save, expect }) => {
  const SLUG = 'verify-tomato-soup';
  const status = async (path) => (await page.request.get(path)).status();
  const del = async () => {
    await page.goto(`/r/${SLUG}`);
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.waitForURL(/\?trashed=/);
  };

  step('Delete from the recipe page: no prompt, the library offers Undo');
  await del();
  const notice = page.getByRole('status').filter({ hasText: 'is in the trash' });
  await notice.waitFor();
  expect(await status(`/api/recipes/${SLUG}`) === 404, 'the API no longer serves the trashed recipe');
  const list = await api('/api/recipes?limit=200');
  expect(!(list.items ?? list).some((r) => r.slug === SLUG), 'the library leaves it out');
  await shot('undo-notice');

  step('Undo brings it straight back');
  await notice.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  expect((await api(`/api/recipes/${SLUG}`)).slug === SLUG, 'restored recipe is served again');

  step('Delete again; the Trash page lists it and restores it');
  await del();
  await page.goto('/trash');
  const row = page.getByRole('listitem').filter({ hasText: 'Verify Tomato Soup' });
  await row.waitFor();
  expect(/30 days left/.test(await row.innerText()), 'shows 30 days left');
  await aria('trash', page.locator('main').first());
  await shot('trash');
  await row.getByRole('button', { name: 'Restore' }).click();
  await page.getByText('The trash is empty.').waitFor();
  expect(await status(`/r/${SLUG}`) === 200, 'recipe page opens again after Restore');

  step('Delete for good');
  await del();
  await page.goto('/trash');
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await page.getByText('The trash is empty.').waitFor();
  expect(await status(`/api/recipes/${SLUG}`) === 404, 'gone for good');
  save('trash-after-purge', await page.locator('main').innerText());
};
