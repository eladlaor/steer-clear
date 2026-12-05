/**
 * Upload the built Chrome package to the Chrome Web Store and submit it for
 * review, or report the item's review status.
 *
 *   node tools/cws_publish.mjs publish [--impersonate]   upload, then submit
 *   node tools/cws_publish.mjs upload  [--impersonate]   upload only (draft)
 *   node tools/cws_publish.mjs submit  [--impersonate]   submit the saved draft
 *   node tools/cws_publish.mjs status  [--impersonate]
 *
 * `upload` then `submit` lets listing or privacy edits be saved in the
 * dashboard in between (it shows fields for a new permission only once the
 * package that adds it is uploaded).
 *
 * The token comes from CWS_ACCESS_TOKEN (GitHub's release workflow sets it),
 * or with --impersonate from the owner's gcloud login, impersonating the
 * release service account. The package is dist/steer-clear-chrome-<version>.zip
 * for the version in src/manifest.json; run tools/build.mjs first. Under
 * GitHub Actions the pushed tag must be v<version>.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CWS_SCOPE, fetchStatus, submitForReview, uploadPackage, versionInStore } from './cws_api.mjs';
import {
  BuildTarget,
  CWS_ITEM_ID,
  CWS_PUBLISHER_ID,
  CWS_SERVICE_ACCOUNT,
  DIST_DIR_NAME,
  MANIFEST_FILE_NAME,
  SRC_DIR_NAME,
  ZIP_NAME_PREFIX,
} from './tool_constants.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const Command = Object.freeze({ PUBLISH: 'publish', UPLOAD: 'upload', SUBMIT: 'submit', STATUS: 'status' });

const IAM_CREDENTIALS_URL = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts';

/**
 * The access token: CWS_ACCESS_TOKEN, or with `impersonate` a token for the
 * release service account minted with the owner's gcloud login. The IAM
 * Credentials API is called directly because `gcloud auth print-access-token
 * --impersonate-service-account` ignores `--scopes`.
 */
async function accessToken(impersonate) {
  if (!impersonate) {
    const token = process.env.CWS_ACCESS_TOKEN;
    if (!token) throw new Error('cws_publish: set CWS_ACCESS_TOKEN or pass --impersonate');
    return token;
  }
  const ownerToken = execFileSync('gcloud', ['auth', 'print-access-token'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  const response = await fetch(`${IAM_CREDENTIALS_URL}/${CWS_SERVICE_ACCOUNT}:generateAccessToken`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: [CWS_SCOPE] }),
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(`cws_publish: minting a token for ${CWS_SERVICE_ACCOUNT} failed: HTTP ${response.status}: ${body.error?.message}`);
  }
  return body.accessToken;
}

/** The manifest version; under GitHub Actions it must match the pushed tag. */
function releaseVersion() {
  const { version } = JSON.parse(readFileSync(path.join(ROOT, SRC_DIR_NAME, MANIFEST_FILE_NAME), 'utf8'));
  const tag = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : null;
  if (tag && tag !== `v${version}`) {
    throw new Error(`cws_publish: tag ${tag} does not match manifest version ${version}`);
  }
  return version;
}

async function main() {
  const [command = Command.PUBLISH, ...flags] = process.argv.slice(2);
  if (!Object.values(Command).includes(command)) {
    throw new Error(`cws_publish: unknown command "${command}"; use ${Object.values(Command).join(' or ')}`);
  }
  if (!CWS_PUBLISHER_ID) {
    throw new Error('cws_publish: CWS_PUBLISHER_ID in tools/tool_constants.mjs is empty (dashboard → Publisher → Settings)');
  }
  const token = await accessToken(flags.includes('--impersonate'));

  if (command === Command.STATUS) {
    const status = await fetchStatus({
      fetch,
      auth: { Authorization: `Bearer ${token}` },
      name: `publishers/${CWS_PUBLISHER_ID}/items/${CWS_ITEM_ID}`,
    });
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  const item = { fetch, token, publisherId: CWS_PUBLISHER_ID, itemId: CWS_ITEM_ID };

  // A release whose listing changed was uploaded and submitted by hand
  // before its tag; the tag's run then has nothing left to do.
  if (command === Command.PUBLISH) {
    const version = releaseVersion();
    const status = await fetchStatus({
      fetch,
      auth: { Authorization: `Bearer ${token}` },
      name: `publishers/${CWS_PUBLISHER_ID}/items/${CWS_ITEM_ID}`,
    });
    const state = versionInStore(status, version);
    if (state) {
      console.log(`[cws-publish] version ${version} is already in the store (${state}); nothing to do`);
      return;
    }
  }

  if (command !== Command.SUBMIT) {
    const version = releaseVersion();
    const zipPath = path.join(ROOT, DIST_DIR_NAME, `${ZIP_NAME_PREFIX}-${BuildTarget.CHROME}-${version}.zip`);
    if (!existsSync(zipPath)) throw new Error(`cws_publish: ${zipPath} not found; run node tools/build.mjs`);
    console.log(`[cws-publish] uploading ${path.basename(zipPath)}`);
    await uploadPackage({ ...item, zipBytes: new Uint8Array(readFileSync(zipPath)), version });
    console.log(`[cws-publish] version ${version} uploaded as the draft package`);
  }
  if (command !== Command.UPLOAD) {
    const { state } = await submitForReview(item);
    console.log(`[cws-publish] submitted for review: ${state}`);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
});
