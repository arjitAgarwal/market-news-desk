# Market News Desk (Windows)

All your market news sources on one screen, side by side:
RedBox India, CNBC Awaaz, Reuters Business, Moneycontrol, TradingView News Flow and First Squawk,
plus a filtered **News Desk** column (free Telegram + RSS sources, optional X API) and an ET Markets RSS column.

## Run it (ready-made build)
1. Unzip `Market-News-Desk-win64.zip` anywhere (e.g. `C:\Apps\MarketNewsDesk`).
2. Double-click **Market News Desk.exe**. (Windows SmartScreen may warn because the app is unsigned: *More info → Run anyway*.)
3. **Log in to X once** in any X column (use your X username/email + password. Google sign-in is blocked inside embedded browsers).
   The login is saved and shared by all X columns.
4. (Optional) Log in to TradingView in its column for full News Flow access.

## Using it
| Control | What it does |
|---|---|
| ⟳ Refresh all / `Ctrl+R` | Reload every column |
| ＋ Add source | Pick a **Source** and type the **channel / handle** (see below) |
| ▥ Show all columns / ▭ News feed only | Switch between the single full-width News feed (default) and every column |
| ⚙ Settings | Auto-refresh interval, column width, zoom, keywords |
| ◀ ▶ | Reorder columns |
| ⌂ | Go back to the source's home page after clicking around |
| ↗ | Open the current page in your normal browser |
| ✎ / ✕ | Edit / remove a column |

## Adding a source
Click **＋ Add source**, choose the source, type the channel or handle name. The link is built for you.

| Source | What you type | Shown as |
|---|---|---|
| X (Twitter) | `FirstSquawk` or `@FirstSquawk` | live page |
| Telegram channel | public channel name, e.g. `marketnews` | live page (no login needed) |
| YouTube channel | `CNBCAwaaz` | channel's live streams |
| Reddit | subreddit, e.g. `IndianStreetBets` | headlines |
| Bluesky | `reuters.com` | headlines |
| Threads | handle | live page |
| Mastodon | `user@server` | headlines |
| TradingView news | symbol like `NSE:RELIANCE`, or empty for News Flow | live page |
| Google News search | any keywords, e.g. `RBI policy` | headlines |
| RSS / Atom feed | feed URL | headlines |
| Any website | page URL | live page |

- Add **several at once**: `FirstSquawk, DeItaone, LiveSquawk` creates three columns.
- **Paste any link** (e.g. `https://x.com/redboxindia?s=11` or `https://t.me/s/channel`) and the source and handle are filled in automatically.
- Column title and colour are automatic, but you can change them. ✎ on a column edits its source/handle.
- New platforms are added in `renderer/sources.js`, one entry per platform.

## News feed column (merged + filtered)
One column that **reads** your sources and shows only the news, as a single timeline:
**＋ Add source → News feed**, then list the sources separated by commas:

| You type | Source | Cost |
|---|---|---|
| `@FirstSquawk` or `FirstSquawk` | X account, via the official X API | about $0.005 per post fetched |
| `tg:channel` or a t.me link | public Telegram channel | free |
| `r/IndianStreetBets` | Reddit | free |
| any feed link | RSS / Atom | free |

- **Filter** (chosen per column): *News only* hides promos, greetings, polls and link-only posts and keeps posts with
  market signals (English + Hindi terms, numbers, %, ₹/$, tickers, BREAKING markers). *Keywords only* or *Everything* also available.
- The same story from several sources is **merged** into one item ("also @ReutersBiz").
- 👁 on the column header shows the filtered-out posts (dimmed, with the reason), so you can check the filter.
- Mute words (⚙ Settings) hide posts on any topic you do not want.

### Free sources in the default News Desk (verified Dec 2026)
| Source | How it is read |
|---|---|
| Moneycontrol, CNBC-TV18, LiveMint | official Telegram channels `tg:moneycontrolcom`, `tg:cnbc_tv18`, `tg:livemint` |
| ET Markets, LiveMint, Business Standard, CNBC-TV18, BusinessLine | official markets RSS feeds |
| Reuters (markets, India business) | Google News search `site:reuters.com` (Reuters has no public RSS) |
| CNBC Awaaz (Hindi) | Google News search `site:hindi.cnbctv18.com` |
| FirstSquawk, RedBox India | X only: need the X API token |

Moneycontrol's own RSS feeds (`moneycontrol.com/rss/...`) stopped updating around 2024: use its Telegram channel instead.
Each feed contributes at most its newest 50 items.

### X API setup
1. Create an app at the X Developer Console (developer.x.com), buy pay-per-use credits, copy the app's **Bearer token**.
2. Paste it in **⚙ Settings → X API**. It is stored encrypted (Windows DPAPI) in `%APPDATA%\Market News Desk\x-token.bin`
   and never leaves the main process.
3. Cost controls: only posts newer than the last one are fetched (newest 5 per check by default, older ones in between are skipped); replies and reposts are skipped;
   each account is fetched at most every *N* seconds (default 1 hour); fetched posts are cached in `x-cache.json`, so
   restarts cost nothing; X fetching pauses when the **monthly budget** (default $5) is reached.
   Each day gets 1/30 of the budget (about 33 posts at $5), released gradually and shared between accounts. Settings shows this
   month's estimated spend. Prices are estimates; check X's rate card.

The filter lives in `renderer/news-filter.js`: `classify(item) -> { keep, reason }`. Swap in an AI classifier later
without touching anything else.

## Tips
- Auto-refresh **skips a web page or RSS column under your mouse**. The News feed always refreshes and keeps your scroll position.
- Keywords are **highlighted** in RSS columns, and new matching headlines raise a **Windows notification**.
- Links open in your default browser.
- Settings and columns are saved to `%APPDATA%\Market News Desk\config.json`.

## Run from source / develop
Needs Node.js 20+.
```
npm install
npm start            # run
npm run pack:win     # build dist\Market News Desk-win32-x64
```

## Project layout
```
main.js               Main process: window, security, config, RSS / Telegram / X API fetching
preload.js            Safe bridge (window.api) between UI and main process
default-config.json   Default columns and settings
renderer/index.html   UI shell, dialogs
renderer/styles.css   Dark trading-terminal theme
renderer/sources.js   Source catalogue (X, Telegram, YouTube, Reddit...): handle -> link
renderer/app.js       Board, columns, settings. COLUMN_TYPES registry = plug-in point
renderer/news-filter.js  News filter (news vs noise) + duplicate merging
```

## Adding features later
Each column has a `type`. Types are entries in `COLUMN_TYPES` in `renderer/app.js`:

```js
COLUMN_TYPES.mytype = {
  create(col, body, ctx) {           // body = column's DOM area; ctx.loading(bool), ctx.meta(text)
    // build UI inside `body`
    return { refresh() {}, home() {}, currentUrl: () => col.url, applyZoom() {}, destroy() {} };
  },
};
```
Then point a source in `renderer/sources.js` at it with `type: 'mytype'`. Anything needing Node/network
(APIs, files, databases) goes in `main.js` as an `ipcMain.handle(...)` and is exposed in `preload.js`.

Ideas that fit this pattern: a merged single-timeline feed via the official X API, a watchlist /
price ticker, a TradingView chart widget column, keyword alert log, sound alerts, news-to-symbol tagging.

## Notes
- The X columns show the real x.com pages in your logged-in session; nothing is scraped. A merged,
  de-duplicated single timeline of tweets would need the official X API (paid) — the column-type
  design is ready for that.
- X occasionally changes its layout; the CSS that hides X's side menus (`X_COMPACT_CSS` in app.js) may then need a tweak.
