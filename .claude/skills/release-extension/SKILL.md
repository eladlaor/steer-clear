---
name: release-extension
description: Release a new Steer Clear version to the Chrome Web Store end to end — pick the version, bump manifest/test/changelog, run every gate, do the dashboard listing pass only when listing text, screenshots or privacy answers changed, tag, and let the keyless GitHub release workflow upload and submit for review; then confirm the store shows it pending review. Use when the user says "release", "ship a new version", "publish to the store", "deploy the extension", "bump the version", "upload the new zip", "submit for review", or asks when they can update the extension.
---

# Release Steer Clear to the Chrome Web Store

A release is **one pushed tag**. `.github/workflows/release.yml` builds, tests
and lints the tagged commit, gets a short-lived token for the release robot
account through GitHub's keyless sign-in, uploads
`dist/steer-clear-chrome-<version>.zip` and submits it for review
(`tools/cws_publish.mjs`). Chrome updates every user on its own once Google
approves it: measured under a day for a code-only update, up to ~2 days
when permissions or the listing change (see "How long does Google take to
approve a release?" in `knowledge/setup/SUBMISSION_STEPS.md`).

The API changes **only the package**. Listing text, screenshots, the privacy
policy link and the Privacy-practices answers change only in the developer
dashboard, so a release that touches them needs the dashboard pass (step 3),
which `tools/cws_dashboard.mjs` automates in a dedicated Chrome window.

## One-time setup (done 2026-12-04; check, don't redo)

| Piece | Value |
|---|---|
| Google Cloud project | `steer-clear-release` (owner eladlaor88@gmail.com) |
| Robot account | `cws-publisher@steer-clear-release.iam.gserviceaccount.com`, no key file |
| Keyless GitHub link | Workload Identity pool `github`, provider `github`, limited to repo `eladlaor/steer-clear` |
| Dashboard | The robot is listed under **PUBLISHER → Settings → Service account** (added 2026-12-05). Google's docs say "Account section"; the real place is Settings. One robot per publisher |
| Ids | `CWS_ITEM_ID`, `CWS_PUBLISHER_ID`, `CWS_SERVICE_ACCOUNT` in `tools/tool_constants.mjs` |
| Dashboard browser | Dedicated Chrome profile `~/.cache/steer-clear-cws-browser`, signed in by the owner 2026-12-05 |

Check access with `node tools/cws_publish.mjs status --impersonate`: a 403
means the robot is not on the Settings page.

## Steps

1. **Preflight.** On `main`, clean, `git pull --ff-only`. Find the last
   released tag (`git tag --sort=-v:refname | head -1`) and read
   `git log <tag>..HEAD`.
2. **Pick the version** (semver): fix → patch, new feature → minor, a change
   that breaks stored settings or drops a feature → major. The store refuses a
   version it has seen, so never reuse one, even after a failed run.
3. **Dashboard pass, only if needed.** Needed when `git diff <tag>..HEAD`
   touches `store/LISTING.md`, `store/screenshots/`, `store/PRIVACY_POLICY.md`,
   or the manifest's `permissions`/`host_permissions`/`optional_host_permissions`.
   **Do not use claude-in-chrome here:** Chrome forbids every extension from
   scripting Web Store pages ("The extensions gallery cannot be scripted").
   `tools/cws_dashboard.mjs` drives a separate Playwright-launched Chrome
   instead. Do it **after** steps 4–5, in this order:
   1. `node tools/cws_publish.mjs upload --impersonate` — uploads the package
      as the draft (the dashboard shows fields for a new permission only once
      the package that adds it is uploaded).
   2. `node tools/cws_dashboard.mjs open` in the background (pair it with a
      Monitor on its `READY`/`STATE`/`DIED` lines). If it reports
      `STATE SIGN_IN_PAGE`, the saved session expired: ask the owner to sign
      in in that window (never type a password) and wait for
      `STATE SIGNED_IN`.
   3. `node tools/cws_dashboard.mjs listing` (add `--replace-images` when
      `store/screenshots/` changed — it removes the current screenshots, which
      the dashboard warns "cannot be undone", so confirm the old images are in
      git and get the owner's yes first) and/or
      `node tools/cws_dashboard.mjs privacy`. Each fills fields from
      `store/LISTING.md`, presses **Save draft** and checks for "Item saved.";
      neither ever submits. Dashboard limit: 1,000 characters per permission
      justification (a unit test enforces it).
   4. `node tools/cws_publish.mjs submit --impersonate`, then stop the `open`
      process.
   Then push the tag as usual (step 6): the workflow sees the version is
   already in the store and does nothing.
4. **Bump**, in one commit:
   - `version` in `src/manifest.json`
   - `RELEASE_VERSION` in `tests/unit/manifest.test.js`
   - `CHANGELOG.md`: move `[Unreleased]` entries into `## [X.Y.Z] - <today>`
     and add its compare link (this repo's tests read the changelog, so it stays).
5. **Gates** — all must pass, fail fast on the first failure:
   ```bash
   node --test tests/unit/*.js
   node tools/build.mjs
   npx --yes web-ext@10.7.0 lint --source-dir dist/firefox --warnings-as-errors
   node tools/mobile_audit.mjs
   node tools/upgrade_check.mjs
   node tools/import_export_check.mjs
   node tools/destination_check.mjs
   ```
   The browser checks need Playwright (`npm i -g playwright@1.64.0`).
6. **Ship.** Commit `Release X.Y.Z`, push `main`, then
   `git tag -a vX.Y.Z -m "Release X.Y.Z"` and `git push origin vX.Y.Z`.
7. **Watch the run:** `gh run list --workflow release.yml --limit 1`, then
   `gh run watch <id> --exit-status`. On failure read
   `gh run view <id> --log-failed`, fix on `main`, and release the next patch
   version (step 2: versions are never reused once uploaded).
8. **Confirm** with `node tools/cws_publish.mjs status --impersonate`:
   `submittedItemRevisionStatus.state` should be `PENDING_REVIEW` with the new
   `crxVersion`. Report: version, state, and that Chrome updates users after
   approval. Record the date in the status table of
   `knowledge/setup/SUBMISSION_STEPS.md`.

## Laptop fallback

Without GitHub (or to retry a failed upload of the same commit):
`node tools/build.mjs && node tools/cws_publish.mjs publish --impersonate`.
It mints the robot's token with the owner's `gcloud` login.

## Not automated yet

- **Firefox (addons.mozilla.org)** and **Edge Add-ons** have no listing yet;
  see `knowledge/setup/SUBMISSION_STEPS.md`. Once they exist, add
  `web-ext sign` (AMO API key) and the Edge publish API as jobs in
  `release.yml`.
- **Cancelling a submission:** dashboard, or the API's `cancelSubmission`.

## Failure signatures

| Message | Meaning | Fix |
|---|---|---|
| `HTTP 403 ... does not have permission` | Robot not under PUBLISHER → Settings → Service account, or wrong publisher id | Add it / fix `CWS_PUBLISHER_ID` |
| `cws_dashboard: no dashboard window on port 9333` | `open` is not running | Start `node tools/cws_dashboard.mjs open` |
| `cws_dashboard: not signed in` | The saved session expired | Owner signs in in the dashboard window |
| `upload failed with state FAILED` | Bad package or version not increased | Check the manifest version against the store's |
| `publish returned state REJECTED` / warnings error | Policy validation failed | Read the dashboard's message; fix and release a new patch |
| `tag vX does not match manifest version Y` | Tagged the wrong commit | Bump properly and tag the next version |
| Publish refused after a visibility change | The API can't publish after a manual visibility change | Publish once from the dashboard, then the API works again |
