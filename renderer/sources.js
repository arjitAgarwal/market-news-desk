// Source catalogue
// ----------------------------------------------------------------------------
// Each source turns a channel / handle name into a column. To support a new
// platform, add one entry here - nothing else needs to change.
//   type:        'web' (shows the page) or 'rss' (native headline list)
//   field:       label + placeholder for the channel/handle box
//   build(h):    handle -> URL
//   match(url):  URL -> handle (lets users paste a full link), or null
//   optional:    handle may be left empty
// ----------------------------------------------------------------------------

const clean = (h) => String(h || '').trim().replace(/^@/, '').replace(/\/+$/, '');
const tryUrl = (u) => { try { return new URL(u); } catch { return null; } };
const firstPath = (u) => u.pathname.split('/').filter(Boolean)[0] || '';

window.SOURCES = [
  {
    // Merged, filtered headline feed (X API + Telegram + RSS). See parseNewsSources below.
    id: 'news', label: 'News feed (merged + filtered)', badge: '📰', color: '#ffd54f', type: 'news', news: true,
    field: { label: 'Sources (X handles, Telegram channels, feed links)', placeholder: '@FirstSquawk, @redboxindia, tg:marketnews, https://…/rss.xml' },
    build: () => '',
    title: () => 'News feed',
    match: () => null,
  },
  {
    id: 'x', label: 'X (Twitter)', badge: '𝕏', color: '#e7e9ea', type: 'web',
    field: { label: 'Handle', placeholder: 'redboxindia  or  @FirstSquawk' },
    build: (h) => `https://x.com/${clean(h)}`,
    title: (h) => `@${clean(h)}`,
    match: (u) => (/(^|\.)(x|twitter)\.com$/i.test(u.hostname) && firstPath(u) ? firstPath(u) : null),
  },
  {
    id: 'telegram', label: 'Telegram channel', badge: 'TG', color: '#29b6f6', type: 'web',
    field: { label: 'Public channel name', placeholder: 'e.g. stockmarketnews' },
    build: (h) => `https://t.me/s/${clean(h)}`,
    title: (h) => `TG · ${clean(h)}`,
    match: (u) => (/^(t\.me|telegram\.me)$/i.test(u.hostname)
      ? (u.pathname.split('/').filter(Boolean).find((p) => p !== 's') || null) : null),
  },
  {
    id: 'youtube', label: 'YouTube channel', badge: '▶', color: '#ff0000', type: 'web',
    field: { label: 'Channel handle', placeholder: 'e.g. CNBCAwaaz' },
    build: (h) => `https://www.youtube.com/@${clean(h)}/streams`,
    title: (h) => `YT · ${clean(h)}`,
    match: (u) => (/youtube\.com$/i.test(u.hostname) && firstPath(u).startsWith('@') ? firstPath(u).slice(1) : null),
  },
  {
    id: 'reddit', label: 'Reddit subreddit', badge: 'r/', color: '#ff5700', type: 'rss',
    field: { label: 'Subreddit', placeholder: 'e.g. IndianStreetBets' },
    build: (h) => `https://www.reddit.com/r/${clean(h).replace(/^r\//i, '')}/new/.rss`,
    title: (h) => `r/${clean(h).replace(/^r\//i, '')}`,
    match: (u) => { const m = /reddit\.com$/i.test(u.hostname) && u.pathname.match(/^\/r\/([^/]+)/i); return m ? m[1] : null; },
  },
  {
    id: 'bluesky', label: 'Bluesky', badge: '🦋', color: '#1185fe', type: 'rss',
    field: { label: 'Handle', placeholder: 'e.g. reuters.com' },
    build: (h) => `https://bsky.app/profile/${clean(h)}/rss`,
    title: (h) => `Bsky · ${clean(h)}`,
    match: (u) => { const m = /bsky\.app$/i.test(u.hostname) && u.pathname.match(/^\/profile\/([^/]+)/); return m ? m[1] : null; },
  },
  {
    id: 'threads', label: 'Threads', badge: '@', color: '#b0b0b0', type: 'web',
    field: { label: 'Handle', placeholder: 'e.g. cnbctv18' },
    build: (h) => `https://www.threads.net/@${clean(h)}`,
    title: (h) => `Threads · ${clean(h)}`,
    match: (u) => (/threads\.(net|com)$/i.test(u.hostname) && firstPath(u).startsWith('@') ? firstPath(u).slice(1) : null),
  },
  {
    id: 'mastodon', label: 'Mastodon', badge: 'M', color: '#6364ff', type: 'rss',
    field: { label: 'Account (user@server)', placeholder: 'e.g. reuters@mastodon.social' },
    build: (h) => { const [user, server] = clean(h).split('@'); return `https://${server || 'mastodon.social'}/@${user}.rss`; },
    title: (h) => `@${clean(h)}`,
    match: () => null,
  },
  {
    id: 'tradingview', label: 'TradingView news', badge: 'TV', color: '#2962ff', type: 'web', optional: true,
    field: { label: 'Symbol (empty = News Flow)', placeholder: 'e.g. NSE:RELIANCE  or leave empty' },
    build: (h) => {
      const s = clean(h).toUpperCase().replace(':', '-');
      return s ? `https://www.tradingview.com/symbols/${s}/news/` : 'https://www.tradingview.com/news-flow/';
    },
    title: (h) => (clean(h) ? `TV · ${clean(h).toUpperCase()}` : 'TradingView News Flow'),
    match: (u) => {
      if (!/tradingview\.com$/i.test(u.hostname)) return null;
      const m = u.pathname.match(/^\/symbols\/([^/]+)/i);
      return m ? m[1].replace('-', ':') : '';
    },
  },
  {
    id: 'googlenews', label: 'Google News search', badge: 'G', color: '#34a853', type: 'rss',
    field: { label: 'Search keywords', placeholder: 'e.g. RBI policy  or  Nifty' },
    build: (h) => `https://news.google.com/rss/search?q=${encodeURIComponent(String(h).trim())}&hl=en-IN&gl=IN&ceid=IN:en`,
    title: (h) => `News · ${String(h).trim()}`,
    match: (u) => (/news\.google\.com$/i.test(u.hostname) ? u.searchParams.get('q') : null),
  },
  {
    id: 'rss', label: 'RSS / Atom feed', badge: 'RSS', color: '#fb8c00', type: 'rss',
    field: { label: 'Feed URL', placeholder: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms' },
    build: (h) => String(h).trim(),
    title: (h) => { const u = tryUrl(String(h).trim()); return u ? u.hostname.replace(/^www\./, '') : 'Feed'; },
    match: (u) => (/(rss|atom|feed|\.xml)/i.test(u.pathname + u.search) ? u.toString() : null),
  },
  {
    id: 'website', label: 'Any website', badge: '🌐', color: '#26a69a', type: 'web',
    field: { label: 'Page URL', placeholder: 'https://economictimes.indiatimes.com/markets' },
    build: (h) => String(h).trim(),
    title: (h) => { const u = tryUrl(String(h).trim()); return u ? u.hostname.replace(/^www\./, '') : 'Website'; },
    match: (u) => u.toString(), // fallback: anything
  },
];

window.sourceById = (id) => window.SOURCES.find((s) => s.id === id) || window.SOURCES.find((s) => s.id === 'website');

// Paste any link -> { source, handle }
window.detectSource = (text) => {
  const u = tryUrl(String(text).trim());
  if (!u) return null;
  for (const s of window.SOURCES) {
    const h = s.match(u);
    if (h !== null && h !== undefined) return { source: s, handle: h };
  }
  return null;
};

// News feed source list -> [{ kind: 'x'|'telegram'|'rss', id, label }]
//   @handle or handle      -> X account (X API)
//   tg:channel, t.me/...   -> public Telegram channel
//   r/subreddit            -> Reddit feed
//   any other link         -> RSS / Atom feed (x.com and t.me links are recognised)
window.parseNewsSources = (text) => {
  const out = [];
  const seen = new Set();
  const add = (kind, id, label) => {
    const key = `${kind}:${kind === 'rss' ? id : id.toLowerCase()}`;
    if (!id || seen.has(key)) return;
    seen.add(key);
    out.push({ kind, id, label });
  };
  for (let tok of String(text || '').split(/[\s,;]+/).filter(Boolean)) {
    if (/^(t\.me|telegram\.me|x\.com|twitter\.com)\//i.test(tok)) tok = `https://${tok}`;
    const tg = tok.match(/^(tg|telegram):@?(\w+)$/i);
    if (tg) { add('telegram', tg[2], `TG · ${tg[2]}`); continue; }
    const r = tok.match(/^\/?r\/(\w+)$/i);
    if (r) { add('rss', window.sourceById('reddit').build(r[1]), `r/${r[1]}`); continue; }
    if (/^https?:\/\//i.test(tok)) {
      const d = window.detectSource(tok);
      if (d?.source.id === 'x') add('x', clean(d.handle), `@${clean(d.handle)}`);
      else if (d?.source.id === 'telegram') add('telegram', clean(d.handle), `TG · ${clean(d.handle)}`);
      else if (d && ['googlenews', 'rss'].includes(d.source.id)) add('rss', tok, d.source.title(d.handle)); // already a feed: keep as-is
      else if (d && d.source.type === 'rss') { const u = d.source.build(d.handle); add('rss', u, d.source.title(d.handle)); }
      else add('rss', tok, tryUrl(tok)?.hostname.replace(/^www\./, '') || tok);
      continue;
    }
    const h = clean(tok);
    if (/^\w{1,15}$/.test(h)) add('x', h, `@${h}`);
  }
  return out;
};

// For columns saved before sources existed: work out source + handle from the URL
window.inferSource = (col) => {
  if (col.source) return col;
  const d = window.detectSource(col.url);
  if (d) return { ...col, source: d.source.id, handle: d.handle };
  return { ...col, source: col.type === 'rss' ? 'rss' : 'website', handle: col.url };
};
