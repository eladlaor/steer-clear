/**
 * Unit tests for destination presets: the table's invariants, naming, the
 * locally-picked random page, and the fresh-article pick from a feed.
 * Run: node --test tests/unit/
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  DEFAULT_TARGET,
  DESTINATION_FALLBACK_LABEL,
  DESTINATION_PRESETS,
  DestinationPick,
  DestinationPreset,
  FRESH_FEED_MAX_AGE_DAYS,
  HN_SEARCH_PAGE_COUNT,
  HN_SEARCH_PAGE_PARAM,
  MS_PER_DAY,
} from '../../src/constants.js';
import {
  destinationName,
  localDestinationUrl,
  parseFeedItems,
  pickFreshLink,
  presetForTarget,
} from '../../src/shared/destinations.js';

const manifest = JSON.parse(readFileSync(new URL('../../src/manifest.json', import.meta.url), 'utf8'));
const byId = (id) => DESTINATION_PRESETS.find((preset) => preset.id === id);
const NOW = Date.parse('2026-11-21T16:00:00Z');

/* The table ----------------------------------------------------------------- */

test('every preset id is listed once and every enum member has a preset', () => {
  const ids = DESTINATION_PRESETS.map((preset) => preset.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), Object.values(DestinationPreset).sort());
});

test('preset addresses are distinct https pages with a known pick', () => {
  const urls = DESTINATION_PRESETS.map((preset) => preset.url);
  assert.equal(new Set(urls).size, urls.length);
  for (const preset of DESTINATION_PRESETS) {
    assert.equal(new URL(preset.url).protocol, 'https:', preset.id);
    assert.ok(Object.values(DestinationPick).includes(preset.pick), preset.id);
    assert.ok(preset.label.trim() && preset.description.trim(), preset.id);
  }
});

test('the fresh install default is the random-article preset', () => {
  assert.equal(presetForTarget(DEFAULT_TARGET)?.id, DestinationPreset.RANDOM_ARTICLE);
});

test('a feed preset reads its own site, which the manifest lets it ask for', () => {
  const feeds = DESTINATION_PRESETS.filter((preset) => preset.pick === DestinationPick.FRESH_FEED);
  assert.ok(feeds.length > 0);
  for (const preset of feeds) {
    const host = new URL(preset.url).host;
    assert.equal(new URL(preset.feedUrl).host, host, preset.id);
    assert.equal(preset.origin, `https://${host}/*`, preset.id);
    assert.ok(manifest.optional_host_permissions.includes('https://*/*'), 'optional https access is declared');
  }
});

test('only feed presets would ever need a request', () => {
  for (const preset of DESTINATION_PRESETS) {
    assert.equal('feedUrl' in preset, preset.pick === DestinationPick.FRESH_FEED, preset.id);
  }
});

/* Naming ---------------------------------------------------------------------- */

test('presetForTarget matches the exact address only', () => {
  assert.equal(presetForTarget(byId(DestinationPreset.COMIC).url)?.id, DestinationPreset.COMIC);
  assert.equal(presetForTarget('https://example.com/'), null);
  assert.equal(presetForTarget(`${DEFAULT_TARGET}?x=1`), null);
});

test('destinationName prefers the user name, then the preset, then the host', () => {
  assert.equal(destinationName(DEFAULT_TARGET, '  My place '), 'My place');
  assert.equal(destinationName(DEFAULT_TARGET, ''), 'Random article');
  assert.equal(destinationName('https://www.example.com/a', ''), 'example.com');
  assert.equal(destinationName('not a url', ''), DESTINATION_FALLBACK_LABEL);
});

/* Local random page ----------------------------------------------------------- */

test('the discussion preset opens a random results page within range', () => {
  const { url } = byId(DestinationPreset.AI_DISCUSSION);
  const pageOf = (roll) => Number(new URL(localDestinationUrl(url, () => roll)).searchParams.get(HN_SEARCH_PAGE_PARAM));
  assert.equal(pageOf(0), 0);
  assert.equal(pageOf(0.999999), HN_SEARCH_PAGE_COUNT - 1);
  assert.equal(pageOf(0.5), Math.floor(0.5 * HN_SEARCH_PAGE_COUNT));
  const opened = new URL(localDestinationUrl(url, () => 0.5));
  assert.equal(opened.searchParams.get('query'), 'AI', 'the search itself is kept');
});

const PAST_YEAR_DISCUSSION = 'https://hn.algolia.com/?query=AI&type=story&sort=byPopularity&dateRange=pastYear&prefix=false';

test('the discussion preset searches the past week', () => {
  const { url } = byId(DestinationPreset.AI_DISCUSSION);
  assert.equal(new URL(url).searchParams.get('dateRange'), 'pastWeek');
});

test('a discussion target saved by 2.0.0 is still the preset and opens the past week', () => {
  assert.equal(presetForTarget(PAST_YEAR_DISCUSSION)?.id, DestinationPreset.AI_DISCUSSION);
  const opened = new URL(localDestinationUrl(PAST_YEAR_DISCUSSION, () => 0.5));
  assert.equal(opened.searchParams.get('dateRange'), 'pastWeek');
  assert.equal(opened.searchParams.get(HN_SEARCH_PAGE_PARAM), String(Math.floor(0.5 * HN_SEARCH_PAGE_COUNT)));
});

test('former preset addresses are unique and never a current one', () => {
  const current = new Set(DESTINATION_PRESETS.map((preset) => preset.url));
  const former = DESTINATION_PRESETS.flatMap((preset) => preset.formerUrls ?? []);
  assert.equal(new Set(former).size, former.length);
  for (const url of former) assert.ok(!current.has(url), url);
});

test('direct presets and custom addresses open unchanged', () => {
  assert.equal(localDestinationUrl(DEFAULT_TARGET, () => 0.5), DEFAULT_TARGET);
  assert.equal(localDestinationUrl('https://example.com/x', () => 0.5), 'https://example.com/x');
});

test('a broken random source fails loudly', () => {
  const { url } = byId(DestinationPreset.AI_DISCUSSION);
  assert.throws(() => localDestinationUrl(url, () => 1), /\[0, 1\)/);
  assert.throws(() => localDestinationUrl(url, () => NaN), /\[0, 1\)/);
});

/* Feed parsing and the fresh pick ---------------------------------------------- */

const item = (link, date) => `<item><title>t</title><link>${link}</link><pubDate>${date}</pubDate></item>`;
const feed = (...items) => `<?xml version="1.0"?><rss version="2.0"><channel><link>https://site.example/</link>${items.join('')}</channel></rss>`;
const daysAgo = (days) => new Date(NOW - days * MS_PER_DAY).toUTCString();

test('parseFeedItems reads each article link and date, not the channel link', () => {
  const items = parseFeedItems(feed(item('https://site.example/a/', daysAgo(1)), item('https://site.example/b/', daysAgo(3))));
  assert.deepEqual(items.map((i) => i.link), ['https://site.example/a/', 'https://site.example/b/']);
  assert.equal(items[0].publishedAt, Date.parse(daysAgo(1)));
});

test('parseFeedItems unwraps CDATA and skips unusable items', () => {
  const items = parseFeedItems(
    feed(
      item('<![CDATA[https://site.example/c/]]>', daysAgo(1)),
      item('javascript:alert(1)', daysAgo(1)),
      item('http://site.example/plain/', daysAgo(1)),
      item('https://site.example/undated/', 'not a date')
    )
  );
  assert.deepEqual(items.map((i) => i.link), ['https://site.example/c/']);
});

test('parseFeedItems rejects a page that is not a feed, or an empty one', () => {
  assert.throws(() => parseFeedItems('<html><body>Login</body></html>'), /not an RSS feed/);
  assert.throws(() => parseFeedItems(feed()), /no usable articles/);
});

test('pickFreshLink picks only among recent articles', () => {
  const items = parseFeedItems(
    feed(
      item('https://site.example/new/', daysAgo(1)),
      item('https://site.example/recent/', daysAgo(FRESH_FEED_MAX_AGE_DAYS - 1)),
      item('https://site.example/old/', daysAgo(FRESH_FEED_MAX_AGE_DAYS + 1))
    )
  );
  assert.equal(pickFreshLink(items, { now: NOW, random: () => 0 }), 'https://site.example/new/');
  assert.equal(pickFreshLink(items, { now: NOW, random: () => 0.99 }), 'https://site.example/recent/');
});

test('pickFreshLink fails when nothing is fresh', () => {
  const items = parseFeedItems(feed(item('https://site.example/old/', daysAgo(FRESH_FEED_MAX_AGE_DAYS + 5))));
  assert.throws(() => pickFreshLink(items, { now: NOW, random: () => 0 }), /no article from the last/);
});
