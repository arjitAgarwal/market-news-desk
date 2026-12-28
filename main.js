// Market News Desk - main process
const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { XMLParser } = require('fast-xml-parser');

const DEFAULT_CONFIG = require('./default-config.json');
const createAI = require('./ai');
const createTranslator = require('./translate');
const createExchanges = require('./exchanges');
const createImpact = require('./impact');
// Plain Chrome user agent (some sites serve degraded pages to "Electron" UAs)
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const userFile = (name) => path.join(app.getPath('userData'), name);
const configPath = () => userFile('config.json');

function loadConfig() {
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  }
  if (migrate(saved)) saveConfig(saved);
  return { ...DEFAULT_CONFIG, ...saved };
}

// One-time upgrades for configs saved by older versions. Each runs once, so a
// column the user later removes is not added back.
function migrate(cfg) {
  const done = new Set(cfg.migrations || []);
  let changed = false;
  if (!done.has('news-feed-column')) {
    if (Array.isArray(cfg.columns) && !cfg.columns.some((c) => c.type === 'news')) {
      const def = DEFAULT_CONFIG.columns.find((c) => c.type === 'news');
      if (def) cfg.columns.unshift({ ...def });
    }
    done.add('news-feed-column');
    changed = true;
  }
  if (!done.has('free-sources-v1')) {
    // Swap the first News feed default (5 paid X accounts + a dead Moneycontrol feed) for
    // verified free Telegram/RSS sources; only if the user never edited that list.
    const OLD_NEWS = '@FirstSquawk, @redboxindia, @cnbc_awaaz, @ReutersBiz, @moneycontrolcom, https://www.moneycontrol.com/rss/latestnews.xml';
    const DEAD_MC = 'https://www.moneycontrol.com/rss/latestnews.xml'; // stopped updating around 2024
    const defNews = DEFAULT_CONFIG.columns.find((c) => c.type === 'news');
    const defEt = DEFAULT_CONFIG.columns.find((c) => c.id === 'et_rss');
    for (const col of cfg.columns || []) {
      if (col.type === 'news' && col.handle === OLD_NEWS && defNews) col.handle = defNews.handle;
      if (col.type === 'rss' && col.url === DEAD_MC && defEt) {
        Object.assign(col, { title: defEt.title, url: defEt.url, handle: defEt.handle });
      }
    }
    done.add('free-sources-v1');
    changed = true;
  }
  if (!done.has('single-feed-v1')) {
    const OLD_X_COLUMNS = ['redboxindia', 'cnbc_awaaz', 'reutersbiz', 'moneycontrolcom', 'firstsquawk'];
    // X accounts the user added as their own column join the feed too
    const news = (cfg.columns || []).find((c) => c.type === 'news');
    if (news) {
      const listed = String(news.handle || '').toLowerCase().split(/[\s,]+/).map((h) => h.replace(/^@/, ''));
      for (const col of cfg.columns) {
        const h = String(col.handle || '').replace(/^@/, '');
        if (col.source !== 'x' || !h || listed.includes(h.toLowerCase())) continue;
        if (OLD_X_COLUMNS.includes(h.toLowerCase())) continue; // default columns, not the user's choice
        news.handle = `@${h}, ${news.handle}`;
        listed.push(h.toLowerCase());
      }
    }
    // Low-spend X defaults, unless the user had chosen their own values
    if (cfg.xMinIntervalSeconds === 60) cfg.xMinIntervalSeconds = DEFAULT_CONFIG.xMinIntervalSeconds;
    if (cfg.xMonthlyBudgetUSD === 20) cfg.xMonthlyBudgetUSD = DEFAULT_CONFIG.xMonthlyBudgetUSD;
    done.add('single-feed-v1');
    changed = true;
  }
  if (!done.has('feed-only-v1')) {
    // The app is now just the News feed. Keep a copy of the old layout, move readable
    // columns (RSS, Telegram, extra feeds) into the feed, and drop the other panels.
    try { fs.copyFileSync(configPath(), userFile('config.before-feed-only.json')); } catch {}
    const cols = cfg.columns || [];
    const news = cols.find((c) => c.type === 'news') || { ...DEFAULT_CONFIG.columns[0] };
    const add = (h) => { if (h && !news.handle.includes(h)) news.handle += `, ${h}`; };
    for (const c of cols) {
      if (c === news) continue;
      if (c.type === 'news') String(c.handle || '').split(/[\s,]+/).forEach(add);
      else if (c.type === 'rss') add(c.url);
      else if (c.source === 'telegram') add(`tg:${String(c.handle).replace(/^@/, '')}`);
    }
    cfg.columns = [news];
    for (const k of ['singleFeed', 'columnWidth', 'zoom']) delete cfg[k];
    done.add('feed-only-v1');
    changed = true;
  }
  if (!done.has('exchange-filings-v1')) {
    // NSE and BSE announcements join the existing feed
    const news = (cfg.columns || []).find((c) => c.type === 'news');
    if (news) {
      for (const e of ['nse:announcements', 'bse:announcements']) {
        if (!String(news.handle || '').toLowerCase().includes(e)) news.handle = [news.handle, e].filter(Boolean).join(', ');
      }
    }
    done.add('exchange-filings-v1');
    changed = true;
  }
  if (changed) cfg.migrations = [...done];
  return changed;
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}
const readJson = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};
const saveConfig = (cfg) => writeJson(configPath(), cfg);

const isHttp = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 950,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b0e14',
    title: 'Market News Desk',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep refreshing on time when covered or minimised
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

// ---------- text helpers ----------
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
const text = (v) => (v == null ? '' : typeof v === 'object' ? v['#text'] ?? '' : String(v));
const decodeEntities = (s) => String(s)
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const stripHtml = (s) => decodeEntities(text(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

// ---------- RSS / Atom ----------
async function fetchFeed(url) {
  if (!isHttp(url)) throw new Error('Invalid feed URL');
  const res = await fetch(url, { headers: { 'User-Agent': CHROME_UA, Accept: 'application/rss+xml, application/xml, text/xml, */*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const doc = xml.parse(await res.text());

  // RSS 2.0
  let items = doc?.rss?.channel?.item;
  if (items) {
    items = [].concat(items).map((it) => ({
      title: stripHtml(it.title) || stripHtml(it.description).slice(0, 280), // Bluesky / Mastodon posts have no title
      link: text(it.link),
      date: text(it.pubDate) || text(it['dc:date']),
      summary: stripHtml(it.description).slice(0, 280),
    }));
  } else {
    // Atom
    const entries = [].concat(doc?.feed?.entry || []);
    items = entries.map((en) => {
      const links = [].concat(en.link || []);
      const alt = links.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') || links[0] || {};
      return {
        title: stripHtml(en.title) || stripHtml(en.summary || en.content).slice(0, 280),
        link: alt['@_href'] || '',
        date: text(en.updated) || text(en.published),
        summary: stripHtml(en.summary || en.content).slice(0, 280),
      };
    });
  }
  if (!items.length && !doc?.rss && !doc?.feed) throw new Error('Not an RSS/Atom feed');
  return items.filter((i) => i.title);
}

// ---------- Telegram (public channel web preview, t.me/s/<channel>) ----------
async function fetchTelegram(channel) {
  if (!/^[A-Za-z0-9_]{3,64}$/.test(channel)) throw new Error('Invalid channel name');
  const res = await fetch(`https://t.me/s/${channel}`, { headers: { 'User-Agent': CHROME_UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const chunks = html.split('class="tgme_widget_message_wrap').slice(1);
  if (!chunks.length) throw new Error('No public posts (channel missing or web preview disabled)');
  const out = [];
  for (const c of chunks) {
    const post = c.match(/data-post="([^"]+)"/)?.[1];
    const body = c.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    if (!post || !body) continue; // media-only or service message
    const msg = decodeEntities(body.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ''))
      .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (!msg) continue;
    out.push({
      id: `tg:${post}`, kind: 'telegram', source: `TG · ${channel}`,
      text: msg, link: `https://t.me/${post}`, date: c.match(/<time[^>]*datetime="([^"]+)"/)?.[1] || '',
    });
  }
  return out.reverse(); // newest first
}

// ---------- X API (official, pay-per-use) ----------
// Estimated prices in USD; check the live rate card at docs.x.com.
const X_PRICE = { postRead: 0.005, userRead: 0.01 };
const X_API = 'https://api.x.com/2';
const tokenFile = () => userFile('x-token.bin');
const xCacheFile = () => userFile('x-cache.json');
const xUsageFile = () => userFile('x-usage.json');

let xCache = null; // { users: {handle: {id, username}}, timelines: {handle: {sinceId, lastFetch, posts}} }
let xUsage = null; // { month: 'YYYY-MM', postReads, userReads, day: 'YYYY-MM-DD', dayUSD }
let xReservedUSD = 0; // worst-case cost of requests in flight
let xCacheTimer = null;
const xBlockedUntil = {}; // endpoint -> ms timestamp (after HTTP 429)
const xInflight = new Map();

function getXToken() {
  try {
    const buf = fs.readFileSync(tokenFile());
    return safeStorage.decryptString(buf);
  } catch { return ''; }
}
function setXToken(token) {
  const t = String(token || '').trim().replace(/^Bearer\s+/i, '');
  if (!t) { try { fs.unlinkSync(tokenFile()); } catch {} return; }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is not available; token not saved');
  fs.mkdirSync(path.dirname(tokenFile()), { recursive: true });
  fs.writeFileSync(tokenFile(), safeStorage.encryptString(t));
}

const monthKey = () => new Date().toISOString().slice(0, 7);
function usage() {
  if (!xUsage) xUsage = readJson(xUsageFile(), {});
  if (xUsage.month !== monthKey()) xUsage = { month: monthKey(), postReads: 0, userReads: 0, day: xUsage.day, dayUSD: xUsage.dayUSD };
  const day = new Date().toLocaleDateString('en-CA'); // local date
  if (xUsage.day !== day) { xUsage.day = day; xUsage.dayUSD = 0; }
  return xUsage;
}
const usageCost = (u) => u.postReads * X_PRICE.postRead + u.userReads * X_PRICE.userRead;
function addUsage(kind, n) {
  const u = usage();
  u[kind] += n;
  u.dayUSD += n * (kind === 'postReads' ? X_PRICE.postRead : X_PRICE.userRead);
  writeJson(xUsageFile(), u);
}
// Spread the monthly budget: each day gets 1/30 of it, released gradually through the
// day so a busy morning cannot use it all. A never-fetched account may use the full day's share.
function withinDailyShare(budget, cost, firstFetch) {
  const now = new Date();
  const elapsed = (now.getHours() * 60 + now.getMinutes()) / 1440;
  return usage().dayUSD + xReservedUSD + cost <= (budget / 30) * (firstFetch ? 1 : elapsed) + 1e-9;
}
const usageReport = () => {
  const u = usage();
  return { ...u, costUSD: Math.round(usageCost(u) * 100) / 100 };
};

function cache() {
  if (!xCache) xCache = readJson(xCacheFile(), { users: {}, timelines: {} });
  return xCache;
}
function saveCacheSoon() {
  clearTimeout(xCacheTimer);
  xCacheTimer = setTimeout(() => writeJson(xCacheFile(), xCache), 1000);
}

function xErrorText(status, body) {
  const detail = body?.detail || body?.title || body?.errors?.[0]?.message || body?.errors?.[0]?.detail || '';
  if (status === 401) return 'X rejected the token (check the Bearer token in Settings)';
  if (status === 402) return `X API credits used up: top up in the X Developer Console${detail ? ` (${detail})` : ''}`;
  if (status === 403) return `X API access denied${detail ? `: ${detail}` : ''}`;
  return `X API HTTP ${status}${detail ? `: ${detail}` : ''}`;
}

async function xGet(endpoint, pathname, params = {}) {
  const token = getXToken();
  if (!token) { const e = new Error('No X API token: add it in ⚙ Settings'); e.code = 'no-token'; throw e; }
  if (Date.now() < (xBlockedUntil[endpoint] || 0)) {
    throw new Error(`X rate limit: paused until ${new Date(xBlockedUntil[endpoint]).toLocaleTimeString('en-IN')}`);
  }
  const url = new URL(X_API + pathname);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 429) {
    const reset = Number(res.headers.get('x-rate-limit-reset')) * 1000;
    xBlockedUntil[endpoint] = reset > Date.now() ? reset : Date.now() + 15 * 60 * 1000;
    throw new Error(`X rate limit: paused until ${new Date(xBlockedUntil[endpoint]).toLocaleTimeString('en-IN')}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(xErrorText(res.status, body));
  return body;
}

function xPostText(t) {
  let s = t.note_tweet?.text || t.text || '';
  const urls = [...(t.entities?.urls || []), ...(t.note_tweet?.entities?.urls || [])];
  for (const u of urls) {
    if (!u.url) continue;
    const media = /^pic\.(x|twitter)\.com/i.test(u.display_url || '') || u.media_key;
    s = s.split(u.url).join(media ? '' : (u.display_url || u.expanded_url || ''));
  }
  return decodeEntities(s).trim();
}

// Returns { items, error? }. Cached posts are always returned, so errors never blank the column.
async function fetchXHandle(handle) {
  const key = handle.toLowerCase();
  if (xInflight.has(key)) return xInflight.get(key);
  const job = (async () => {
    const cfg = loadConfig();
    const c = cache();
    const tl = (c.timelines[key] ||= { sinceId: null, lastFetch: 0, posts: [] });
    if (!getXToken()) return { items: tl.posts, error: 'No X API token', code: 'no-token' };
    const minMs = Math.max(15, Number(cfg.xMinIntervalSeconds) || 60) * 1000;
    if (Date.now() - tl.lastFetch < minMs) return { items: tl.posts };

    const budget = Number(cfg.xMonthlyBudgetUSD) || 0;
    if (budget > 0 && usageCost(usage()) >= budget) {
      return { items: tl.posts, error: `Monthly X budget of $${budget} reached: X fetching paused (raise it in ⚙ Settings)` };
    }

    // X accepts 5-100 per request and returns the newest ones; every returned post is billed
    const perFetch = Math.min(100, Math.max(5, Math.round(Number(cfg.xPostsPerFetch)) || 5));
    const maxCost = perFetch * X_PRICE.postRead + (c.users[key] ? 0 : X_PRICE.userRead);
    if (budget > 0 && !withinDailyShare(budget, maxCost, !tl.lastFetch)) return { items: tl.posts };

    xReservedUSD += maxCost;
    tl.lastFetch = Date.now(); // also on failure, so errors are retried at the normal pace
    try {
      let user = c.users[key];
      if (!user) {
        const r = await xGet('users', `/users/by/username/${encodeURIComponent(handle)}`);
        addUsage('userReads', 1);
        if (!r.data) throw new Error(`X account @${handle} not found`);
        user = c.users[key] = { id: r.data.id, username: r.data.username };
      }
      const r = await xGet('tweets', `/users/${user.id}/tweets`, {
        max_results: perFetch,
        since_id: tl.sinceId || undefined,
        exclude: 'replies,retweets',
        'tweet.fields': 'created_at,note_tweet,entities',
      });
      const data = r.data || [];
      if (data.length) addUsage('postReads', data.length);
      if (r.meta?.newest_id) tl.sinceId = r.meta.newest_id;
      const fresh = data.map((t) => ({
        id: `x:${t.id}`, kind: 'x', source: `@${user.username}`,
        text: xPostText(t), link: `https://x.com/${user.username}/status/${t.id}`, date: t.created_at || '',
      }));
      tl.posts = [...fresh, ...tl.posts].slice(0, 200);
      return { items: tl.posts };
    } catch (err) {
      return { items: tl.posts, error: err.message, code: err.code };
    } finally {
      xReservedUSD -= maxCost;
      saveCacheSoon();
    }
  })();
  xInflight.set(key, job);
  try { return await job; } finally { xInflight.delete(key); }
}

// Free sources: short memo so several columns / quick refreshes don't refetch
const freeCache = new Map(); // key -> { at, items }
function memo(key, fn, ms = 20000) {
  const hit = freeCache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.items;
  const items = fn(); // a promise, so simultaneous requests share one download
  freeCache.set(key, { at: Date.now(), items });
  items.catch(() => freeCache.delete(key));
  return items;
}

const exchanges = createExchanges({ parseXml: (s) => xml.parse(s), stripHtml, userAgent: CHROME_UA });

async function fetchNewsSource(src) {
  if (src.kind === 'x') {
    if (!/^[A-Za-z0-9_]{1,15}$/.test(src.id)) throw new Error('Invalid X handle');
    const r = await fetchXHandle(src.id);
    if (r.error) { const e = new Error(r.error); e.code = r.code; e.items = r.items; throw e; }
    return r.items;
  }
  if (src.kind === 'exchange') {
    if (!Object.hasOwn(exchanges, src.id)) throw new Error('Unknown exchange');
    return memo(`exchange:${src.id}`, exchanges[src.id], 55000); // at most about once a minute
  }
  if (src.kind === 'telegram') return memo(`tg:${src.id}`, () => fetchTelegram(src.id));
  if (src.kind === 'rss') {
    return memo(`rss:${src.id}`, async () => {
      const host = new URL(src.id).hostname.replace(/^www\./, '');
      const google = host === 'news.google.com';
      // Newest 50 per feed, so one busy feed (some return 200 items) cannot crowd out the rest
      const items = (await fetchFeed(src.id))
        .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
        .slice(0, 50);
      return items.map((it) => {
        let title = it.title;
        let source = host;
        // Google News titles end in " - Publisher": show the publisher as the source
        const m = google && title.match(/^(.*\S)\s+-\s+([^-]{2,60})$/);
        if (m) { title = m[1]; source = m[2].trim(); }
        return {
          id: `rss:${it.link || it.title}`, kind: 'rss', source,
          text: title, summary: google ? '' : it.summary, link: it.link, date: it.date,
        };
      });
    });
  }
  throw new Error(`Unknown source type "${src.kind}"`);
}

// ---------- IPC ----------
ipcMain.handle('config:get', () => loadConfig());
ipcMain.handle('config:save', (_e, cfg) => {
  saveConfig(cfg);
  return true;
});
ipcMain.handle('config:reset', () => {
  try { fs.unlinkSync(configPath()); } catch {}
  return loadConfig();
});
ipcMain.handle('open:external', (_e, url) => {
  if (isHttp(url)) shell.openExternal(url);
});

ipcMain.handle('news:fetch', async (_e, sources) => {
  const list = Array.isArray(sources) ? sources.slice(0, 60) : [];
  // Longest-waiting X accounts go first, so a small budget is shared fairly
  const waited = (s) => (s.kind === 'x' ? cache().timelines[String(s.id).toLowerCase()]?.lastFetch || 0 : 0);
  list.sort((a, b) => waited(a) - waited(b));
  const results = await Promise.allSettled(list.map(fetchNewsSource));
  const items = [];
  const errors = [];
  let noToken = false;
  const perSource = results.map((r, i) => {
    const got = r.value || r.reason?.items || [];
    return {
      kind: list[i].kind, id: list[i].id, count: got.length,
      newest: got.reduce((max, it) => Math.max(max, Date.parse(it.date) || 0), 0),
      noToken: r.reason?.code === 'no-token',
      error: r.status === 'rejected' ? r.reason?.message || String(r.reason) : '',
    };
  });
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') { items.push(...r.value); return; }
    if (r.reason?.items) items.push(...r.reason.items);
    if (r.reason?.code === 'no-token') { noToken = true; return; }
    errors.push({ source: list[i].label || list[i].id, message: r.reason?.message || String(r.reason) });
  });
  return { items, errors, noToken, sources: perSource, usage: usageReport() };
});

// Hindi news
const translator = createTranslator({
  load: () => readJson(userFile('translations.json'), []),
  store: (entries) => writeJson(userFile('translations.json'), entries),
});
ipcMain.handle('news:toHindi', (_e, texts) =>
  translator.toHindi(Array.isArray(texts) ? texts.slice(0, 500).map(String) : []));

ipcMain.handle('x:status', () => ({
  hasToken: !!getXToken(),
  encryption: safeStorage.isEncryptionAvailable(),
  usage: usageReport(),
  prices: X_PRICE,
}));
ipcMain.handle('x:setToken', (_e, token) => {
  setXToken(token);
  return !!getXToken();
});

// Ask AI
const ai = createAI({ keyFile: () => userFile('ai-keys.bin'), safeStorage });
const aiRunning = new Map(); // request id -> AbortController
ipcMain.handle('ai:status', () => ai.status());
ipcMain.handle('ai:setKey', (_e, provider, key) => ai.setKey(provider, key));
ipcMain.handle('ai:models', (_e, provider) => ai.models(provider));
ipcMain.handle('ai:stop', (_e, id) => aiRunning.get(id)?.abort());
// Stock impact of one news item, from the provider chosen in Settings
const impact = createImpact({
  ask: (request, onText, signal) => {
    const cfg = loadConfig().ai || {};
    const provider = cfg.provider || 'gemini';
    return ai.ask({ provider, model: cfg.models?.[provider], ...request }, onText, signal);
  },
  load: () => readJson(userFile('impact.json'), []),
  store: (entries) => writeJson(userFile('impact.json'), entries),
});
ipcMain.handle('ai:impact', async (_e, item) => {
  try {
    return await impact({
      text: String(item?.text || '').slice(0, 4000), summary: String(item?.summary || '').slice(0, 1000),
      source: String(item?.source || ''), date: String(item?.date || ''), hindi: !!item?.hindi,
    });
  } catch (err) {
    if (/abort|timeout/i.test(err.name)) throw new Error('The AI took too long. Try again.');
    if (err instanceof TypeError && /fetch failed|terminated/.test(err.message)) throw new Error('Could not reach the AI provider. Check your internet connection.');
    throw err;
  }
});
ipcMain.handle('ai:ask', async (e, { id, provider, model, messages }) => {
  const ctrl = new AbortController();
  aiRunning.set(id, ctrl);
  try {
    const note = await ai.ask({ provider, model, messages }, (text) => {
      if (!e.sender.isDestroyed()) e.sender.send('ai:text', { id, text });
    }, ctrl.signal);
    return { note };
  } catch (err) {
    if (ctrl.signal.aborted) return { note: 'Stopped.' };
    if (err instanceof TypeError && /fetch failed|terminated/.test(err.message)) throw new Error('Could not reach the AI provider. Check your internet connection.');
    throw err;
  } finally {
    aiRunning.delete(id);
  }
});

// ---------- App lifecycle ----------
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  translator.flush();
  if (xCache) { clearTimeout(xCacheTimer); writeJson(xCacheFile(), xCache); }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
