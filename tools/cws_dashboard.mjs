/**
 * Drive the Chrome Web Store developer dashboard for the edits its API cannot
 * make: listing text, screenshots, promo tile and Privacy-tab justifications.
 *
 *   node tools/cws_dashboard.mjs open                  keep a dedicated Chrome open (run in background)
 *   node tools/cws_dashboard.mjs listing [--replace-images]
 *   node tools/cws_dashboard.mjs privacy
 *
 * Why a separate browser: Chrome forbids every extension, claude-in-chrome
 * included, from scripting Web Store pages ("The extensions gallery cannot be
 * scripted"). A Playwright-launched Chrome is not an extension, so it can.
 * `open` launches it with its own persistent profile (~/<CWS_BROWSER_PROFILE_DIR>)
 * and a DevTools port; the owner signs in by hand the first time and the
 * profile keeps the session. It prints `STATE SIGNED_IN` once the dashboard
 * loads. `listing` and `privacy` attach to that window, fill fields from
 * store/LISTING.md (unwrapped: the dashboard keeps every newline), press Save
 * draft and check for "Item saved". Neither ever presses Submit; submitting is
 * `node tools/cws_publish.mjs submit`.
 *
 * `--replace-images` removes every current screenshot (the dashboard asks
 * "cannot be undone"; the old images must exist in git first) and uploads
 * store/screenshots/1-5 and the small promo tile.
 *
 * Needs Playwright (`npm i -g playwright@1.64.0`) and Google Chrome.
 */

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';

import { ROOT } from './extension_harness.mjs';
import { listingBlock, unwrapForStore } from './listing_blocks.mjs';
import {
  CWS_BROWSER_PROFILE_DIR,
  CWS_DASHBOARD_URL,
  CWS_DEVTOOLS_PORT,
  CWS_ITEM_ID,
  CWS_PUBLISHER_ID,
} from './tool_constants.mjs';

const ITEM_URL = `${CWS_DASHBOARD_URL}/${CWS_PUBLISHER_ID}/${CWS_ITEM_ID}`;
const SCREENSHOTS = ['1-reminder', '2-breathing', '3-settings', '4-patterns', '5-popup'];
const PROMO_TILE = 'promo-small-440x280';
const SAVED_TOAST = 'Item saved.';
const CONFIRM_REMOVE = 'Are you sure that you want to remove this image?';
/** Privacy-tab textarea label → LISTING.md heading. */
const PRIVACY_FIELDS = Object.freeze({
  'Single purpose description': 'Single-purpose statement',
  'declarativeNetRequest justification': '`declarativeNetRequest`',
  'storage justification': '`storage`',
  'alarms justification': '`alarms`',
  'activeTab justification': '`activeTab`',
});
const UPLOAD_TIMEOUT_MS = 60000;
const STATE_POLL_MS = 2000;

/** Playwright from the global npm root (same convention as extension_harness). */
function playwright() {
  const require = createRequire(import.meta.url);
  const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
  return require(require.resolve('playwright', { paths: [ROOT, globalRoot] }));
}

const listing = () => readFileSync(path.join(ROOT, 'store', 'LISTING.md'), 'utf8');
const image = (name) => path.join(ROOT, 'store', 'screenshots', `${name}.png`);

/** Launch the dedicated, visible Chrome and report sign-in state until it closes. */
async function open() {
  const { chromium } = playwright();
  const context = await chromium.launchPersistentContext(path.join(homedir(), CWS_BROWSER_PROFILE_DIR), {
    channel: 'chrome',
    headless: false,
    viewport: null,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [`--remote-debugging-port=${CWS_DEVTOOLS_PORT}`, '--disable-blink-features=AutomationControlled'],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${CWS_DASHBOARD_URL}/${CWS_PUBLISHER_ID}`);
  console.log('READY browser open');
  let last = '';
  setInterval(() => {
    const url = page.isClosed() ? '' : page.url();
    const state = url.startsWith(CWS_DASHBOARD_URL) ? 'SIGNED_IN' : url.includes('accounts.google.com') ? 'SIGN_IN_PAGE' : 'OTHER';
    if (state !== last) console.log(`STATE ${state} ${url.split('?')[0]}`);
    last = state;
  }, STATE_POLL_MS);
  context.on('close', () => {
    console.log('DIED browser closed');
    process.exit(0);
  });
}

/** Attach to the window `open` started and load one of the item's edit pages. */
async function attach(tab) {
  const { chromium } = playwright();
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CWS_DEVTOOLS_PORT}`).catch((error) => {
    throw new Error(`cws_dashboard: no dashboard window on port ${CWS_DEVTOOLS_PORT}; run "open" first (${error.message})`);
  });
  const page = browser.contexts()[0].pages()[0];
  await page.goto(`${ITEM_URL}/${tab}`, { waitUntil: 'networkidle' });
  if (!page.url().startsWith(ITEM_URL)) {
    throw new Error(`cws_dashboard: not signed in (landed on ${page.url().split('?')[0]}); sign in in the dashboard window`);
  }
  return { browser, page };
}

/** Fill a textarea and verify the dashboard kept exactly that text. */
async function fillExact(locator, text, what) {
  await locator.fill(text);
  const kept = await locator.inputValue();
  if (kept !== text) throw new Error(`cws_dashboard: ${what} holds ${kept.length} chars, expected ${text.length}`);
  console.log(`ok ${what} (${text.length} chars)`);
}

async function saveDraft(page) {
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText(SAVED_TOAST).waitFor({ timeout: UPLOAD_TIMEOUT_MS });
  console.log(`ok ${SAVED_TOAST}`);
}

async function fillListing(replaceImages) {
  const { browser, page } = await attach('edit');
  try {
    const box = page.locator('textarea');
    if ((await box.count()) !== 1) throw new Error('cws_dashboard: expected one Description box on the Store listing tab');
    await fillExact(box, unwrapForStore(listingBlock(listing(), 'Detailed description')), 'Description');

    if (replaceImages) {
      const shots = () => page.locator('img[alt^="Screenshot"]').count();
      for (let n = await shots(); n > 0; n = await shots()) {
        await page.locator(`[aria-label="Remove image Screenshot ${n}"]`).click();
        await page.getByRole('dialog').filter({ hasText: CONFIRM_REMOVE }).getByRole('button', { name: 'Remove', exact: true }).click();
        await page.waitForFunction((k) => document.querySelectorAll('img[alt^="Screenshot"]').length < k, n);
      }
      const inputs = page.locator('input[type=file]');
      const slot = async (label) => {
        for (let i = 0; i < (await inputs.count()); i += 1) {
          const context = await inputs.nth(i).evaluate((el) => el.closest('section, div[class]')?.parentElement?.innerText ?? '');
          if (context.includes(label)) return inputs.nth(i);
        }
        throw new Error(`cws_dashboard: no upload slot labelled "${label}"`);
      };
      const screenshotSlot = await slot('Screenshots');
      for (const [i, name] of SCREENSHOTS.entries()) {
        await screenshotSlot.setInputFiles(image(name));
        await page.waitForFunction((k) => document.querySelectorAll('img[alt^="Screenshot"]').length >= k, i + 1, { timeout: UPLOAD_TIMEOUT_MS });
        console.log(`ok uploaded ${name}.png`);
      }
      if ((await page.locator('img[alt="Small promo tile"]').count()) === 0) {
        await (await slot('Small promo tile')).setInputFiles(image(PROMO_TILE));
        await page.locator('img[alt="Small promo tile"]').waitFor({ timeout: UPLOAD_TIMEOUT_MS });
        console.log(`ok uploaded ${PROMO_TILE}.png`);
      }
    }
    await saveDraft(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

async function fillPrivacy() {
  const { browser, page } = await attach('edit/privacy');
  try {
    const md = listing();
    for (const [label, heading] of Object.entries(PRIVACY_FIELDS)) {
      // The dashboard's accessible names repeat the label and append a counter.
      const name = new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      const box = page.getByRole('textbox', { name });
      if ((await box.count()) !== 1) throw new Error(`cws_dashboard: expected one "${label}" box, found ${await box.count()}`);
      await fillExact(box, unwrapForStore(listingBlock(md, heading)), label);
    }
    await saveDraft(page);
  } finally {
    await browser.close().catch(() => {});
  }
}

const [command, ...flags] = process.argv.slice(2);
const commands = {
  open: () => open(),
  listing: () => fillListing(flags.includes('--replace-images')),
  privacy: () => fillPrivacy(),
};
if (!commands[command]) {
  console.error(`usage: node tools/cws_dashboard.mjs ${Object.keys(commands).join('|')} [--replace-images]`);
  process.exitCode = 2;
} else {
  commands[command]().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
