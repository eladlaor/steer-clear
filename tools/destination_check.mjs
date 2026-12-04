/**
 * The "Send me to" dropdown on the real settings page, in Chromium
 * (knowledge/plans/DESTINATION_PRESETS.md, browser acceptance tests 1-4).
 *
 *   node tools/destination_check.mjs
 *
 * Needs Playwright (see extension_harness.mjs). Checks that a fresh profile
 * shows the Wikipedia preset, that picking Hacker News saves its address and
 * name and the pause page's button follows, that a custom address saves and
 * survives a reload, and that a site's own preset clears back to the default.
 */

import { launchExtension, seedDemoData } from './extension_harness.mjs';

const OPTIONS_PAGE = 'options/options.html';
const PAUSE_PAGE = 'blocked/blocked.html';
const SITE = 'reddit.com';
const CUSTOM_ADDRESS = 'https://example.com/';
const SAVE_WAIT_MS = 5000;
const DEMO = { sites: [{ pattern: SITE }], events: [] };

/**
 * @param {boolean} ok
 * @param {string} message
 */
function check(ok, message) {
  if (!ok) throw new Error(`[destination-check] FAILED: ${message}`);
  console.log(`  ok  ${message}`);
}

/** The stored defaults, as the page sees them. */
const storedDefaults = (page) => page.evaluate(async () => (await chrome.storage.sync.get('settings')).settings.defaults);

/** The only site's stored overrides. */
const storedOverrides = (page) =>
  page.evaluate(async () => {
    const items = await chrome.storage.sync.get(null);
    return Object.entries(items).find(([key]) => key.startsWith('site:'))[1].overrides;
  });

/** Wait until `read(page)` satisfies `predicate`, or fail naming `what`. */
async function waitForStored(page, read, predicate, what) {
  const deadline = Date.now() + SAVE_WAIT_MS;
  while (Date.now() < deadline) {
    if (predicate(await read(page))) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`[destination-check] FAILED: timed out waiting for ${what}`);
}

/** The pause page's destination button for SITE. */
async function pauseButton(context, base) {
  const pause = await context.newPage();
  await pause.goto(`${base}/${PAUSE_PAGE}?from=${encodeURIComponent(`https://${SITE}/`)}`);
  await pause.waitForFunction(() => document.getElementById('go-target').getAttribute('href') !== '#');
  const button = {
    href: await pause.locator('#go-target').getAttribute('href'),
    label: (await pause.locator('#go-target-label').textContent()).trim(),
  };
  await pause.close();
  return button;
}

async function main() {
  const { context, base, close } = await launchExtension({});
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => {
      throw new Error(`[destination-check] page error: ${error.message}`);
    });
    await page.goto(`${base}/${OPTIONS_PAGE}`);
    await seedDemoData(page, DEMO);
    await page.reload();
    await page.waitForSelector('.site');

    console.log('1 a fresh profile shows the Wikipedia preset');
    check((await page.locator('#defaults-target').inputValue()) === 'wikipedia-random', 'Wikipedia is selected');
    check(await page.locator('#defaults-target-custom').isHidden(), 'the address field is hidden');

    console.log('2 Hacker News saves its address and name; the pause page follows');
    await page.selectOption('#defaults-target', 'hacker-news-best');
    await waitForStored(page, storedDefaults, (d) => d.target === 'https://news.ycombinator.com/best', 'the Hacker News address');
    const defaults = await storedDefaults(page);
    check(defaults.targetName === 'Hacker News', `the name is saved ("${defaults.targetName}")`);
    const button = await pauseButton(context, base);
    check(button.label === 'Hacker News', `the button reads "${button.label}"`);
    check(button.href === 'https://news.ycombinator.com/best', `the button opens ${button.href}`);

    console.log('3 a custom address saves and survives a reload');
    await page.selectOption('#defaults-target', 'custom');
    check(await page.locator('#defaults-target-custom').isVisible(), 'the address field appears');
    await page.fill('#defaults-target-custom', CUSTOM_ADDRESS);
    await waitForStored(page, storedDefaults, (d) => d.target === CUSTOM_ADDRESS, 'the custom address');
    await page.reload();
    await page.waitForSelector('.site');
    check((await page.locator('#defaults-target').inputValue()) === 'custom', '"Custom address" is selected after reload');
    check((await page.locator('#defaults-target-custom').inputValue()) === CUSTOM_ADDRESS, 'the field holds the address');

    console.log('4 a site picks xkcd, then goes back to the default');
    await page.click('.site-expand');
    const siteSelect = page.locator('.site-settings select[id$="-target"]');
    await siteSelect.selectOption('xkcd-random');
    await waitForStored(page, storedOverrides, (o) => o.target === 'https://c.xkcd.com/random/comic/' && o.targetName === 'xkcd', 'the site override');
    const field = page.locator('.site-settings .field-destination');
    check((await field.locator('.field-tag').textContent()) === 'This site', 'the tag reads "This site"');
    await field.locator('.use-default').click();
    await waitForStored(page, storedOverrides, (o) => !('target' in o) && !('targetName' in o), 'both overrides to clear');
    check(true, '"Use default" cleared the address and the name');
    console.log('[destination-check] all checks passed');
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
});
