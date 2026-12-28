// Source catalogue
// ----------------------------------------------------------------------------
// Each source turns a channel / handle name into an entry of the News feed's
// source list (read by parseNewsSources below). To support a new platform that
// has an RSS feed, add one entry here.
//   type:        how it is read: 'x', 'telegram', 'exchange' or 'rss'
//   field:       label + placeholder for the channel/handle box
//   build(h):    handle -> URL
//   entry(h):    handle -> text stored in the source list (default: build(h))
//   match(url):  URL -> handle (lets users paste a full link), or null
//   preset:      text put in the box when the source is chosen
//   single:      the whole input is one entry (not comma separated)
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
    id: 'x', label: 'X (Twitter)', badge: '𝕏', color: '#e7e9ea', type: 'x',
    entry: (h) => `@${clean(h)}`,
    field: { label: 'Handle', placeholder: 'redboxindia  or  @FirstSquawk' },
    build: (h) => `https://x.com/${clean(h)}`,
    title: (h) => `@${clean(h)}`,
    match: (u) => (/(^|\.)(x|twitter)\.com$/i.test(u.hostname) && firstPath(u) ? firstPath(u) : null),
  },
  {
    id: 'telegram', label: 'Telegram channel', badge: 'TG', color: '#29b6f6', type: 'telegram',
    entry: (h) => `tg:${clean(h).replace(/^tg:/i, '')}`,
    field: { label: 'Public channel name', placeholder: 'e.g. stockmarketnews' },
    build: (h) => `https://t.me/s/${clean(h)}`,
    title: (h) => `TG · ${clean(h)}`,
    match: (u) => (/^(t\.me|telegram\.me)$/i.test(u.hostname)
      ? (u.pathname.split('/').filter(Boolean).find((p) => p !== 's') || null) : null),
  },
  {
    // Company filings, read by exchanges.js in the main process
    id: 'exchange', label: 'NSE / BSE announcements', badge: '🏛', color: '#ba68c8', type: 'exchange', preset: 'NSE, BSE',
    entry: (h) => (/^(nse|bse)$/i.test(clean(h)) ? `${clean(h).toLowerCase()}:announcements` : ''),
    field: { label: 'Exchange (NSE, BSE or both)', placeholder: 'NSE, BSE' },
    build: () => '',
    title: (h) => `${clean(h).toUpperCase()} announcements`,
    match: () => null,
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
    id: 'mastodon', label: 'Mastodon', badge: 'M', color: '#6364ff', type: 'rss',
    field: { label: 'Account (user@server)', placeholder: 'e.g. reuters@mastodon.social' },
    build: (h) => { const [user, server] = clean(h).split('@'); return `https://${server || 'mastodon.social'}/@${user}.rss`; },
    title: (h) => `@${clean(h)}`,
    match: () => null,
  },
  {
    id: 'googlenews', label: 'Google News search', badge: 'G', color: '#34a853', type: 'rss', single: true,
    field: { label: 'Search keywords', placeholder: 'e.g. RBI policy  or  Nifty' },
    build: (h) => `https://news.google.com/rss/search?q=${encodeURIComponent(String(h).trim())}&hl=en-IN&gl=IN&ceid=IN:en`,
    title: (h) => `News · ${String(h).trim()}`,
    match: (u) => (/news\.google\.com$/i.test(u.hostname) ? u.searchParams.get('q') : null),
  },
  {
    id: 'rss', label: 'RSS / Atom feed', badge: 'RSS', color: '#fb8c00', type: 'rss', single: true,
    field: { label: 'Feed URL', placeholder: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms' },
    build: (h) => String(h).trim(),
    title: (h) => { const u = tryUrl(String(h).trim()); return u ? u.hostname.replace(/^www\./, '') : 'Feed'; },
    match: (u) => (/(rss|atom|feed|\.xml)/i.test(u.pathname + u.search) ? u.toString() : null),
  },
];

window.sourceById = (id) => window.SOURCES.find((s) => s.id === id) || window.SOURCES.find((s) => s.id === 'rss');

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

// News feed source list -> [{ kind: 'x'|'telegram'|'exchange'|'rss', id, label }]
//   @handle or handle      -> X account (X API)
//   tg:channel, t.me/...   -> public Telegram channel
//   nse:announcements, bse:announcements -> company filings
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
    const ex = tok.match(/^(nse|bse):announcements$/i);
    if (ex) { add('exchange', ex[1].toLowerCase(), `${ex[1].toUpperCase()} announcements`); continue; }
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
