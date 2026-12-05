/**
 * Unit tests for the Chrome Web Store API v2 client used by releases.
 * Every request goes to a fake fetch; nothing touches the network.
 * Run: node --test tests/unit/
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CWS_SCOPE, releaseToStore, submitForReview, uploadPackage, versionInStore } from '../../tools/cws_api.mjs';

const ITEM = { publisherId: 'pub-1', itemId: 'abcdefghijklmnopabcdefghijklmnop' };
const NAME = `publishers/${ITEM.publisherId}/items/${ITEM.itemId}`;
const ZIP = new Uint8Array([80, 75, 3, 4]);
const noSleep = async () => {};

/**
 * A fake fetch answering from a queue, recording every request.
 *
 * @param {Array<{status?: number, body: object}>} answers
 */
function fakeFetch(answers) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body });
    const next = answers.shift();
    if (!next) throw new Error(`unexpected request ${init.method} ${url}`);
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  };
  return { fetch, calls };
}

const release = (fetch, extra = {}) =>
  releaseToStore({ fetch, token: 'tok', ...ITEM, zipBytes: ZIP, version: '2.0.1', sleep: noSleep, ...extra });

test('the write scope is the documented Chrome Web Store scope', () => {
  assert.equal(CWS_SCOPE, 'https://www.googleapis.com/auth/chromewebstore');
});

test('a synchronous upload is followed by a publish that blocks on warnings', async () => {
  const { fetch, calls } = fakeFetch([
    { body: { name: NAME, uploadState: 'SUCCEEDED', crxVersion: '2.0.1' } },
    { body: { name: NAME, state: 'PENDING_REVIEW' } },
  ]);
  const result = await release(fetch);
  assert.deepEqual(result, { version: '2.0.1', state: 'PENDING_REVIEW' });

  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, `https://chromewebstore.googleapis.com/upload/v2/${NAME}:upload`);
  assert.equal(calls[0].headers.Authorization, 'Bearer tok');
  assert.equal(calls[0].body, ZIP);

  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].url, `https://chromewebstore.googleapis.com/v2/${NAME}:publish`);
  assert.deepEqual(JSON.parse(calls[1].body), { publishType: 'DEFAULT_PUBLISH', blockOnWarnings: true });
});

test('an upload still in progress is polled until it succeeds', async () => {
  const { fetch, calls } = fakeFetch([
    { body: { name: NAME, uploadState: 'IN_PROGRESS' } },
    { body: { name: NAME, lastAsyncUploadState: 'IN_PROGRESS' } },
    {
      body: {
        name: NAME,
        lastAsyncUploadState: 'SUCCEEDED',
        submittedItemRevisionStatus: { state: 'DRAFT', distributionChannels: [{ crxVersion: '2.0.1' }] },
      },
    },
    { body: { name: NAME, state: 'PENDING_REVIEW' } },
  ]);
  await release(fetch);
  assert.equal(calls[1].url, `https://chromewebstore.googleapis.com/v2/${NAME}:fetchStatus`);
  assert.equal(calls[1].method, 'GET');
  assert.equal(calls.length, 4);
});

test('a failed upload stops before publishing', async () => {
  const { fetch, calls } = fakeFetch([{ body: { name: NAME, uploadState: 'FAILED' } }]);
  await assert.rejects(release(fetch), /upload failed.*FAILED/);
  assert.equal(calls.length, 1);
});

test('an async upload that fails or vanishes stops before publishing', async () => {
  for (const state of ['FAILED', 'NOT_FOUND']) {
    const { fetch } = fakeFetch([
      { body: { uploadState: 'IN_PROGRESS' } },
      { body: { lastAsyncUploadState: state } },
    ]);
    await assert.rejects(release(fetch), new RegExp(state));
  }
});

test('an upload that never finishes times out', async () => {
  const answers = [{ body: { uploadState: 'IN_PROGRESS' } }];
  for (let i = 0; i < 3; i += 1) answers.push({ body: { lastAsyncUploadState: 'IN_PROGRESS' } });
  const { fetch } = fakeFetch(answers);
  await assert.rejects(release(fetch, { maxPolls: 3 }), /still in progress after 3 checks/);
});

test('an uploaded package with another version is refused', async () => {
  const { fetch, calls } = fakeFetch([{ body: { uploadState: 'SUCCEEDED', crxVersion: '2.0.0' } }]);
  await assert.rejects(release(fetch), /store received version 2\.0\.0, expected 2\.0\.1/);
  assert.equal(calls.length, 1);
});

test('an HTTP error names the call and carries the API message', async () => {
  const { fetch } = fakeFetch([{ status: 403, body: { error: { message: 'The caller does not have permission' } } }]);
  await assert.rejects(release(fetch), /upload: HTTP 403.*does not have permission/);
});

test('a publish answer that is not a submission is refused', async () => {
  const { fetch } = fakeFetch([
    { body: { uploadState: 'SUCCEEDED', crxVersion: '2.0.1' } },
    { body: { state: 'REJECTED' } },
  ]);
  await assert.rejects(release(fetch), /publish returned state REJECTED/);
});

test('missing ids, token or zip fail before any request', async () => {
  const { fetch, calls } = fakeFetch([]);
  await assert.rejects(release(fetch, { publisherId: '' }), /publisherId/);
  await assert.rejects(release(fetch, { token: '' }), /token/);
  await assert.rejects(release(fetch, { zipBytes: new Uint8Array() }), /zip/);
  await assert.rejects(release(fetch, { version: '' }), /version/);
  assert.equal(calls.length, 0);
});

test('uploadPackage uploads without submitting', async () => {
  const { fetch, calls } = fakeFetch([{ body: { uploadState: 'SUCCEEDED', crxVersion: '2.0.1' } }]);
  const result = await uploadPackage({ fetch, token: 'tok', ...ITEM, zipBytes: ZIP, version: '2.0.1', sleep: noSleep });
  assert.deepEqual(result, { version: '2.0.1' });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /:upload$/);
});

test('submitForReview submits the saved draft without uploading', async () => {
  const { fetch, calls } = fakeFetch([{ body: { state: 'PENDING_REVIEW' } }]);
  const result = await submitForReview({ fetch, token: 'tok', ...ITEM });
  assert.deepEqual(result, { state: 'PENDING_REVIEW' });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /:publish$/);
});

test('versionInStore finds a version in the submitted or published revision', () => {
  const revision = (state, crxVersion) => ({ state, distributionChannels: [{ crxVersion, deployPercentage: 100 }] });
  assert.equal(versionInStore({ submittedItemRevisionStatus: revision('PENDING_REVIEW', '2.0.0') }, '2.0.0'), 'PENDING_REVIEW');
  assert.equal(versionInStore({ publishedItemRevisionStatus: revision('PUBLISHED', '2.0.0') }, '2.0.0'), 'PUBLISHED');
  assert.equal(versionInStore({ publishedItemRevisionStatus: revision('PUBLISHED', '1.0.0') }, '2.0.0'), null);
  assert.equal(versionInStore({}, '2.0.0'), null);
});

test('submitForReview needs a token and ids before any request', async () => {
  const { fetch, calls } = fakeFetch([]);
  await assert.rejects(submitForReview({ fetch, token: '', ...ITEM }), /token/);
  await assert.rejects(submitForReview({ fetch, token: 'tok', ...ITEM, itemId: '' }), /itemId/);
  assert.equal(calls.length, 0);
});
