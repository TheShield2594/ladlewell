#!/usr/bin/env node
// Run a journey against this run's instance with the seeded session.
// Usage: scripts/drive.mjs journeys/<name>.mjs   (env RUN_ID optional; HEADED=1 to watch)
// A journey exports `default async ({ page, url, state, step, shot, aria, api, save, expect })`.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { resolve, basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Playwright is resolved like require() does (NODE_PATH / global install), since ESM ignores NODE_PATH.
const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.VERIFY_ROOT ?? resolve(here, '../../../../.verify');
const runId = process.env.RUN_ID ?? readFileSync(join(root, 'latest'), 'utf8').trim();
const state = JSON.parse(readFileSync(join(root, runId, 'state.json'), 'utf8'));
const journeyPath = resolve(process.argv[2] ?? '');
const name = basename(journeyPath, '.mjs');
const out = join(root, runId, 'evidence', name);
mkdirSync(out, { recursive: true });
const log = join(out, 'journey.log');
writeFileSync(log, `journey ${name} run ${runId} url ${state.URL} rev ${state.GIT_REV} at ${new Date().toISOString()}\n`);
const note = (s) => { console.log(s); appendFileSync(log, s + '\n'); };

const browser = await chromium.launch({ headless: !process.env.HEADED });
const context = await browser.newContext({ baseURL: state.URL, storageState: existsSync(state.STORAGE) ? state.STORAGE : undefined /* signed out after SEED=0 */, viewport: { width: 1280, height: 900 }, locale: 'en-US' });
const page = await context.newPage();
page.on('console', (m) => m.type() === 'error' && note(`console.error: ${m.text()}`));
page.on('pageerror', (e) => note(`pageerror: ${e.message}`));
page.on('dialog', (d) => { note(`dialog accepted: ${d.message()}`); d.accept(); });
let n = 0;
const tag = (label) => `${String(++n).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
const helpers = {
  page, url: state.URL, state,
  step: (s) => note(`STEP ${s}`),
  shot: async (label) => { const f = join(out, tag(label) + '.png'); await page.screenshot({ path: f, fullPage: true }); note(`shot ${f}`); },
  aria: async (label, locator = page.locator('body')) => { const f = join(out, tag(label) + '.aria.yml'); writeFileSync(f, await locator.ariaSnapshot()); note(`aria ${f}`); },
  // Read-only second view of stored state, through the same session.
  api: async (path) => { const r = await context.request.get(path); const body = await r.json(); return body; },
  save: (label, data) => { const f = join(out, tag(label) + '.json'); writeFileSync(f, JSON.stringify(data, null, 2)); note(`saved ${f}`); },
  expect: (cond, msg) => { if (!cond) throw new Error(`ASSERT FAILED: ${msg}`); note(`PASS ${msg}`); }
};
let code = 0;
try {
  const mod = await import(pathToFileURL(journeyPath).href);
  await mod.default(helpers);
  note(`RESULT PASS ${name}`);
} catch (e) {
  code = 1;
  note(`RESULT FAIL ${name}: ${e.message}`);
  await page.screenshot({ path: join(out, 'failure.png'), fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}
console.log(`evidence: ${out}`);
process.exit(code);
