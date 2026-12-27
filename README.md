# Courtvision

Courtvision is an installable NBA analytics app. Dates, tipoff times, and result summaries use Philippine time. The dashboard tracks one team winner forecast and one player performance projection per game when enough pregame data is available.

## Run locally

Requires Node.js 24.

```sh
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). For the Christmas slate, open [December 26, 2026](http://localhost:3000/?date=2026-12-26).

```sh
npm test
npm run typecheck
npm run build
npm start
```

## How results are scored

- The model uses recent form, season record, home court, rest, and available head-to-head results. Estimated offensive and defensive ratings use points per 100 estimated possessions when at least five complete recent box scores are available.
- Each matchup gets one Over or Under forecast for points, rebounds, or assists when the data supports it. The model checks recent appearances, minutes, and opponent history. It requires a recent matchup availability report and allows players listed Available, listed Probable, or absent from the report. Probable and unlisted players still need lineup confirmation.
- The calendar checks team winners and the selected player stat separately. Previously recorded points ranges retain their original scoring. Five correct and finalized forecasts display as 5/5. Postponed games stay pending and canceled games or players who did not appear are excluded.
- Forecasts are recorded before tipoff and cannot be generated retroactively. Estimated chances use recent results with a small-sample adjustment.
- The app reads the NBA schedule feed when reachable and uses ESPN schedule, box score, and matchup pages for additional data and results. A dated public-source snapshot covers the Christmas slate and nearby games when data providers are unavailable. ESPN page layouts and feed availability can change.

## Sync, storage and deployment

### Vercel

Import this repository as a Next.js project with the root directory left at the repository root. The main scoreboard shows today’s Philippine-time slate until 8 PM, then moves to tomorrow’s games. That change also happens when an open app returns from the background. Dates chosen manually stay selected.

With Vercel system environment variables enabled, the app reads current schedules, box scores, and availability reports, with the bundled snapshot as a fallback. Pregame predictions are generated on demand from available data. New predictions are not archived in the calendar in Vercel mode, which also disables push. COURTVISION_SAVED_PREVIEW=1 limits the app to the bundled data. Neither mode needs API keys.

### Live deployment

Deploy the app as a single Node.js process on a host with HTTPS, outbound access to the data sources, and a persistent disk. Set DATA_DIR to a directory on that disk. The default is data/ in the project. JSON storage serializes writes within one process. Use a shared database before scaling to multiple processes.

The server syncs automatically after startup and every 15 minutes. Set AUTO_SYNC=0 to run from a scheduler. To trigger a sync on demand, run npm run sync with APP_URL pointing to the running app. Set SYNC_SECRET for a publicly reachable deployment and send it in the Authorization bearer header to POST /api/sync. If running the command locally with these values in a file, use node --env-file=.env.local scripts/sync.mjs.

## Install and notifications

- Install from a supported browser, or use **Share → Add to Home Screen** in Safari on iPhone or iPad. A production install requires HTTPS. Localhost works for development.
- Open a matchup, load its player stats, then use browser developer tools to simulate being offline. Reload a previously opened page and confirm the app shows saved data. Reconnect and refresh for new results.
- To enable Web Push, run npm run push:keys. Copy .env.example to .env.local and fill in VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT. Restart the server, open Settings in an online supported browser, and opt in. Store the private key only on the server. On iPhone or iPad, open the installed app before opting in.
- By default notifications cover verified forecasts and the daily summary. Individual updates, new forecasts, and the daily summary can be toggled independently. Delivery requires valid browser subscriptions and outbound Web Push access.
