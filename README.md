# Market News Desk (Windows)

All your market news sources on one screen, side by side:
RedBox India, CNBC Awaaz, Reuters Business, Moneycontrol, TradingView News Flow and First Squawk,
plus a native Moneycontrol RSS column as an example.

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

## Tips
- Auto-refresh **skips the column under your mouse**, so it never jumps while you're reading.
- Keywords are **highlighted** in RSS columns, and new matching headlines raise a **Windows notification**.
- Links open in your default browser.
- Settings and columns are saved to `%APPDATA%\market-news-desk\config.json`.

## Run from source / develop
Needs Node.js 20+.
```
npm install
npm start            # run
npm run pack:win     # build dist\Market News Desk-win32-x64
```

## Project layout
```
main.js               Main process: window, security, config storage, RSS fetching
preload.js            Safe bridge (window.api) between UI and main process
default-config.json   Default columns and settings
renderer/index.html   UI shell, dialogs
renderer/styles.css   Dark trading-terminal theme
renderer/sources.js   Source catalogue (X, Telegram, YouTube, Reddit...): handle -> link
renderer/app.js       Board, columns, settings. COLUMN_TYPES registry = plug-in point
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
