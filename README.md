# KonaView

A modern, focused browsing experience for high-resolution anime wallpapers from Konachan.

## What it includes

- Responsive masonry browsing
- Latest, random, and rolling popular feeds from 1 day to 1 year
- Daily, weekly, and monthly trending tags
- All-time top tags by catalog usage
- Tag-based browsing, minimum-score filtering, and aspect-ratio filters
- Direct links to original wallpapers, with automatic device-local favorites
- Automatic device-local seen history
- A constrained Cloudflare Worker API proxy
- Automatic GitHub Pages deployment

## Local development

```bash
npm install
npm run dev
```

The production frontend is deployed to GitHub Pages. The Worker source lives in `worker/worker.js` and only exposes normalized, Safe-rated public post metadata.
