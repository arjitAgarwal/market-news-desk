# Market News Desk (Windows)

All your market news in one filtered, de-duplicated **News feed**: Telegram channels, RSS feeds,
Google News searches, Reddit, Bluesky, Mastodon and (optionally, paid) X accounts.

## Run it (ready-made build)
1. Unzip `Market-News-Desk-win64.zip` anywhere (e.g. `C:\Apps\MarketNewsDesk`).
2. Double-click **Market News Desk.exe**. (Windows SmartScreen may warn because the app is unsigned: *More info → Run anyway*.)

## Using it
| Control | What it does |
|---|---|
| ⟳ Refresh / `Ctrl+R` | Refresh now |
| ＋ Add source | Add a channel, account or feed **to the News feed** |
| ⚙ Settings | Auto-refresh interval, keywords, mute words, X API |
| 👁 (feed header) | Show / hide the posts the filter removed |
| ✎ (feed header) | Edit or remove sources, change the filter, title and colour |

## Adding a source
Click **＋ Add source**, choose the source and type the channel or handle name. Free sources are test-read first, so a wrong
name is reported instead of being added.

| Source | What you type | Cost |
|---|---|---|
| X (Twitter) | `FirstSquawk` or `@FirstSquawk` | paid X API |
| Telegram channel | public channel name, e.g. `marketnews` | free |
| Reddit | subreddit, e.g. `IndianStreetBets` | free |
| Bluesky | `reuters.com` | free |
| Mastodon | `user@server` | free |
| Google News search | any keywords, e.g. `RBI policy` | free |
| RSS / Atom feed | feed URL | free |

- Add **several at once**: `moneycontrolcom, cnbc_tv18`. Or **paste a link** and the source is detected.
- Pages without a feed (TradingView News Flow, YouTube, Threads, ordinary websites) cannot be added. For a news site
  without RSS, try a Google News search such as `site:reuters.com markets`.
- New platforms with an RSS feed are added in `renderer/sources.js`, one entry per platform.

## How the feed works
In the ✎ editor the source list is plain text, separated by commas:

| Entry | Source | Cost |
|---|---|---|
| `@FirstSquawk` or `FirstSquawk` | X account, via the official X API | about $0.005 per post fetched |
| `tg:channel` or a t.me link | public Telegram channel | free |
| `r/IndianStreetBets` | Reddit | free |
| any feed link | RSS / Atom | free |

- **Filter** (chosen in ✎): *News only* hides promos, greetings, polls and link-only posts and keeps posts with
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
- Auto-refresh keeps your scroll position, so it never jumps while you're reading.
- Keywords are **highlighted**, and new matching headlines raise a **Windows notification**.
- Links open in your default browser.
- Settings and sources are saved to `%APPDATA%\Market News Desk\config.json`. Upgrading from the multi-column version
  saves the old layout next to it as `config.before-feed-only.json`.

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
default-config.json   Default sources and settings
renderer/index.html   UI shell, dialogs
renderer/styles.css   Dark trading-terminal theme
renderer/sources.js   Source catalogue: name -> feed entry
renderer/app.js       News feed, dialogs, settings
renderer/news-filter.js  News filter (news vs noise) + duplicate merging
```
