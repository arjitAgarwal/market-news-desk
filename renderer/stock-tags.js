// Stock tags: which NSE stocks a headline looks good (▲) or bad (▼) for, by fixed rules.
// Runs on this PC, costs nothing and needs no AI. When a headline is unclear it gives no tag:
// a missing tag is better than a wrong one.
//   1. find company names (companies.js + ALIASES)
//   2. in each part of the headline, find a good or bad word and the company it is about
//   3. market events (crude, rupee, repo rate...) tag the stocks in EVENTS as indirect
(function () {
  // ---------- 1. company names ----------
  const ALIASES = {
    SBIN: ['SBI', 'State Bank of India'], RELIANCE: ['Reliance', 'RIL', 'Reliance Jio'], LT: ['L&T'], 'M&M': ['M&M', 'Mahindra & Mahindra'],
    BHARTIARTL: ['Airtel', 'Bharti Airtel'], HINDUNILVR: ['HUL'], INDIGO: ['IndiGo'], PAYTM: ['Paytm'], NYKAA: ['Nykaa'], ETERNAL: ['Zomato', 'Blinkit'],
    POLICYBZR: ['Policybazaar', 'PB Fintech'], MARUTI: ['Maruti', 'Maruti Suzuki'], DRREDDY: ["Dr Reddy's", "Dr Reddy's Labs", "Dr. Reddy's"], SUNPHARMA: ['Sun Pharma'],
    KOTAKBANK: ['Kotak Bank'], IDEA: ['Vi', 'Vodafone Idea'], LICI: ['LIC'], DMART: ['DMart'], TCS: ['TCS'], HAL: ['HAL'], BEL: ['BEL'], PNB: ['PNB'],
    BANKBARODA: ['BoB'], HCC: ['HCC'], MOBIKWIK: ['MobiKwik'], ULTRACEMCO: ['UltraTech'], INDUSINDBK: ['IndusInd'], BAJAJFINSV: ['Bajaj Finserv'], COALINDIA: ['Coal India'], IOC: ['Indian Oil', 'IOC'],
    TMPV: ['Tata Motors PV'], ITC: ['ITC'], BPCL: ['BPCL'], HINDPETRO: ['HPCL'], POWERGRID: ['Power Grid'], ASHOKLEY: ['Ashok Leyland'], APOLLOHOSP: ['Apollo Hospitals'],
  };
  // Names that contain a listed company's name but are something else
  const NOT_COMPANIES = ['Reserve Bank of India', 'Air India', 'Exchange Board of India', 'Adani Group', 'Tata Group', 'Tata Sons', 'Vedanta Resources', 'SBI MF', 'SBI Mutual Fund',
    'SBI Funds', 'SBI Research', 'SBI Securities', 'SBI Capital', 'SBI Caps', 'LIC MF', 'Reliance Securities', 'Reliance Capital', 'Reliance Group', 'Reliance Retail', 'Kotak Securities',
    'Vi Movies', 'HDFC Securities', 'Axis Securities', 'ICICI Securities', 'PNB MetLife', 'Canara HSBC', 'Coal India Employees'];
  // Symbols and first words that are also ordinary words or something else in the news
  const NOT_ALONE = new Set(('bse nse mcx care crisil icra idea life page force star best blue time cloud next just info oil gas gold power energy india indian bharat hindustan national '
    + 'international global united general great central state east west north south first new one max delta apollo orient royal supreme premier prime grand ideal smart sun '
    + 'balance trident titan crown king jubilee liberty shree sri dollar honest action alliance aditya bank city data digital home image inventure jet kirti lotus magnum mangal max '
    + 'modern motor neo ola onward pearl phoenix pioneer raw real rain sage sail shakti signature sky spice standard sterling step success summit total trade trans trust universal '
    + 'urban usha victory vision vista welcome western world zee zen reliance tata adani birla godrej bajaj mahindra jindal kirloskar torrent jsw hdfc icici axis kotak sundaram '
    + 'piramal essar emami poly computer container credit cochin mumbai kerala gujarat karnataka chennai madras tamil bombay delhi central housing fortis can fin jio jk jm il et '
    + 'acme amber angel anthem brigade capri choice clean coal craftsman endurance engineers fractal gland granules graphite indus insecticides intellect lemon persistent pine '
    + 'prestige rail rainbow sangam solar sona avenue schneider escorts '
    + 'arvind ashok anant atul anupam vijaya varun suraj navin azad narayana kalyan minda rane khaitan lodha godfrey raymond ajanta aster '
    + 'tech oracle digital capital finance infra motors foods steel cement power media black affle honeywell gillette siemens hitachi bosch abb 3m whirlpool castrol colgate nestle procter pfizer sanofi abbott').split(' ')
    .filter((w) => !['titan', 'trident', 'siemens', 'bosch', 'abb', 'nestle', 'castrol', 'pfizer', 'sail'].includes(w)));
  const BROKERS = /^(MOTILALOFS|ANGELONE|IIFL|IIFLCAPS|NUVAMA|JMFINANCIL|EMKAY|GEOJITFSL|ANANDRATHI|CHOICEIN|PRUDENT|5PAISA|360ONE|GROWW)$/;

  const words = (s) => s.toLowerCase().replace(/[’`]/g, "'").split(/\s+/).map((w) => w.replace(/^[^\w&]+|[^\w&]+$/g, '').replace(/'s$/, '')).filter(Boolean);
  let index = null; // first word -> [{ words, symbol, name }], longest first; symbol null = not a company
  function build() {
    index = new Map();
    const taken = new Map();
    const add = (text, symbol, name, code) => {
      const w = words(text);
      const key = w.join(' ');
      if (!w.length || taken.has(key)) return;
      taken.set(key, symbol);
      if (!index.has(w[0])) index.set(w[0], []);
      index.get(w[0]).push({ words: w, symbol, name, code });
    };
    const list = window.COMPANIES.map(([symbol, name, large]) => ({ symbol, name, large, w: words(name.replace(/\(.*?\)/g, ' ').replace(/^The /, '')) }));
    // How many companies start with these words: a short form must point to one company only
    const starts = new Map();
    for (const c of list) for (let n = 1; n <= c.w.length; n++) { const k = c.w.slice(0, n).join(' '); starts.set(k, (starts.get(k) || 0) + 1); }
    const label = new Map(list.map((c) => [c.symbol, c.name]));
    for (const n of NOT_COMPANIES) add(n, null, '');
    for (const [symbol, names] of Object.entries(ALIASES)) if (label.has(symbol)) for (const n of names) add(n, symbol, label.get(symbol));
    for (const c of list) if (c.w.length > 1 || (c.w[0]?.length > 3 && !NOT_ALONE.has(c.w[0]))) add(c.w.join(' '), c.symbol, c.name);
    for (const c of list) {
      const least = c.large ? 1 : 2;
      for (let n = c.w.length - 1; n >= least; n--) {
        const k = c.w.slice(0, n).join(' ');
        if (starts.get(k) > 1) break;
        if (/( and| &| of| the)$/.test(k)) continue;
        if (n === 1 && (k.length < 4 || NOT_ALONE.has(k))) break;
        add(k, c.symbol, c.name);
      }
      if (c.large && c.symbol.length > 2 && !NOT_ALONE.has(c.symbol.toLowerCase())) add(c.symbol, c.symbol, c.name, true);
    }
    for (const l of index.values()) l.sort((a, b) => b.words.length - a.words.length);
  }

  // -> [{ symbol, name, start, end }] in the order they appear
  function findCompanies(text) {
    if (!index) build();
    const toks = [...text.matchAll(/[^\s]+/g)].map((m) => ({ raw: m[0], start: m.index, end: m.index + m[0].length, w: words(m[0])[0] || '' }));
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      if (!/^["'‘“(\[]*[A-Z0-9]/.test(toks[i].raw)) continue; // names start with a capital
      const hit = (index.get(toks[i].w) || []).find((c) => c.words.every((w, j) => toks[i + j]?.w === w &&
        (j === c.words.length - 1 || !/[,;:!?]$/.test(toks[i + j].raw))));
      if (!hit) continue;
      // Short capital codes (ITC, SAIL) must be written in capitals
      if ((hit.code || /^(vi|hal|bel|lic|sbi|ril|itc|hcc|ioc)$/.test(hit.words[0])) && hit.words.length === 1 && hit.words[0] !== 'vi' && !toks[i].raw.includes(hit.words[0].toUpperCase())) continue;
      const last = toks[i + hit.words.length - 1];
      if (hit.symbol) out.push({ symbol: hit.symbol, name: hit.name, start: toks[i].start, end: last.end });
      i += hit.words.length - 1;
    }
    return out;
  }

  // ---------- 2. good and bad words ----------
  const { GAIN, LOSS } = window.MomentumView.words;
  const RULES = [ // tried in this order; the first match in a part of the headline decides
    ['up', /\b(snap|break|end|halt)\w* .{0,30}\b(losing|loss|losses|decline|fall)\b.{0,12}\b(streak|run|spell)\b/i, null, true],
    ['down', /\b(snap|break|end|halt)\w* .{0,30}\b((winning|gaining|gains?|rally).{0,12}(streak|run|spell)|(streak|run|spell) of .{0,12}gains)\b/i, null, true],
    ['', /\b(gainers?\W+(and |& )?losers?|losers?\W+(and |& )?gainers?)\b/i], // does not say which is which
    ['', /\b(denie[sd]|refutes?|rejects?|clarif(y|ies|ied)|quash(es|ed)?|stay(s|ed) |set aside|dismiss(es|ed)?|no (impact|material)|not )\b/i],
    ['up', /\b(net )?(loss(es)?|debt|NPAs?|bad loans|slippages|provisions)\b.{0,25}\b(narrow|shrink|reduc|fall|fell|drop|declin|eas|cut|lower|halv)\w*/i],
    ['down', /\b(net )?(loss(es)?|debt|NPAs?|bad loans|slippages|provisions|costs?|expenses)\b.{0,25}\b(widen|ris|rose|jump|surg|increas|doubl|mount|swell|grow)\w*/i],
    ['down', /\b(ends?|closes?|opens?|trad(es?|ing)|settles?|lists?)\b.{0,20}\d%? (lower|below)\b|\b(52|fifty.two).week lows\b/i, null, true],
    ['up', /\b(ends?|closes?|opens?|trad(es?|ing)|settles?|lists?)\b.{0,20}\d%? (higher|above)\b|\b(52|fifty.two).week highs\b/i, null, true],
    ['up', /\b(narrows?|cuts?|reduces?|trims?|pares?|repays?) (its |net |the )*(loss(es)?|debt)\b/i],
    ['down', /\b(cuts?|lowers?|slash(es|ed)?|trims?) .{0,25}\b(guidance|outlook|forecast|target price|price target|rating|estimates)\b|\bmiss(es|ed)? .{0,20}(estimates?|expectations|street|forecast)|\bdowngrad(e[sd]?|ing)\b/i],
    ['up', /\b(rais(es|ed)|hikes?|lifts?|increases?) .{0,25}\b(guidance|outlook|forecast|target price|price target|dividend|estimates)\b|\b(beats?|tops?|exceeds?) .{0,20}(estimates?|expectations|street|forecast)|\bupgrad(e[sd]|ing)\b/i],
    ['up', /\b(bag(s|ged)?|wins?|won|secur(es|ed)|receiv(es|ed)|gets?|got|lands?|landed|clinch(es|ed)?|signs?|signed)\b.{0,60}\b(orders?|contracts?|LoA|letters? of (award|acceptance|intent)|projects?|mandate)\b(?!.{0,15}\b(penalt|demand|tax|GST))/i, /\b(penalt\w*|GST|tax|demand|stop|court|show.?cause|adverse)\b/i],
    ['up', /\b(emerges?|emerged|declared|named) .{0,20}\b(preferred|lowest|successful|L1|highest) bidder\b/i],
    ['up', /\b(gets?|receiv(es|ed)|secur(es|ed)|wins?|won|obtains?|bags?|gains?)\b.{0,50}\b(approval|nod|clearance|go.ahead|licen[cs]e|patent)\b/i, /share.?holders?/i],
    ['up', /\b(announces?|approves?|declares?|board (okays|clears)) .{0,30}\b(buy.?back|bonus (issue|shares?)|(special|interim|final) dividend)\b|\bturns? (profitable|around)\b|\bswings? to .{0,15}profit\b/i],
    ['down', /\b(penalt(y|ies)|fined|tax demand|GST (demand|notice|order)|show.?cause|probe[sd]?|raid(s|ed)?|searches at|fraud|scam|default(s|ed)?|insolvency|bankruptcy|lawsuit|sued|import alert|warning letter|data breach|recalls?|recalled|blast|explosion|fire (at|in)|swings? to .{0,15}loss)\b|\bcyber.?(attack|security (incident|breach))/i],
    ['down', /\b(CEO|CFO|MD|CMD|chairman|chief executive|managing director|chief financial officer)\b.{0,40}\b(resigns?|resigned|quits?|steps? down|passes away|sacked|removed)\b|\b(resigns?|quits?|steps? down) as .{0,15}(CEO|CFO|MD|CMD|chairman|chief|managing)/i],
  ];
  // Guesses, advice and look-backs say nothing about what the news means now
  const VAGUE = /\b(may|might|could|would|should|will|likely|expects?|expected|forecasts?|predict\w*|prediction|targets? of|potential|if|to buy|buy or sell|stocks? to|top picks?|picks|how to|what|which|who|vs\.?|versus|open interest|options?|trade setup|outlook|bullish|bearish|breakout|support|resistance|technicals?)\b/i;
  // Things other than shares that rise and fall; between the company and the word they take the word
  const OTHER = /\b(sensex|nifty|dow|nasdaq|index|indices|gold|silver|crude|brent|oil prices?|rupee|dollar|bitcoin|yields?|inflation|gdp|temperatures?|prices of|promoter|stake|holding|headcount|attrition|volumes? traded|trading volume)\b/i;
  // Performance over a long past period is not news
  const PAST = /\b(YTD|year.to.date|this year|so far|since listing|in (20\d\d|a year|(\w+ )?(months|years))|in \d+ (months|years))\b/i;
  const SPLIT = /[;|?!–—]|:\s|,\s|\.\s|\s-\s|\s(?:but|while|whereas|even as|as|and its|though|although)\s/i;
  const CAUSE = /\s(?:after|following|despite|amid|on|due to|from|post|since|because of|against)\s/i;

  function verdict(part) {
    for (const [side, re, unless, move] of RULES) {
      const m = part.match(re);
      if (m && !(unless && unless.test(m[0]))) return { side, at: m.index, word: m[0], move };
    }
    const g = part.match(GAIN);
    const l = part.match(LOSS);
    if (!g && !l) return null;
    const first = !l || (g && g.index < l.index) ? ['up', g] : ['down', l];
    return { side: first[0], at: first[1].index, word: first[1][0], move: true };
  }

  function fromWords(text) {
    const found = findCompanies(text);
    const all = new Map(found.map((c) => [c.symbol, c]));
    const votes = new Map(); // symbol -> { up, down, name, word }
    const vote = (c, side, word, move) => {
      const v = votes.get(c.symbol) || { name: c.name, word, move };
      v[side] = true;
      votes.set(c.symbol, v);
    };
    // "A, B and C shares fall" is one list: do not split it at the commas
    let line = text;
    for (let i = 1; i < found.length; i++) {
      const gap = text.slice(found[i - 1].end - 1, found[i].start);
      if (/^.?,? *(and |& )?$/i.test(gap)) line = line.slice(0, found[i - 1].end - 1) + gap.replace(/,/g, ' ') + line.slice(found[i].start);
    }
    let from = 0;
    for (const raw of line.split(new RegExp(SPLIT.source, 'gi'))) {
      if (raw === undefined) continue;
      const start = line.indexOf(raw, from);
      from = start + raw.length;
      const question = text[from] === '?';
      const cut = raw.search(CAUSE);
      const main = cut > 0 ? raw.slice(0, cut) : raw;
      let v = verdict(main);
      let part = main;
      // "Shares in focus after GST penalty": the news is in the second half
      if (!v && cut > 0) { v = verdict(raw); part = raw; if (v?.move) v = null; }
      if (!v || !v.side || question || VAGUE.test(part) || (v.move && PAST.test(raw))) continue;
      const here = found.filter((c) => c.start >= start && c.end <= start + raw.length).map((c) => ({ ...c, start: c.start - start, end: c.end - start }));
      const before = here.filter((c) => c.end <= v.at + 1);
      let who = before.length ? before : here.filter((c) => c.start >= v.at && c.start < part.length && !/\b(from|by|with)\s*$/i.test(raw.slice(0, c.start)));
      if (v.move && who.length && before.length) {
        const between = part.slice(before[before.length - 1].end, v.at);
        if (OTHER.test(between) && !/\b(shares?|stocks?)\b/i.test(between)) continue;
      }
      if (v.move && !before.length && !/\b(shares?|stocks?|scrips?)\b/i.test(part)) who = [];
      if (!who.length && !here.length && all.size === 1 && found[0].start < start && // named earlier; "...: SBI" at the end is the speaker
         (!v.move || /\b(shares?|stock|scrip)\b/i.test(part))) {
        const [only] = all.values();
        if (!(v.move && votes.get(only.symbol)?.move)) who = [only]; // a second price move adds nothing
      }
      if (/\b(upgrade|downgrade|target|rating|buy|sell|initiat|sees|recommend)/i.test(raw)) who = who.filter((c) => !BROKERS.test(c.symbol));
      if (who.length > 4) continue; // a round-up, not one story
      for (const c of who) vote(c, v.side, v.word, v.move);
    }
    const out = { up: [], down: [] };
    for (const [symbol, v] of votes) {
      if (v.up && v.down) continue; // mixed news
      out[v.up ? 'up' : 'down'].push({ symbol, name: v.name, why: v.word, direct: true });
    }
    return out;
  }

  // Exchange filings start with the company and name the kind of filing
  const FILING = [
    ['down', /fraud|default|insolvency|resolution process|penalt|resignation of (?=.*(chief (executive|financial)|managing director|CEO|CFO))|downgrad/i],
    ['up', /bagging|receipt of order|award of order|receiving of orders|buy ?back|bonus|upgrad|capacity addition|commencement of commercial/i],
  ];
  function fromFiling(it) {
    const out = { up: [], down: [] };
    const [name, ...rest] = it.text.split(': ');
    const body = rest.join(': ');
    if (/clarification|rumour|cancel|withdraw|no default|subsequent intimation/i.test(body)) return out;
    const hit = FILING.map(([side, re]) => [side, body.match(re)]).find(([, m]) => m);
    if (hit) out[hit[0]].push({ symbol: findCompanies(name)[0]?.symbol || '', name, why: hit[1][0], direct: true });
    return out;
  }

  // ---------- 3. market events ----------
  const UP = '(?:surg|jump|soar|rall|spik|climb|gain|ris|rose|rebound|shoot|hits? .{0,12}high|firm|harden|top)\\w*';
  const DOWN = '(?:fall|fell|drop|slump|plung|tumbl|crash|sink|sank|slid|slip|declin|eas|cool|soften|weaken|depreciat|hits? .{0,12}low)\\w*';
  const EVENTS = [
    { re: `\\b(crude|brent|oil prices?)\\b.{0,18}\\b${UP}`, why: 'Crude oil up', up: ['ONGC', 'OIL'], down: ['BPCL', 'HINDPETRO', 'IOC', 'INDIGO', 'ASIANPAINT', 'MRF'] },
    { re: `\\b(crude|brent|oil prices?)\\b.{0,18}\\b${DOWN}`, why: 'Crude oil down', up: ['BPCL', 'HINDPETRO', 'IOC', 'INDIGO', 'ASIANPAINT', 'MRF'], down: ['ONGC', 'OIL'] },
    { re: `\\brupee\\b.{0,18}\\b${DOWN}|\\brupee\\b.{0,18}\\b(record|all.time) low`, why: 'Rupee weaker', up: ['TCS', 'INFY', 'HCLTECH', 'SUNPHARMA'], down: ['BPCL', 'INDIGO'] },
    { re: `\\brupee\\b.{0,18}\\b(${UP}|strengthen\\w*|appreciat\\w*|recover\\w*)`, why: 'Rupee stronger', up: ['BPCL', 'INDIGO'], down: ['TCS', 'INFY', 'HCLTECH', 'SUNPHARMA'] },
    { re: '\\b(RBI|MPC)\\b.{0,30}\\b(cuts?|lowers?|reduces?|slash\\w*)\\b.{0,20}\\b(repo|rates?)\\b', why: 'Interest rate cut', up: ['BAJFINANCE', 'LICHSGFIN', 'DLF', 'MARUTI'], down: [] },
    { re: '\\b(RBI|MPC)\\b.{0,30}\\b(hikes?|raises?|increases?)\\b.{0,20}\\b(repo|rates?)\\b', why: 'Interest rate rise', up: [], down: ['BAJFINANCE', 'LICHSGFIN', 'DLF', 'MARUTI'] },
    { re: `\\bgold( prices?| rates?)?\\b.{0,18}\\b${UP}`, why: 'Gold up', up: ['MUTHOOTFIN', 'MANAPPURAM'], down: [] },
    { re: `\\bgold( prices?| rates?)?\\b.{0,18}\\b${DOWN}`, why: 'Gold down', up: [], down: ['MUTHOOTFIN', 'MANAPPURAM'] },
    { re: `\\bsteel prices?\\b.{0,18}\\b${UP}|\\bsafeguard duty\\b.{0,25}\\bsteel|\\bsteel\\b.{0,25}\\bsafeguard duty`, why: 'Steel prices supported', up: ['TATASTEEL', 'JSWSTEEL', 'SAIL'], down: [] },
    { re: `\\bsteel prices?\\b.{0,18}\\b${DOWN}`, why: 'Steel prices down', up: [], down: ['TATASTEEL', 'JSWSTEEL', 'SAIL'] },
    { re: '\\bH-?1B\\b.{0,40}\\b(curb|restrict|ban|hike|fee|tighten|cap)\\w*', why: 'H-1B visa curbs', up: [], down: ['TCS', 'INFY', 'WIPRO', 'HCLTECH'] },
    { re: '\\b(below.normal|deficient|weak|poor) (monsoon|rain\\w*)|\\bmonsoon deficit\\b', why: 'Weak monsoon', up: [], down: ['HINDUNILVR', 'DABUR', 'M&M', 'HEROMOTOCO'] },
    { re: '\\b(above.normal|good|normal|strong) monsoon\\b', why: 'Good monsoon', up: ['HINDUNILVR', 'DABUR', 'M&M', 'HEROMOTOCO'], down: [] },
  ].map((e) => ({ ...e, re: new RegExp(e.re, 'i') }));
  function fromEvents(text) {
    const out = { up: [], down: [] };
    for (const part of text.split(new RegExp(SPLIT.source, 'gi'))) {
      const m = part && EVENTS.map((e) => [e, part.match(e.re)]).find(([, x]) => x);
      if (!m || VAGUE.test(part) || /\b(demand|imports?|loans?|ETFs?|futures|reserves|bonds?|consumption)\b/i.test(m[1][0])) continue;
      for (const side of ['up', 'down']) for (const s of m[0][side]) if (!out[side].some((x) => x.symbol === s)) out[side].push({ symbol: s, name: s, why: m[0].why, direct: false });
    }
    return out;
  }

  const memo = new Map();
  // item -> { up: [{ symbol, name, why, direct }], down: [...] }
  function tags(it) {
    if (memo.has(it.id)) return memo.get(it.id);
    let out;
    if (it.kind === 'exchange') out = fromFiling(it);
    else {
      // Longer posts: the first line carries the news
      const text = String(it.text || '').split('\n')[0].replace(/https?:\/\/\S+/g, ' ').slice(0, 300);
      out = fromWords(text);
      const own = new Set([...out.up, ...out.down].map((s) => s.symbol));
      const ev = own.size ? { up: [], down: [] } : fromEvents(text);
      for (const side of ['up', 'down']) out[side].push(...ev[side].filter((s) => !own.has(s.symbol)));
      const both = new Set(out.up.map((s) => s.symbol).filter((s) => out.down.some((d) => d.symbol === s)));
      for (const side of ['up', 'down']) out[side] = out[side].filter((s) => !both.has(s.symbol));
    }
    if (memo.size > 5000) memo.clear();
    memo.set(it.id, out);
    return out;
  }

  const MAX_SHOWN = 4; // per side
  function html(it) {
    const t = tags(it);
    const chips = (list, cls, arrow) => list.slice(0, MAX_SHOWN).map((s) =>
      `<span class="stock-tag ${cls}${s.direct ? '' : ' indirect'}" title="${esc(`${s.name}: ${s.why}${s.direct ? '' : ' (indirect)'}. Automatic, from the words of the headline.`)}">${arrow} ${esc(s.symbol || s.name)}</span>`).join('');
    const all = chips(t.up, 'up', '▲') + chips(t.down, 'down', '▼');
    return all ? `<div class="stock-tags">${all}</div>` : '';
  }

  window.StockTags = { tags, html, findCompanies };
})();
