# Session handoff: steer-clear

## Table of Contents

- [Summary](#summary)
- [Open questions for the owner](#open-questions-for-the-owner)

## Summary

Read this first in every session. The sections below the summary are kept by the
escalate-to-owner skill: what the owner was asked, his answers, and the last handoff.

## Open questions for the owner

Kept by escalate-to-owner. A question stays here until the owner answers, so any later run can
pick it up with `escalate.py check`.

<!-- escalate-to-owner:inbox-cursor 3 project=assistant -->
<!-- escalate-to-owner:open -->
<!-- q steer-clear.c580398a kind=brief cursor=3 project=assistant -->
- **`steer-clear.c580398a`**, asked 2026-12-04 17:18 IST
  - Was doing: Privacy policy page 404 since repo went private
  - Question: Steer Clear privacy policy is offline: how to host it?: How should the privacy policy be hosted again? Options: Small public policy repo / Make steer-clear public / GitHub Pro. Recommended: Small public policy repo.
  - Plan per answer: Policy repo: create eladlaor/steer-clear-privacy public with Pages; update URL in store docs.
<!-- /q steer-clear.c580398a -->
<!-- q steer-clear.37961a8a kind=question cursor=3 project=assistant -->
- **`steer-clear.37961a8a`**, asked 2026-12-04 17:19 IST
  - Was doing: Steer Clear release automation and 2.0.0 upload
  - Question: Steer Clear: please sign in to the Chrome Web Store dashboard in Chrome (the tab I left open says 'Verify that it's you') and reply 'signed in'. Why I can't: Google asks for your password, and I'm not allowed to type passwords. It's needed once, to add the release robot's email to the dashboard and to upload 2.0.0's new listing text and screenshots, which Google's API can't change. Everything else I'm doing myself. No cost.
  - Plan per answer: After sign-in: add robot email in dashboard Account, read publisher id, do the 2.0.0 listing pass, submit.
<!-- /q steer-clear.37961a8a -->
<!-- q steer-clear.36dd23d8 kind=question cursor=3 project=assistant -->
- **`steer-clear.36dd23d8`**, asked 2026-12-05 07:21 IST
  - Was doing: Release automation: robot not yet authorized on the Web Store dashboard
  - Question: Steer Clear: please add the release robot in the Chrome Web Store dashboard and reply 'added'. Open the dashboard, find the Account section (left menu, or Settings > Account), and in its service account / API access field paste: cws-publisher@steer-clear-release.iam.gserviceaccount.com then save. Why I can't: Chrome blocks every extension, including the one I use to drive your browser, from touching Web Store pages, so I can't click there at all. This is one-time; after it every release is a tag I push myself. Also still open: how to host the privacy policy (I recommend a small public repo with just the policy, free). No cost.
  - Plan per answer: After 'added': run status as the robot, commit publisher id, then the 2.0.0 listing pass.
<!-- /q steer-clear.36dd23d8 -->
<!-- q steer-clear.cd97ea41 kind=question cursor=3 project=assistant -->
- **`steer-clear.cd97ea41`**, asked 2026-12-05 08:26 IST
  - Was doing: Owner could not find the dashboard Account page
  - Question: Steer Clear: I opened the dashboard's Account page for you in the Chrome tab already (its address ends in /account). On that page look for a section about the API or a service account (Google's docs only call it the Account section, with no button names, and Chrome blocks me from seeing the page). Paste cws-publisher@steer-clear-release.iam.gserviceaccount.com there, save, and reply 'added'. If that page has no such section, reply with the section headings you do see on it and I'll find the spot. No cost.
  - Plan per answer: After 'added': status call as robot, upload 2.0.0 via API, owner saves listing draft, robot submits.
<!-- /q steer-clear.cd97ea41 -->
<!-- q steer-clear.9af7f81d kind=brief cursor=0 project=assistant -->
- **`steer-clear.9af7f81d`**, asked 2026-12-04T14:54:51+00:00
  - Was doing: (not recorded: asked before the handoff note tracked it)
  - Question: Steer Clear: which destination picker ships in 2.0.0?: Which version should go on main and into the 2.0.0 upload?
  - Plan per answer: (not recorded)
<!-- /q steer-clear.9af7f81d -->
<!-- /escalate-to-owner:open -->

### Answered

<!-- escalate-to-owner:answered -->
<!-- /escalate-to-owner:answered -->
