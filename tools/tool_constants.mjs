/**
 * Constants shared by the developer tools in tools/. Nothing here ships in the
 * extension; extension constants live in src/constants.js.
 */

/** Packages the build produces. Edge installs the chrome package. */
export const BuildTarget = Object.freeze({
  CHROME: 'chrome',
  FIREFOX: 'firefox',
});

/** Directory names relative to the repository root. */
export const SRC_DIR_NAME = 'src';
export const DIST_DIR_NAME = 'dist';

/** Zip names are `<prefix>-<target>-<version>.zip`. */
export const ZIP_NAME_PREFIX = 'steer-clear';

/** The file every store expects at the zip root. */
export const MANIFEST_FILE_NAME = 'manifest.json';

/** Files under src/ that are notes for developers, not part of the extension. */
export const EXCLUDED_FILE_SUFFIXES = Object.freeze(['.md']);
export const EXCLUDED_FILE_NAMES = Object.freeze(['.DS_Store']);

/** A common small-phone viewport, in CSS px. Every page must work at this size. */
export const MOBILE_VIEWPORT = Object.freeze({ width: 360, height: 740 });

/** Smallest tap target, in CSS px (WCAG 2.5.5 AAA, Apple and Android guidance). */
export const MIN_TOUCH_TARGET_PX = 44;

/*
 * Chrome Web Store releases (tools/cws_publish.mjs, .github/workflows/release.yml).
 * None of these is a secret: access comes from a short-lived token for the
 * service account, minted keylessly by GitHub or by the owner's gcloud login.
 */

/** The Steer Clear item (same as its extension id). */
export const CWS_ITEM_ID = 'fooahacimdgjcfoofpijkpmgiaghinbn';

/** Developer dashboard → Publisher → Settings. */
export const CWS_PUBLISHER_ID = '810ec431-5ba8-4d5a-b5f2-4c5d0eb21135';

/** The robot account listed under dashboard → PUBLISHER → Settings → Service account. */
export const CWS_SERVICE_ACCOUNT = 'cws-publisher@steer-clear-release.iam.gserviceaccount.com';

/*
 * Developer-dashboard automation (tools/cws_dashboard.mjs). The Web Store API
 * cannot change listing text, screenshots or privacy answers, and Chrome
 * forbids extensions (claude-in-chrome) from scripting Web Store pages, so a
 * dedicated Playwright-driven Chrome with its own persistent profile does it.
 * The owner signs in by hand once; the profile keeps the session.
 */
export const CWS_DASHBOARD_URL = 'https://chrome.google.com/webstore/devconsole';
export const CWS_BROWSER_PROFILE_DIR = '.cache/steer-clear-cws-browser';
export const CWS_DEVTOOLS_PORT = 9333;
