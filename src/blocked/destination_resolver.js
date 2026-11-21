/**
 * The address the destination button opens, decided when it is pressed.
 *
 * Every preset but one resolves locally. A FRESH_FEED preset reads its
 * site's news feed, only then, and only when the user granted access to that
 * site while choosing it. When the feed cannot be used (access withdrawn,
 * offline, an empty or changed feed) the error is logged and the preset's
 * own news page opens instead: the user pressed a button to leave, so the
 * button must still go somewhere on that site.
 */

import { DestinationPick } from '../constants.js';
import { localDestinationUrl, parseFeedItems, pickFreshLink, presetForTarget } from '../shared/destinations.js';

/**
 * Read the feed and pick a fresh article.
 *
 * @param {object} preset A FRESH_FEED preset.
 * @returns {Promise<string>}
 */
async function freshFeedArticle(preset) {
  const granted = await chrome.permissions.contains({ origins: [preset.origin] });
  if (!granted) {
    throw new Error(`no access to ${preset.origin}`);
  }
  const response = await fetch(preset.feedUrl, { credentials: 'omit', cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`feed answered HTTP ${response.status}`);
  }
  return pickFreshLink(parseFeedItems(await response.text()), { now: Date.now(), random: Math.random });
}

/**
 * @param {string} target The resolved `target` setting.
 * @returns {Promise<string>} The address to open.
 */
export async function resolveDestinationUrl(target) {
  const preset = presetForTarget(target);
  if (preset?.pick !== DestinationPick.FRESH_FEED) {
    return localDestinationUrl(target, Math.random);
  }
  try {
    const article = await freshFeedArticle(preset);
    console.info('[steer-clear] fresh feed article picked', { preset: preset.id, article });
    return article;
  } catch (error) {
    console.error('[steer-clear] fresh feed unavailable; opening the news page instead', {
      preset: preset.id,
      feedUrl: preset.feedUrl,
      error: error.message,
    });
    return preset.url;
  }
}
