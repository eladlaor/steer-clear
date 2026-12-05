/**
 * Unit tests for reading paste-ready store fields out of store/LISTING.md.
 * Run: node --test tests/unit/
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { listingBlock, unwrapForStore } from '../../tools/listing_blocks.mjs';

const LISTING = readFileSync(new URL('../../store/LISTING.md', import.meta.url), 'utf8');

test('listingBlock returns the first code block under a heading', () => {
  const md = '### Alpha\n\nintro\n\n```\none\ntwo\n```\n\n```\nnot this\n```\n\n### Beta\n\n```\nb\n```\n';
  assert.equal(listingBlock(md, 'Alpha'), 'one\ntwo');
  assert.equal(listingBlock(md, 'Beta'), 'b');
});

test('listingBlock fails loudly for a missing heading or block', () => {
  assert.throws(() => listingBlock('### Alpha\n\nno block\n### Beta\n```\nx\n```', 'Alpha'), /no code block under "Alpha"/);
  assert.throws(() => listingBlock('### Alpha\n```\nx\n```', 'Gamma'), /heading "Gamma" not found/);
});

test('unwrapForStore joins wrapped lines but keeps paragraphs, bullets and headings', () => {
  const wrapped = [
    'First line of a',
    'paragraph.',
    '',
    'HOW IT WORKS',
    '',
    '• A bullet that',
    '  wraps',
    '• Another bullet',
  ].join('\n');
  assert.equal(
    unwrapForStore(wrapped),
    ['First line of a paragraph.', '', 'HOW IT WORKS', '', '• A bullet that wraps', '• Another bullet'].join('\n')
  );
});

test('every field the dashboard needs exists in LISTING.md and unwraps cleanly', () => {
  for (const heading of ['Detailed description', '`declarativeNetRequest`', '`storage`', '`alarms`', '`activeTab`', 'Single-purpose statement']) {
    const text = unwrapForStore(listingBlock(LISTING, heading));
    assert.ok(text.length > 0, heading);
    assert.ok(!/[a-z,]\n[a-z]/.test(text), `${heading} still has a mid-sentence line break`);
  }
});

test('permission justifications fit the dashboard limit of 1,000 characters', () => {
  for (const heading of ['`declarativeNetRequest`', '`storage`', '`alarms`', '`activeTab`']) {
    const length = unwrapForStore(listingBlock(LISTING, heading)).length;
    assert.ok(length <= 1000, `${heading} is ${length} characters`);
  }
});
