/**
 * Ready-made destinations offered in "Send me to", so picking a good place
 * takes one click instead of knowing an address that changes every visit.
 *
 * A preset is stored as an ordinary `target` + `targetName`: nothing records
 * that it came from this list, so the list can change without migrating data.
 */

import { DEFAULT_TARGET } from '../constants.js';

/**
 * `label` is the option text; `name` is saved as `targetName` and shown on
 * the pause page's button.
 *
 * Hacker News has no random-page address; `/best` (the most upvoted recent
 * stories) is the closest fixed address to "its top story".
 */
export const DESTINATION_PRESETS = Object.freeze(
  [
    { id: 'wikipedia-random', label: 'Wikipedia: a random article', name: 'Wikipedia', target: DEFAULT_TARGET },
    { id: 'hacker-news-best', label: 'Hacker News: most upvoted stories', name: 'Hacker News', target: 'https://news.ycombinator.com/best' },
    { id: 'xkcd-random', label: 'xkcd: a random comic', name: 'xkcd', target: 'https://c.xkcd.com/random/comic/' },
  ].map((preset) => Object.freeze(preset))
);

/**
 * The preset whose address is exactly `target`.
 *
 * @param {unknown} target
 * @returns {object|null}
 */
export function findDestinationPreset(target) {
  return DESTINATION_PRESETS.find((preset) => preset.target === target) ?? null;
}
