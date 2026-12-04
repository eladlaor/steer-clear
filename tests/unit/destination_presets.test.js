/**
 * Unit tests for the ready-made destinations offered in "Send me to".
 * Run: node --test tests/unit/
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DESTINATION_PRESETS, findDestinationPreset } from '../../src/shared/destination_presets.js';
import { isWebUrl } from '../../src/background/settings_schema.js';
import { DEFAULT_TARGET } from '../../src/constants.js';

const MAX_NAME_LENGTH = 40;

test('preset ids are unique and the list cannot be changed at runtime', () => {
  const ids = DESTINATION_PRESETS.map((preset) => preset.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(Object.isFrozen(DESTINATION_PRESETS));
  for (const preset of DESTINATION_PRESETS) assert.ok(Object.isFrozen(preset), preset.id);
});

test('every preset address is an https web address', () => {
  for (const preset of DESTINATION_PRESETS) {
    assert.ok(isWebUrl(preset.target), preset.id);
    assert.equal(new URL(preset.target).protocol, 'https:', preset.id);
  }
});

test('the default destination is the Wikipedia preset', () => {
  assert.equal(findDestinationPreset(DEFAULT_TARGET)?.id, 'wikipedia-random');
});

test('Hacker News opens its most upvoted stories', () => {
  const hn = DESTINATION_PRESETS.find((preset) => preset.id === 'hacker-news-best');
  assert.equal(hn.target, 'https://news.ycombinator.com/best');
  assert.equal(hn.name, 'Hacker News');
});

test('findDestinationPreset matches exact addresses only', () => {
  for (const preset of DESTINATION_PRESETS) {
    assert.equal(findDestinationPreset(preset.target), preset);
  }
  assert.equal(findDestinationPreset('https://example.com'), null);
  assert.equal(findDestinationPreset('https://news.ycombinator.com/best/'), null);
  assert.equal(findDestinationPreset(''), null);
  assert.equal(findDestinationPreset(undefined), null);
});

test('every preset has a short button name and an option label', () => {
  for (const preset of DESTINATION_PRESETS) {
    assert.ok(preset.name.length > 0 && preset.name.length <= MAX_NAME_LENGTH, preset.id);
    assert.ok(preset.label.length > 0, preset.id);
  }
});
