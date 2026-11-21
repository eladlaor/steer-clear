/**
 * The destination picker through the real settings and pause pages, in
 * Chromium: pick a preset, see it named on the pause button, follow it to a
 * random results page, switch to your own address, and pick the feed preset
 * without access (the button then opens the site's news page).
 *
 *   node tools/destination_check.mjs
 *
 * Destination sites are stubbed, so nothing real is opened. The granted-access
 * half of the feed preset (a prompt headless Chromium cannot answer) stays
 * manual: pick "AI news (Hebrew)", allow access, press the pause button and
 * expect a letsai.co.il story from the last 14 days.
 */

import { launchExtension, seedDemoData } from './extension_harness.mjs';

const check = (ok, message) => {
  if (!ok) throw new Error(`[destination-check] FAILED: ${message}`);
  console.log(`  ok  ${message}`);
};
const radio = (value) => `input[type=radio][name="defaults-target-choice"][value="${value}"]`;
const waitStored = async (page, predicate, label) => {
  for (let i = 0; i < 50; i++) {
    if (predicate(await storedDefaults(page))) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`[destination-check] FAILED: storage never reached: ${label}`);
};
const storedDefaults = (page) =>
  page.evaluate(async () => (await chrome.storage.sync.get('settings')).settings.defaults);

const { context, base, close } = await launchExtension({ viewport: { width: 1280, height: 1000 } });
try {
  const opened = [];
  for (const host of ['https://hn.algolia.com/**', 'https://letsai.co.il/**', 'https://en.wikipedia.org/**']) {
    await context.route(host, (route) => {
      opened.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>stub</p>' });
    });
  }

  const page = await context.newPage();
  await page.goto(`${base}/options/options.html`);
  await seedDemoData(page, { sites: [{ pattern: 'example.com' }], events: [] });
  await page.reload();
  await page.waitForSelector(radio('random-article'));

  check(await page.isChecked(radio('random-article')), 'fresh install shows "Random article" selected');
  const nameField = page.locator('#defaults-targetName').locator('xpath=ancestor::div[contains(@class,"field")][1]');
  check(!(await nameField.isVisible()), 'the name field is hidden for a preset');

  await page.locator(`label:has(${radio('ai-discussion')})`).first().click();
  await waitStored(page, (d) => d.target.includes('hn.algolia.com'), 'HN preset');
  const afterPick = await storedDefaults(page);
  check(afterPick.targetName === '', 'picking a preset clears the name');
  await page.reload();
  await page.waitForSelector(radio('ai-discussion'));
  check(await page.isChecked(radio('ai-discussion')), 'the pick survives a reload');

  const pause = await context.newPage();
  await pause.goto(`${base}/blocked/blocked.html?from=${encodeURIComponent('https://example.com/')}`);
  await pause.waitForFunction(() => document.getElementById('go-target-label').textContent.trim() !== ' ');
  check((await pause.textContent('#go-target-label')).trim() === 'AI discussion', 'pause button reads "AI discussion"');
  await Promise.all([pause.waitForURL(/hn\.algolia\.com/), pause.click('#go-target')]);
  const pageParam = Number(new URL(pause.url()).searchParams.get('page'));
  check(Number.isInteger(pageParam) && pageParam >= 0 && pageParam < 33, `button opened a random HN page (page=${pageParam})`);

  await page.locator(`label:has(${radio('custom')})`).first().click();
  check(await nameField.isVisible(), 'the name field appears for your own address');
  await page.fill('#defaults-target', 'https://example.org/');
  await waitStored(page, (d) => d.target === 'https://example.org/', 'custom address');
  check(true, 'a typed address is saved');
  await page.reload();
  await page.waitForSelector(`${radio('custom')}:checked`, { state: 'attached', timeout: 5000 });
  check(await page.isChecked(radio('custom')), 'a custom address shows "Your own address" after reload');
  check((await page.inputValue('#defaults-target')) === 'https://example.org/', 'the address box keeps the address');

  // The feed preset: headless Chromium cannot answer the access prompt, so
  // this covers "choice saved, no access, button opens the news page".
  page.on('dialog', (d) => d.dismiss());
  await page.locator(`label:has(${radio('ai-news-hebrew')})`).first().click();
  await waitStored(page, (d) => d.target.includes('letsai.co.il'), 'letsai preset');
  check(true, 'the Hebrew AI news preset is saved even before access is answered');
  const pause2 = await context.newPage();
  await pause2.goto(`${base}/blocked/blocked.html?from=${encodeURIComponent('https://example.com/')}`);
  await pause2.waitForFunction(() => document.getElementById('go-target-label').textContent.trim() === 'AI news (Hebrew)');
  await Promise.all([pause2.waitForURL(/letsai\.co\.il/), pause2.click('#go-target')]);
  check(pause2.url() === 'https://letsai.co.il/articles/news-and-innovations/', 'without access the button opens the news page');
  console.log('[destination-check] all checks passed');
} finally {
  await close();
}
