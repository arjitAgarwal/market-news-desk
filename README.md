# Market News Desk (Windows)

Indian market news in four tabs (`Ctrl+1` to `Ctrl+4`):

| Tab | What it shows |
|---|---|
| **News Feed** | Your own sources (Telegram, RSS, Google News, NSE / BSE announcements, Reddit, Bluesky, Mastodon, paid X) merged, filtered and de-duplicated |
| **Market News** | Market-wide news by topic (indices, FII/DII, results, economy, global, commodities, IPO), your own topics, and a search for anything, from Google News |
| **Gain & Loss News** | Split screen: news about stocks gaining (left) and falling (right) |
| **Ask AI** | Questions answered by ChatGPT, Gemini or Claude, optionally with your latest headlines |

News can be shown in **Hindi**: ⚙ Settings → *News language*.

## Run it (ready-made build)
1. Unzip `Market-News-Desk-win64.zip` anywhere (e.g. `C:\Apps\MarketNewsDesk`).
2. Double-click **Market News Desk.exe**. (Windows SmartScreen may warn because the app is unsigned: *More info → Run anyway*.)

## Using it
| Control | What it does |
|---|---|
| ⟳ Refresh / `Ctrl+R` | Refresh now |
| ＋ Add source | Add a channel, account or feed **to the News feed** |
| ⚙ Settings → Manage sources | See every source and delete the ones you do not need |
| ⚙ Settings | News language (original / Hindi), auto-refresh interval, keywords, mute words, reset topics, X API |
| 👁 (feed header) | Show / hide the posts the filter removed |
| ✎ (feed header) | Edit or remove sources, change the filter, title and colour |

## Adding a source
Click **＋ Add source**, choose the source and type the channel or handle name. Free sources are test-read first, so a wrong
name is reported instead of being added.

| Source | What you type | Cost |
|---|---|---|
| X (Twitter) | `FirstSquawk` or `@FirstSquawk` | paid X API |
| Telegram channel | public channel name, e.g. `marketnews` | free |
| NSE / BSE announcements | `NSE`, `BSE` or both | free |
| Reddit | subreddit, e.g. `IndianStreetBets` | free |
| Bluesky | `reuters.com` | free |
| Mastodon | `user@server` | free |
| Google News search | any keywords, e.g. `RBI policy` | free |
| RSS / Atom feed | feed URL | free |

- Add **several at once**: `moneycontrolcom, cnbc_tv18`. Or **paste a link** and the source is detected.
- Pages without a feed (TradingView News Flow, YouTube, Threads, ordinary websites) cannot be added. For a news site
  without RSS, try a Google News search such as `site:reuters.com markets`.
- New platforms with an RSS feed are added in `renderer/sources.js`, one entry per platform.

## Managing sources
**⚙ Settings → Manage sources**, or **View all sources** in the ＋ Add source window, opens a page listing every News Feed source with its type, how many posts it gave, how recent
the newest one is, and any error. **Delete** removes a source at once; **Undo** brings back the last one deleted.
Deleting a source also removes it from Gain & Loss News.

## How the feed works
In the ✎ editor the source list is plain text, separated by commas:

| Entry | Source | Cost |
|---|---|---|
| `@FirstSquawk` or `FirstSquawk` | X account, via the official X API | about $0.005 per post fetched |
| `tg:channel` or a t.me link | public Telegram channel | free |
| `nse:announcements`, `bse:announcements` | company filings with the exchange | free |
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

### NSE and BSE announcements
What companies file with the exchanges, often before news sites report it: board meetings and results, orders won, acquisitions, fund raising,
dividends, credit ratings, management changes, legal orders, price-movement queries and similar. Clicking one opens the filing.

- Routine filings (trading window closures, fund NAVs, shareholding disclosures, newspaper copies...) are left out, as are filings the
  company labelled only "General" or "Updates", which are occasionally important. The word lists are in `exchanges.js`.
- Up to the newest 75 per exchange are shown, read at most about once a minute. BSE shows filings from the last 3 days.
- The exchanges often give only the kind of filing, not a real headline; open the filing for details.
- NSE is read from its official RSS feed. BSE is read from the data service behind its website, which is not a documented API and may change.
- They are not used in Gain & Loss News.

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

## Choosing your Market News topics
In **Market News**, type a word such as `Banks` in the search box and click **＋ Add topic**. It becomes a button next to the
built-in topics. Add several at once with commas (`Banks, Auto, Pharma`); click **×** on any topic, built-in or
your own, to remove it.

- **⚙ Settings → Reset to original topics** brings back the built-in topics and removes your own. To bring back just one built-in
  topic, add it again by its name, e.g. `IPO`.
- There can be at most **12 topics** in total (the button shows how many are used), because each one is an extra Google News request
  in **All** and Google refuses too many (HTTP 429).
- A topic you add shows Google News results for exactly those words from the last 7 days (newest 50, before filtering). If they are too broad, be more
  specific: `bank shares`, or `auto OR EV`.
- **All** shows every topic you have kept or added (last 24 hours).

## Gain & Loss News
Reads your News Feed sources plus Google News searches, and sorts by what the **headline says** about shares ("surges", "upper circuit",
"52-week high" / "slumps", "lower circuit", "down 5%", and Hindi equivalents). No prices are used. Headlines about only the Sensex, gold,
profits and so on are left out; one naming both rising and falling stocks appears on both sides. The words are in `renderer/momentum.js`.

## News in Hindi
**⚙ Settings → News language → हिन्दी** shows headlines in Hindi in the News Feed, Market News and Gain & Loss News tabs, and in
keyword notifications. Hover over a headline to see the original. Menus, buttons and source names stay in English.

- Headlines are sent to Google Translate's free web endpoint; no key is needed. It is unofficial, so it may be limited or stop
  working: the app then shows the original text with a warning, and tries again on a later refresh (after at least a minute).
- Machine translation can get names and numbers wrong. Check the original before acting on a headline.
- Keywords, mute words, the filter and Ask AI use the original text. An English keyword still marks and alerts on its headline,
  but the word itself is highlighted only if it stays in English in the translation.
- Posts removed by the filter (👁) are not translated.
- Translations are cached in `%APPDATA%\Market News Desk\translations.json`, so each headline is normally sent once.

## Stock impact
### Automatic tags (no AI)
News that is clearly good or bad for an NSE stock gets a tag: ▲ green for good, ▼ red for bad. It works by fixed rules on this PC: free, instant, no key.
Hover over a tag to see the words that caused it. Turn tags off in **⚙ Settings**.

- **Solid tag**: the headline is about that company (shares up or down, order won, penalty, upgrade, CEO resigns...).
- **Dashed tag**: an indirect effect of a market event, from a fixed table (crude oil, rupee, gold, repo rate, steel prices, H-1B, monsoon).
- Most news gets no tag: when a headline is unclear, mixed, a question or a forecast, none is shown. Hindi headlines are not tagged.
- The rules read words, not meaning, and can be wrong. A tag says what the headline suggests, not what the price will do.
- Rules and the event table are in `renderer/stock-tags.js`. Company names come from NSE's lists; refresh them with `node tools/update-companies.js`.

### Impact button (AI)
Every news item has a **± Impact** button. It asks the AI provider chosen in Settings which NSE / BSE stocks the news may help
(▲ positive) or hurt (▼ negative), with a short reason. *Indirect* marks a knock-on effect, e.g. on a supplier or rival.

- Needs an API key (see *Ask AI setup*). Each new click is one AI request, so it uses your quota or credit; answers are
  cached in `%APPDATA%\Market News Desk\impact.json` and cost nothing the second time.
- Reasons are in Hindi when the news language is Hindi.
- The AI sees only the headline and short summary, not the full article or filing, and does not look at prices. It can be wrong: this
  is not investment advice.

## Ask AI setup
**⚙ Settings → Ask AI**: choose a provider, paste its API key, and optionally a model (*Test key and list models* shows the choices).

| Provider | Key from | Cost |
|---|---|---|
| Gemini (default) | aistudio.google.com | free tier on the default model, with daily limits |
| ChatGPT | platform.openai.com | pay per use, separate from ChatGPT Plus |
| Claude | platform.claude.com | pay per use, separate from Claude Pro |

Keys are encrypted (Windows DPAPI) in `%APPDATA%\Market News Desk\ai-keys.bin` and never leave the main process except to their provider.
With *Include my latest news* ticked, each question also sends up to 100 headlines.
On supported Claude models, a question the model declines is retried automatically on another Claude model.

## Tips
- Auto-refresh keeps your scroll position, so it never jumps while you're reading.
- Keywords are **highlighted**, and new matching headlines raise a **Windows notification**.
- Links open in your default browser.
- Settings and sources are saved to `%APPDATA%\Market News Desk\config.json`. Upgrading from the multi-column version
  saves the old layout next to it as `config.before-feed-only.json`.

## Run from source / develop
Needs Node.js 22.12+.
```
npm install
npm start            # run
npm run pack:win     # build dist\Market News Desk-win32-x64
```

## Project layout
```
main.js               Main process: window, security, config, RSS / Telegram / X API fetching
ai.js                 Ask AI: ChatGPT, Gemini and Claude, streaming
impact.js             Stock impact of a news item, through the AI provider
exchanges.js          NSE and BSE announcements
translate.js          Hindi translation of headlines, with a cache
preload.js            Safe bridge (window.api) between UI and main process
default-config.json   Default sources and settings
renderer/index.html   UI shell, dialogs
renderer/styles.css   Dark trading-terminal theme
renderer/sources.js   Source catalogue: name -> feed entry
renderer/app.js       News feed, dialogs, settings
renderer/market.js    Market News tab
renderer/momentum.js  Gain & Loss News tab
renderer/ai-view.js   Ask AI tab
renderer/sources-view.js  Sources page
renderer/stock-tags.js   Automatic stock tags
renderer/companies.js    NSE company names (generated by tools/update-companies.js)
renderer/impact-view.js  Impact button and answer
renderer/news-filter.js  News filter (news vs noise) + duplicate merging
```
