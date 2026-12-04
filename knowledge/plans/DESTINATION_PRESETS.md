# Destination Presets

## Table of Contents

- [Summary](#summary)
- [Problem](#problem)
- [Requirements](#requirements)
- [The preset list](#the-preset-list)
- [Design](#design)
- [Acceptance tests](#acceptance-tests)
- [Out of scope](#out-of-scope)
- [Release](#release)

---

## Summary

The "Send me to" setting becomes a dropdown of ready-made destinations, with
"Custom address" for anything else. Hacker News is one of the options and
lands on its most-upvoted stories. The change ships in 2.0.0, which had not been
uploaded to any store when this work started (only 1.0.0 was live). Done means:
the unit tests below pass, the build and `web-ext lint` are clean, the
phone-width audit passes, and the dropdown works on the real settings page.

---

## Problem

The destination is a free-text URL. Few users know an address that lands on a
fresh page every time (Wikipedia's `Special:Random` is the default and the only
one most people know), so almost nobody changes it. A short list of good
destinations makes the choice one click.

---

## Requirements

| ID | Requirement |
|---|---|
| R1 | "Send me to" shows a dropdown with every preset and a final "Custom address" option, in both the defaults form and each site's form |
| R2 | Choosing a preset saves that preset's address **and** its name in one save, so the pause button reads "Hacker News", not the bare host |
| R3 | Choosing "Custom address" shows the existing address field and saves nothing until a valid address is typed; the existing validation messages are unchanged |
| R4 | A stored address equal to a preset's address shows that preset as selected; any other address shows "Custom address" with the field visible and filled |
| R5 | Hacker News is a preset and opens its most-upvoted recent stories (`https://news.ycombinator.com/best`) |
| R6 | The default destination is unchanged (Wikipedia random article) and equals the Wikipedia preset's address, so existing users see "Wikipedia" selected |
| R7 | "Call that place" stays editable after picking a preset; the user's later edit wins |
| R8 | No new permission, storage key, network request or settings field. The stored data stays `target` + `targetName`, so export/import and 1.0.0 upgrades are unaffected |
| R9 | In a site's form, "Use default" still clears the site's own destination; it clears the name together with the address |

---

## The preset list

| Id | Option text | Address | Name saved |
|---|---|---|---|
| `wikipedia-random` | Wikipedia: a random article | `https://en.wikipedia.org/wiki/Special:Random` | Wikipedia |
| `hacker-news-best` | Hacker News: most upvoted stories | `https://news.ycombinator.com/best` | Hacker News |
| `xkcd-random` | xkcd: a random comic | `https://c.xkcd.com/random/comic/` | xkcd |

Hacker News has no "random page" address. `/best` (the highest-voted recent
stories) puts the most upvoted story at the top, which is the closest match to
"its #1 topic" that a fixed address can give. Showing one specific story would
need a network call to the Hacker News API from the extension, which R8 rules
out.

---

## Design

- `src/shared/destination_presets.js` (pure, no DOM): frozen
  `DESTINATION_PRESETS` and `findDestinationPreset(target)` returning the
  preset whose address matches exactly, or `null`.
- `src/options/settings_form.js`: the `target` field gets a new
  `destination` kind: a `<select>` (presets + "Custom address") above the
  existing URL input, which is hidden unless "Custom address" is chosen.
  Picking a preset calls `onPatch({ target, targetName })`. The input keeps its
  current debounced save and validation.
- Site mode, "Use default" on the destination clears `target` and `targetName`
  together (R9), since a preset sets both.

---

## Acceptance tests

Unit (`tests/unit/destination_presets.test.js`, written first):

1. Ids are unique; the list and every entry are frozen.
2. Every address passes `isWebUrl` and uses `https:`.
3. The Wikipedia preset's address equals `DEFAULT_TARGET` (R6).
4. A Hacker News preset exists with address `https://news.ycombinator.com/best` (R5).
5. `findDestinationPreset` returns the preset for its exact address and `null`
   for an unknown address, an empty string and a non-string.
6. Every preset name is non-empty and at most 40 characters, so the button never
   overflows.

Browser (manual, on the unpacked build):

1. Fresh profile: "Send me to" shows "Wikipedia: a random article"; the address
   field is hidden.
2. Pick Hacker News: status says "Saved"; the pause page's button reads "Hacker
   News" and opens `news.ycombinator.com/best`.
3. Pick "Custom address", type `https://example.com`: saved; reload shows
   "Custom address" with the field filled.
4. In a site's form, pick xkcd: the tag reads "This site"; "Use default" returns
   it to the default destination and name.

Existing gates: `node --test tests/unit/*.js`, `node tools/build.mjs`,
`web-ext lint`, `node tools/mobile_audit.mjs`.

---

## Out of scope

- Fetching the single top Hacker News story (needs a network call; see R5).
- User-defined preset lists.

---

## Release

Folded into 2.0.0, which no store has yet: the `CHANGELOG.md` 2.0.0 entry
gains one line. If the Chrome Web Store dashboard shows 2.0.0 already uploaded,
bump to 2.1.0 instead (manifest, manifest test, changelog).
