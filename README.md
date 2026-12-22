# AI Daily Brief

A dated page of AI news each day. Claude writes one JSON file, GitHub builds and hosts the site, and Netlify can provide the address. Running cost: $0.

    Claude scheduled task -> editions/YYYY-MM-DD.json -> GitHub Action (check, build) -> GitHub Pages <- Netlify address (optional)

## Set up once

1. Create a **public** GitHub repo named `ai-daily-brief` and push this folder to `main`.
2. In the repo, open Settings > Pages and set Source to **GitHub Actions**.
3. Open the Actions tab and run **Publish** again if the first run failed before step 2. The site is at https://nayeemtechie.github.io/ai-daily-brief/

If you use another repo name or account, change it in `site.config.json`, `netlify-front/_redirects`, `netlify-front/index.html` and `prompts/daily.md`.

### Netlify address (optional)

1. In Netlify, add a site by **manual deploy** and drop in the `netlify-front` folder.
2. Set `url` in `site.config.json` to the new Netlify address and push.

Do **not** connect the repo to Netlify. Every push would then be a production deploy at 15 credits, and the free plan has 300 a month. The front folder is deployed once and forwards visitors to GitHub Pages, so daily editions use no deploy credits. Visits still use some bandwidth and request credits. If those run out the Netlify address stops, but the GitHub Pages address keeps working.

## Daily run

`prompts/daily.md` is the scheduled task's instructions. It starts in review mode: each edition arrives as a pull request, and merging it publishes the page.

## Commands

    npm run validate   # check the editions
    npm run build      # check, then build dist/

    npm run share      # after a build, draw the share images (needs Chrome and Node 22)

There is nothing to install beyond Node 20 or later, plus Chrome if you want share images locally.

## Share images

Each edition gets a 1200 x 630 image with its lead headline, used when a link is posted. The publish workflow draws it. The design is in `scripts/card.mjs`. If drawing fails, the page still publishes with `src/share-default.png`.

## What the check rejects

Missing or non-https sources, future dates, events over 3 days old (7 with `catchUp`), more than 8 stories, over-long text, and stories repeated from the last 14 days without `updateOf`. A story with no primary source gets a warning.

## Phase 2: reels

Not built. An optional `reel` object per story can be added later without changing existing editions.
