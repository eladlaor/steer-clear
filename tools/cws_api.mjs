/**
 * Chrome Web Store API v2 client: upload a package and submit it for review.
 *
 * Reference: https://developer.chrome.com/docs/webstore/using-api (v2).
 * The API changes the package only; listing text, screenshots and the
 * Privacy tab still change in the developer dashboard.
 *
 * Pure apart from the injected `fetch` and `sleep`, so the tests drive it
 * without a network. Every unexpected answer throws, naming the call.
 */

export const CWS_SCOPE = 'https://www.googleapis.com/auth/chromewebstore';

const API_ROOT = 'https://chromewebstore.googleapis.com';

export const UploadState = Object.freeze({
  SUCCEEDED: 'SUCCEEDED',
  IN_PROGRESS: 'IN_PROGRESS',
  FAILED: 'FAILED',
  NOT_FOUND: 'NOT_FOUND',
});

/** Publish states that mean "submitted"; anything else is a failure. */
const SUBMITTED_STATES = Object.freeze(['PENDING_REVIEW', 'STAGED', 'PUBLISHED', 'PUBLISHED_TO_TESTERS']);

const DEFAULT_MAX_POLLS = 30;
const POLL_INTERVAL_MS = 10000;

/**
 * @param {string} value
 * @param {string} what
 */
function requireText(value, what) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`cws_api: ${what} is required`);
  }
}

/**
 * One API call; returns the parsed JSON or throws with the API's message.
 *
 * @param {Function} fetch
 * @param {string} label Names the call in errors.
 * @param {string} url
 * @param {object} init
 * @returns {Promise<object>}
 */
async function call(fetch, label, url, init) {
  const response = await fetch(url, init);
  const text = await response.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  if (!response.ok) {
    const message = body.error?.message ?? body.raw ?? text;
    throw new Error(`cws_api ${label}: HTTP ${response.status}: ${message}`);
  }
  return body;
}

/**
 * Upload `zipBytes`, wait until the store has processed it, check its
 * version, then submit it for review.
 *
 * @param {{fetch: Function, token: string, publisherId: string, itemId: string,
 *   zipBytes: Uint8Array, version: string, sleep?: (ms: number) => Promise<void>,
 *   maxPolls?: number}} options
 * @returns {Promise<{version: string, state: string}>}
 */
export async function releaseToStore({
  fetch,
  token,
  publisherId,
  itemId,
  zipBytes,
  version,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxPolls = DEFAULT_MAX_POLLS,
}) {
  requireText(token, 'token');
  requireText(publisherId, 'publisherId');
  requireText(itemId, 'itemId');
  requireText(version, 'version');
  if (!(zipBytes instanceof Uint8Array) || zipBytes.length === 0) {
    throw new Error('cws_api: zip bytes are required');
  }

  const name = `publishers/${publisherId}/items/${itemId}`;
  const auth = { Authorization: `Bearer ${token}` };

  const upload = await call(fetch, 'upload', `${API_ROOT}/upload/v2/${name}:upload`, {
    method: 'POST',
    headers: auth,
    body: zipBytes,
  });

  let uploadedVersion = upload.crxVersion;
  if (upload.uploadState === UploadState.IN_PROGRESS) {
    uploadedVersion = await waitForUpload({ fetch, auth, name, sleep, maxPolls });
  } else if (upload.uploadState !== UploadState.SUCCEEDED) {
    throw new Error(`cws_api: upload failed with state ${upload.uploadState}`);
  }

  if (uploadedVersion !== undefined && uploadedVersion !== version) {
    throw new Error(`cws_api: the store received version ${uploadedVersion}, expected ${version}`);
  }

  const published = await call(fetch, 'publish', `${API_ROOT}/v2/${name}:publish`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH', blockOnWarnings: true }),
  });
  if (!SUBMITTED_STATES.includes(published.state)) {
    throw new Error(`cws_api: publish returned state ${published.state}`);
  }
  return { version, state: published.state };
}

/**
 * Poll fetchStatus until the last async upload leaves IN_PROGRESS.
 *
 * @returns {Promise<string|undefined>} The processed package's version, when reported.
 */
async function waitForUpload({ fetch, auth, name, sleep, maxPolls }) {
  for (let poll = 1; poll <= maxPolls; poll += 1) {
    await sleep(POLL_INTERVAL_MS);
    const status = await fetchStatus({ fetch, auth, name });
    const state = status.lastAsyncUploadState;
    if (state === UploadState.SUCCEEDED) {
      return status.submittedItemRevisionStatus?.distributionChannels?.[0]?.crxVersion;
    }
    if (state !== UploadState.IN_PROGRESS) {
      throw new Error(`cws_api: upload failed with state ${state}`);
    }
  }
  throw new Error(`cws_api: upload still in progress after ${maxPolls} checks`);
}

/**
 * The item's status: review state of the submitted and published revisions.
 *
 * @returns {Promise<object>}
 */
export async function fetchStatus({ fetch, auth, name }) {
  return call(fetch, 'fetchStatus', `${API_ROOT}/v2/${name}:fetchStatus`, { method: 'GET', headers: auth });
}
