// Feature: cook-mode (cook-timer, cook-made): timers across the whole app, and a last step that has one.
export default async ({ page, url, step, shot, api, expect }) => {
  // Counts chimes: each is three oscillators.
  await page.addInitScript(() => {
    window.__tones = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...a) { window.__tones++; return start.apply(this, a); };
  });
  const make = (body) => page.request.post('/api/recipes', { data: body, headers: { origin: url } }).then((r) => r.json());
  const quick = await make({ name: 'Käsesuppe', servings: 2, ingredients: ['200 g Käse', '1 EL Öl', '1 Ei'], steps: ['Den Käse in einem Topf schmelzen.', 'Simmer for 45 seconds.', 'Das Öl erhitzen, simmer for 4 seconds.'] });

  step('a timer under a minute says so in seconds');
  await page.goto(`/r/${quick.slug}`);
  await page.getByRole('link', { name: '45s timer' }).waitFor();
  await page.getByRole('link', { name: '4s timer' }).click();
  await page.getByText('Das Öl erhitzen').waitFor();

  step('the step’s ingredients are found by their letters, and only those');
  const uses = page.locator('ul.uses li');
  expect((await uses.allInnerTexts()).join('|').includes('Öl') && (await uses.count()) === 1, 'step 3 uses Öl alone');

  step('Arrow Down scrolls; it does not turn the page');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(300);
  expect(await page.getByText('Das Öl erhitzen').isVisible(), 'still on step 3');

  step('the last step offers Done beside its timer');
  const done = page.getByRole('button', { name: 'Done · I made this' });
  await done.waitFor();

  step('a timer goes on, and sounds, after leaving cook mode');
  await page.getByRole('button', { name: 'Start' }).click();
  await shot('last-step-running');
  await page.getByRole('link', { name: 'Leave cook mode' }).click();
  const dock = page.getByRole('list', { name: 'Timer' });
  await dock.getByText('Käsesuppe · Step 3').waitFor();
  await page.getByRole('link', { name: 'Plan' }).first().click();
  await page.waitForURL('**/plan');
  await dock.getByText('Käsesuppe · Step 3').waitFor();
  await shot('dock');
  await page.getByRole('status').filter({ hasText: 'Käsesuppe, Step 3 timer is done' }).waitFor({ state: 'attached', timeout: 8000 });
  expect((await page.evaluate(() => window.__tones)) === 3, 'one chime, on the plan page');
  await shot('dock-done');

  step('its chip leads back to the step, where +1 min starts it again');
  await dock.getByRole('link').click();
  await page.getByText('Das Öl erhitzen').waitFor();
  await page.getByRole('button', { name: '+1 min' }).click();
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  const clock = await page.getByText(/^\d\d:\d\d:\d\d$/).first().innerText();
  expect(/^00:0(1:00|0:5\d)$/.test(clock), `counting down from a minute (${clock})`);

  step('another recipe’s cook mode shows it and opens it');
  await page.goto('/r/verify-tomato-soup/cook');
  await page.getByRole('link', { name: /Käsesuppe · Step 3/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Käsesuppe' }).waitFor();
  await page.getByText('Das Öl erhitzen').waitFor();

  step('two tabs, one chime');
  const other = await page.context().newPage();
  await other.addInitScript(() => { window.__tones = 0; const s = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__tones++; return s.apply(this, a); }; });
  await other.goto('/pantry');
  await page.bringToFront();
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.evaluate(() => (window.__tones = 0));
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Reset' }).and(page.locator('.big')).waitFor({ timeout: 8000 });
  await page.waitForTimeout(1600);
  const tones = [await page.evaluate(() => window.__tones), await other.evaluate(() => window.__tones)];
  expect(tones[0] === 3 && tones[1] === 0, `the tab that can sound did, the other didn’t (${tones})`);
  await other.getByRole('list', { name: 'Timer' }).getByText('00:00:00').waitFor();
  await other.close();

  step('Done logs it');
  await done.click();
  await page.getByText('Enjoy it. Logged in your journal.').waitFor();
};
