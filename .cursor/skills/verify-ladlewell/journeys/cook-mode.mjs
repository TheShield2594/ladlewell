// Feature: cook-mode (cook-open, cook-steps, cook-timer, cook-ingredients, cook-made).
export default async ({ page, step, shot, aria, api, save, expect }) => {
  step('recipe page -> Cook mode');
  await page.goto('/r/verify-tomato-soup');
  await shot('recipe-page');
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await page.waitForURL(/\/r\/verify-tomato-soup\/cook/);
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  const timer = page.getByRole('region', { name: 'Timer' });
  await timer.waitFor();
  await page.getByText('Soften the onion in the olive oil for 5 minutes.').waitFor();
  expect(await page.getByRole('button', { name: 'Previous step' }).isDisabled(), 'Previous step disabled on step 1');
  await aria('cook-step1');

  step('timer: Start, countdown moves');
  // The big clock has no role or label; it is the only element whose whole text is hh:mm:ss.
  const clock = () => page.getByText(/^\d\d:\d\d:\d\d$/).first().innerText();
  const t0 = await clock();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  await page.getByRole('button', { name: '+1 min' }).waitFor();
  const started = Date.now();
  await page.waitForTimeout(2500); // the countdown itself is the thing under test
  const t1 = await clock();
  const elapsed = Math.ceil((Date.now() - started) / 1000);
  await shot('timer-running');
  save('clock', { before_start: t0, after: t1, elapsed_s: elapsed });
  const secs = (s) => s.split(':').reduce((a, b) => a * 60 + Number(b), 0);
  expect(secs(t0) === 300 && secs(t1) < 300 && secs(t1) >= 300 - elapsed - 1, `5:00 timer counting down (${t0} -> ${t1} after ${elapsed}s)`);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Resume' }).waitFor();

  step('timer survives a reload, and Reset clears it for good');
  await page.reload();
  await page.getByRole('button', { name: 'Resume' }).waitFor();
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.getByRole('button', { name: 'Start' }).waitFor();
  expect(secs(await clock()) === 300, 'Reset puts the clock back to 5:00');
  await page.reload();
  await page.getByRole('button', { name: 'Start' }).waitFor();

  step('ingredients drawer');
  await page.getByRole('button', { name: 'Ingredients' }).click();
  const drawer = page.getByRole('dialog', { name: 'Ingredients' });
  await drawer.waitFor();
  for (const f of ['olive oil', 'onion', 'tomatoes', 'chicken stock', 'salt']) expect(await drawer.getByText(f).count() > 0, `drawer lists ${f}`);
  await shot('ingredients-drawer');
  await drawer.getByRole('button', { name: 'Close' }).click();
  await drawer.waitFor({ state: 'detached' });

  step('navigate: arrow key to step 2, dot to step 3');
  await page.keyboard.press('ArrowRight');
  await page.getByText('Add the tomatoes and stock and simmer for 20 minutes, then blend.').waitFor();
  await page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: 'Step 3' }).click();
  await page.getByText('Season with the salt and serve.').waitFor();
  expect(await page.getByRole('button', { name: 'Next step' }).first().isDisabled(), 'Next step disabled on last step');
  await shot('step3');

  step('Done · I made this');
  await page.getByRole('button', { name: 'Done · I made this' }).click();
  await page.getByText('Enjoy it. Logged in your journal.').waitFor();
  await shot('made-it');

  step('second view: recipe page journal and timeline');
  await page.getByRole('link', { name: 'Leave cook mode' }).click();
  await page.getByRole('heading', { level: 1, name: 'Verify Tomato Soup' }).waitFor();
  await page.getByText('Verify Cook made it').first().waitFor();
  await shot('recipe-journal');
  await page.goto('/timeline');
  await page.getByRole('heading', { level: 1, name: 'Timeline' }).waitFor();
  await page.getByText('1 entry').waitFor();
  await page.getByRole('link', { name: 'Verify Tomato Soup' }).first().waitFor();
  expect(await page.getByText('Verify Cook made it').count() === 1, 'timeline shows exactly one made-it entry');
  await aria('timeline', page.locator('main').first());
  await shot('timeline');
};
