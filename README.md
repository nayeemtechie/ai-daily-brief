# AI Pulse by Nayeem

A dated page of AI news each day. Claude writes one JSON file, GitHub builds and hosts the site. Running cost: $0.

    Claude scheduled task -> editions/YYYY-MM-DD.json -> GitHub Action (check, build) -> GitHub Pages -> ai.nayeemuddin.com

## Set up once

1. Create a **public** GitHub repo named `ai-daily-brief` and push this folder to `main`.
2. In the repo, open Settings > Pages and set Source to **GitHub Actions**.
3. Open the Actions tab and run **Publish** again if the first run failed before step 2. The site is at https://ai.nayeemuddin.com/

### Address

`ai.nayeemuddin.com` is set in Settings > Pages > Custom domain. At the DNS host (Hostinger), a CNAME record named `ai` points to `nayeemtechie.github.io`. If the site is ever switched off, delete that record too. To change the address, also change `url` in `site.config.json`.

## Daily run

`prompts/daily.md` is the scheduled task's instructions. It runs in automatic mode: each edition is committed to `main` and goes live once the checks pass. To take one down, revert its commit on GitHub. The last line of that file explains how to go back to approving editions.

## Commands

    npm run validate   # check the editions
    npm run build      # check, then build dist/

    npm run share      # after a build, draw the share images (needs Chrome and Node 22)

There is nothing to install beyond Node 20 or later, plus Chrome if you want share images locally.

## Share images

Each edition gets a 1200 x 630 image with its lead headline, used when a link is posted. The publish workflow draws it. The design is in `scripts/card.mjs`. If drawing fails, the page still publishes with `src/share-default.png`.

## Verdicts and deadlines

From 24 December 2026 every story needs a verdict (Act now, Test, Watch or Ignore), an action, and a line for at least one of developers, architects and leaders. The definitions are in `prompts/daily.md`, and `prompts/example/` shows the format.

The Deadlines page is built from the `watch` items in every edition. The site also rebuilds just after midnight in India so passed dates move down.

The same dates are published as a calendar feed at `/deadlines.ics`. Calendar apps refresh it on their own schedule. Each event is tied to its `watch` id, so a moved date updates the event.

## Story pages

Every story also has its own page at `/<date>/<id>/`, with its own share image and `NewsArticle` data for search engines. A story that sets `updateOf` links to the earlier one, and the earlier one links forward. The `id` is part of a public address, so do not change it after publishing.

## Company and verdict pages

Each company and verdict has a page listing its stories, linked from the stories and from All dates. Company pages also show upcoming deadlines. They are built from the editions, so there is nothing to maintain.

## Coverage line

From 30 December 2026 each edition should carry `coverage`, which shows readers how many main release pages were read and which were missed. The check warns when it is absent and fails when it is wrong.

## Trust features

- **About page** (`/about/`): who writes the site, how stories are chosen, verdicts, source labels and corrections. The text is in `scripts/build.mjs`.
- **Corrections**: if you change a published edition, add `"updated": [{"date": "YYYY-MM-DD", "text": "What changed"}]` to it. The note shows on that edition and on the About page.
- **Source labels**: `vendor`, `researcher` or `press`. Editions before 29 December 2026 use `primary`.
- **Last checked**: a `watch` item's `checked` date is the last day its source was read.

## Visitor statistics

Counted by GoatCounter, without cookies, at https://nayeemtech.goatcounter.com. The code is `goatcounter` in `site.config.json`; empty it to switch counting off.

## What the check rejects

Missing or non-https sources, future dates, events over 3 days old (7 for `warning` stories or with `catchUp`), more than 8 stories, over-long text, stories repeated from the last 14 days without `updateOf`, a second story from one company without `exception`, and missing or unknown verdicts. A story with no vendor source gets a warning.

## Phase 2: reels

Not built. An optional `reel` object per story can be added later without changing existing editions.
