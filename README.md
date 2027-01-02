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
- Each matchup can get one player Over or Under for points, rebounds, or assists using the exact player, number, and side listed by 1xBet. The model checks recent appearances, minutes, and opponent history. It requires a recent matchup availability report and considers players listed Available, listed Probable, or absent from the report.
- When the automatic feed is unavailable, open **Prediction → Import or enter 1xBet lines**. Select up to six PNG, JPEG, or WebP screenshots of the same matchup, including separate screenshots for points, rebounds, and assists. Review the rows from each image and choose its stat if the heading is cropped. **Rank listed lines** compares all reviewed rows together. Screenshot text recognition runs on the current device.
- Manual market rows use the format `Player Name | rebounds | 8.5 | both`. The last field accepts `over`, `under`, or `both` when both are listed. Ranking saves the selected projection on the current device through tipoff and grading. Run the ranking again before tipoff to replace it.
- The calendar checks team winners and the selected player stat separately. Previously recorded points ranges retain their original scoring. Five correct and finalized forecasts display as 5/5. Postponed games stay pending and canceled games or players who did not appear are excluded.
- Forecasts are recorded before tipoff and cannot be generated retroactively. Estimated chances use recent results with a small-sample adjustment.
- The app reads the NBA schedule and official injury reports when reachable and uses ESPN schedule, box score, and matchup pages for additional data and results. A matching NBA injury designation takes precedence over ESPN's game-time label. A dated public-source snapshot covers the Christmas slate and nearby games when data providers are unavailable.

## Sync, storage and deployment

### Vercel

Import this repository as a Next.js project with the root directory left at the repository root. The main scoreboard shows today’s Philippine-time slate until 8 PM, then moves to tomorrow’s games. That change also happens when an open app returns from the background. Dates chosen manually stay selected.

With Vercel system environment variables enabled, the app reads current schedules, box scores, and availability reports, with the bundled snapshot as a fallback. Pregame forecasts are generated on demand and saved in the current browser or installed app. Courtvision checks these forecasts for final results while open and when the app is reopened. Vercel Workflows can also check for player results and deliver Web Push while the app is closed. Results appear in the calendar and on the Notifications page, which opens from the bell. **Enable device alerts** in Settings to show system notifications as results arrive. `COURTVISION_SAVED_PREVIEW=1` limits the board to the bundled game data.

Set the server-side `OPTICODDS_API_KEY` in Vercel to enable automatic player forecasts from [OpticOdds' 1xBet feed](https://opticodds.com/sportsbooks/1xbet-api). The key needs access to NBA player markets from 1xBet. The app reads current main player lines only and refreshes them each minute. Without a key or an available line, the Prediction tab accepts lines you enter from 1xBet.

### Background result alerts on Vercel

Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, and a private COURTVISION_PUSH_SETUP_CODE in the Production environment, then redeploy. The setup code is only for enrolling your own devices. On iPhone or iPad, open the installed Home Screen app, enter the code in Settings, and turn on push notifications. Courtvision then watches the player projections you saved on that device and checks for verified results at five-minute intervals near the end of games. The notification opens the matchup, and the inbox and calendar refresh when you reopen the app.

### Live deployment

Deploy the app as a single Node.js process on a host with HTTPS, outbound access to the data sources, and a persistent disk. Set DATA_DIR to a directory on that disk. The default is data/ in the project. JSON storage serializes writes within one process. Use a shared database before scaling to multiple processes.

The server syncs automatically after startup and every 15 minutes. Set AUTO_SYNC=0 to run from a scheduler. To trigger a sync on demand, run npm run sync with APP_URL pointing to the running app. Set SYNC_SECRET for a publicly reachable deployment and send it in the Authorization bearer header to POST /api/sync. If running the command locally with these values in a file, use node --env-file=.env.local scripts/sync.mjs.

## Install and notifications

- Install from a supported browser, or use **Share → Add to Home Screen** in Safari on iPhone or iPad. A production install requires HTTPS. Localhost works for development.
- Open a matchup, load its player stats, then use browser developer tools to simulate being offline. Reload a previously opened page and confirm the app shows saved data. Reconnect and refresh for new results.
- To enable Web Push, run npm run push:keys. Copy .env.example to .env.local and fill in VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT. Restart the server, open Settings in an online supported browser, and opt in. Store the private key only on the server. On iPhone or iPad, open the installed app before opting in.
- By default notifications cover verified forecasts and the daily summary. Individual updates, new forecasts, and the daily summary can be toggled independently. Delivery requires valid browser subscriptions and outbound Web Push access.
