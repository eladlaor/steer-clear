/**
 * Destination presets: which preset a stored target is, what the button
 * calls it, and the address a click actually opens.
 *
 * Pure: no chrome.*, no fetch, no clock. Randomness and time are passed in.
 * The one networked step (reading a feed) lives in
 * src/blocked/destination_resolver.js; this module only parses its text.
 */

import {
  DESTINATION_FALLBACK_LABEL,
  DESTINATION_PRESETS,
  DestinationPick,
  FRESH_FEED_MAX_AGE_DAYS,
  HN_SEARCH_PAGE_COUNT,
  HN_SEARCH_PAGE_PARAM,
  MS_PER_DAY,
} from '../constants.js';
import { hostnameOf } from '../background/rules.js';

/**
 * The preset a target is, or null for a custom address. A preset's former
 * address (`formerUrls`, saved by an older version) still counts as it.
 *
 * @param {string} target The stored `target` setting.
 * @returns {object|null}
 */
export function presetForTarget(target) {
  return (
    DESTINATION_PRESETS.find((preset) => preset.url === target || preset.formerUrls?.includes(target)) ?? null
  );
}

/**
 * The name the pause page shows for a destination: the user's own name,
 * else the preset's, else the address's host.
 *
 * @param {string} target
 * @param {string} targetName
 * @returns {string}
 */
export function destinationName(target, targetName) {
  return targetName.trim() || presetForTarget(target)?.label || hostnameOf(target) || DESTINATION_FALLBACK_LABEL;
}

/**
 * A random index in [0, count).
 *
 * @param {number} count
 * @param {() => number} random Returns [0, 1), like Math.random.
 * @returns {number}
 */
function randomIndex(count, random) {
  const roll = random();
  if (!(roll >= 0 && roll < 1)) {
    throw new Error(`randomIndex: random() must return a number in [0, 1), got ${roll}`);
  }
  return Math.floor(roll * count);
}

/**
 * The address to open without any request: a RANDOM_PAGE preset gets a
 * random results page of its current address; everything else opens as stored.
 *
 * @param {string} target
 * @param {() => number} random
 * @returns {string}
 */
export function localDestinationUrl(target, random) {
  const preset = presetForTarget(target);
  if (preset?.pick !== DestinationPick.RANDOM_PAGE) return target;
  const url = new URL(preset.url);
  url.searchParams.set(HN_SEARCH_PAGE_PARAM, String(randomIndex(HN_SEARCH_PAGE_COUNT, random)));
  return url.toString();
}

const ITEM_PATTERN = /<item\b[^>]*>([\s\S]*?)<\/item>/g;

/**
 * The text of one child element of an RSS item, CDATA unwrapped.
 *
 * @param {string} item
 * @param {string} tag
 * @returns {string}
 */
function childText(item, tag) {
  const match = item.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`));
  if (!match) return '';
  return match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
}

/**
 * The articles in an RSS 2.0 feed. Items without a web link or a readable
 * date are skipped; they cannot be opened or judged fresh.
 *
 * @param {string} xml
 * @returns {Array<{link: string, publishedAt: number}>}
 * @throws {Error} When the text holds no RSS items at all.
 */
export function parseFeedItems(xml) {
  if (typeof xml !== 'string' || !/<rss\b/.test(xml)) {
    throw new Error('parseFeedItems: the response is not an RSS feed');
  }
  const items = [];
  for (const [, body] of xml.matchAll(ITEM_PATTERN)) {
    const link = childText(body, 'link');
    const publishedAt = Date.parse(childText(body, 'pubDate'));
    let protocol = '';
    try {
      protocol = new URL(link).protocol;
    } catch {
      continue;
    }
    if (protocol !== 'https:' || Number.isNaN(publishedAt)) continue;
    items.push({ link, publishedAt });
  }
  if (items.length === 0) {
    throw new Error('parseFeedItems: the feed lists no usable articles');
  }
  return items;
}

/**
 * A random article from the last FRESH_FEED_MAX_AGE_DAYS days.
 *
 * @param {Array<{link: string, publishedAt: number}>} items
 * @param {{now: number, random: () => number}} context
 * @returns {string} The article's address.
 * @throws {Error} When no article is fresh enough.
 */
export function pickFreshLink(items, { now, random }) {
  const since = now - FRESH_FEED_MAX_AGE_DAYS * MS_PER_DAY;
  const fresh = items.filter((item) => item.publishedAt >= since && item.publishedAt <= now + MS_PER_DAY);
  if (fresh.length === 0) {
    throw new Error(`pickFreshLink: no article from the last ${FRESH_FEED_MAX_AGE_DAYS} days among ${items.length}`);
  }
  return fresh[randomIndex(fresh.length, random)].link;
}
