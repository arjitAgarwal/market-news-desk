// Company announcements filed with NSE and BSE (free, no key).
//   NSE: the exchange's official RSS feed.
//   BSE: the data service behind bseindia.com's announcements page. It is not a documented
//        API, so it may change.
// Most filings are routine paperwork (trading window closures, fund NAVs, shareholding forms),
// so only the kinds in KEEP that are not in DROP are returned.
const NSE_FEED = 'https://nsearchives.nseindia.com/content/RSS/Online_announcements.xml';
const NSE_PAGE = 'https://www.nseindia.com/companies-listing/corporate-filings-announcements';
const BSE_API = 'https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w';
const BSE_CATEGORIES = ['Company Update', 'Result', 'Board Meeting', 'Corp. Action', 'New Listing'];
const MAX_ITEMS = 75; // per exchange, so filings cannot crowd out the news
const TIMEOUT = 20000;

// Matched against the kind of filing (NSE "subject", BSE category / subcategory)
const KEEP = /outcome of board|board meeting|press release|bagging|(award|receipt) of order|acquisition|amalgamation|merger|scheme of arrangement|joint venture|agreements|memorandum of understanding|credit rating|dividend|bonus|stock split|sub-?division|buy ?back|financial results?|fund rais|qualified institutional|preferential|issue of securities|capacity addition|commercial production|commencement|new line|change in management|directors\/kmp|resignation|fraud|default|insolvency|resolution plan|orders passed|litigation|(rumour|news) verification|price movement|spurt in volume|clarification|strike|new listing/i;
const DROP = /xbrl|trading window|daily buy ?back|reply to clarification|sast|company secretary|newspaper/i;
const matters = (kind) => KEEP.test(kind) && !DROP.test(kind);

const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec';
// "28-Dec-2026 18:48:03" (Indian time) -> ISO text
function nseDate(s) {
  const m = String(s).match(/(\d{1,2})-(\w{3})-(\d{4}) (\d{2}:\d{2}:\d{2})/);
  if (!m) return '';
  const month = MONTHS.indexOf(m[2]) / 3 + 1;
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}T${m[4]}+05:30`;
}
const company = (s) => s.replace(/-\$$/, '').replace(/\bLimited\b/i, 'Ltd').trim();
const shorten = (s) => (s.length > 400 ? `${s.slice(0, 400).replace(/\s+\S*$/, '')}…` : s);
// Filings that only say "please find attached" add nothing to the kind of filing
const EMPTY = /^(please (find|refer)|kindly find|as attached|as per (the )?attach|enclosed|attached)/i;

// "Name Ltd has informed the Exchange regarding X" -> "X"
const withoutIntro = (s) => s.replace(/^.{0,120}?has\s+informed\s+(the\s+Exchange|BSE)\s*(regarding|about|that|of)?\s*(a\s+press\s+release\s+dated.{0,30}?titled\s*)?/i, '')
  .replace(/^['"“\s]+|['"”\s]+$/g, '');

const withoutPara = (s) => s.replace(/[\s-]*\(sub-?para[^)]*\)/i, '').trim();
function headline(name, kind, body) {
  const detail = withoutPara(withoutIntro(body));
  const k = withoutPara(kind);
  if (detail.toLowerCase().startsWith(k.toLowerCase())) return shorten(`${name}: ${detail}`);
  if (!detail || EMPTY.test(detail)) return `${name}: ${k}`;
  return shorten(`${name}: ${k}: ${detail}`);
}
const byDate = (a, b) => Date.parse(b.date) - Date.parse(a.date);

module.exports = function createExchanges({ parseXml, stripHtml, userAgent }) {
  const get = async (url, headers) => {
    const res = await fetch(url, { headers: { 'User-Agent': userAgent, ...headers }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  };

  async function nse() {
    const doc = parseXml(await (await get(NSE_FEED)).text());
    if (!doc?.rss?.channel) throw new Error('unexpected reply from NSE');
    const out = [];
    for (const it of [].concat(doc.rss.channel.item || [])) {
      const [body, kind = ''] = stripHtml(it.description).split(/\s*\|\s*SUBJECT:\s*/);
      const date = nseDate(it.pubDate);
      if (!date || !matters(kind)) continue;
      const file = String(it.link || '');
      const link = /\.xml$/i.test(file) ? NSE_PAGE : file; // raw data files are unreadable in a browser
      const name = company(stripHtml(it.title));
      out.push({ id: `nse:${file}|${date}|${name}`, kind: 'exchange', source: 'NSE filing', company: name.toLowerCase(), text: headline(name, kind, body), link, date });
    }
    return out.sort(byDate).slice(0, MAX_ITEMS);
  }

  // Each request returns the newest 50 of a category; earlier ones are remembered while the app runs
  const bseSeen = new Map();
  async function bse() {
    const day = (ago) => new Date(Date.now() + 5.5 * 3600e3 - ago * 864e5).toISOString().slice(0, 10).replace(/-/g, ''); // Indian date
    const lists = await Promise.allSettled(BSE_CATEGORIES.map(async (cat) => {
      const q = new URLSearchParams({ pageno: 1, strCat: cat, strPrevDate: day(3), strScrip: '', strSearch: 'P', strToDate: day(0), strType: 'C', subcategory: -1 });
      const res = await get(`${BSE_API}?${q}`, { Referer: 'https://www.bseindia.com/' });
      const data = await res.json().catch(() => null);
      if (!Array.isArray(data?.Table)) throw new Error('unexpected reply from BSE');
      return data.Table;
    }));
    if (lists.every((l) => l.status === 'rejected')) throw lists[0].reason;
    for (const r of lists.flatMap((l) => l.value || [])) {
      const name = company(stripHtml(r.SLONGNAME));
      const kind = stripHtml(r.SUBCATNAME || r.CATEGORYNAME);
      if (!r.NEWSID || !r.NEWS_DT || !matters(`${r.CATEGORYNAME} / ${kind}`)) continue;
      bseSeen.set(r.NEWSID, {
        id: `bse:${r.NEWSID}`, kind: 'exchange', source: 'BSE filing', company: name.toLowerCase(),
        text: headline(name, kind, stripHtml(r.MORE || r.HEADLINE)),
        link: r.ATTACHMENTNAME ? `https://www.bseindia.com/xml-data/corpfiling/AttachLive/${encodeURIComponent(r.ATTACHMENTNAME)}` : String(r.NSURL || ''),
        date: `${r.NEWS_DT}+05:30`,
      });
    }
    const items = [...bseSeen.values()].sort(byDate).slice(0, MAX_ITEMS);
    bseSeen.clear();
    for (const it of items) bseSeen.set(it.id.slice(4), it);
    return items;
  }

  return { nse, bse };
};
