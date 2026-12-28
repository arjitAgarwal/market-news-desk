// News filter: decides which posts are market news, and merges duplicates.
// ----------------------------------------------------------------------------
// Runs locally and costs nothing. classify() returns { keep, reason }; to plug in
// a smarter (e.g. AI) classifier later, replace classify() and keep its shape.
// ----------------------------------------------------------------------------
(function () {
  // Promotional / channel-housekeeping posts
  // Whole words only, so news like "IPO fully subscribed" or "2% discount to issue price" is not caught.
  const PROMO = new RegExp('\\b(?:' + [
    'subscribe', 'join (us|our|now|the)', 'watch (live|now|here|full|the full)', 'live now', 'we are live', 'tune in',
    'click (here|the link|below)', 'tap (here|the link)', 'link in (bio|comments|description)',
    'download (the|our)? ?app', 'follow us', 'register (now|here|today)', 'webinar', 'masterclass',
    'giveaway', 'use code', 'promo code', 'sponsored', 'limited (time )?offer',
    'sign up', "don'?t miss", 'stay tuned', 'whatsapp (channel|group)', 'join (my|our) (telegram|channel|group)',
    'premium (members?|group|channel)', 'paid (group|channel|membership)', 'dm (me|us|for)', 'book (a|your) (call|seat|slot)',
    'free (course|trial|demo)', 'open (a |your )?demat', 'refer (and|&) earn',
  ].join('|') + ')\\b|(^|\\s)#ad\\b', 'i');
  const PROMO_HI = /(सब्सक्राइब|लाइव देखें|देखिए लाइव|जुड़ें|डाउनलोड करें|लिंक पर क्लिक)/;

  // Stock quote pages that turn up in news searches, e.g. "BEL Share Price"
  const QUOTE_PAGE = /^.{2,50}\b(share|stock) price( today| live)*\W*$|\bon NSE\/BSE$|\bmarket cap\W+(NSE|BSE):/i;

  // Greetings, polls, engagement bait
  const CHATTER = /^(gm|good (morning|night|evening)|happy |wishing |congrat|thank you|thanks)|\b(poll|quiz|guess the|comment below|retweet if|like if|what do you think|your views\??|agree\?)\b/i;
  const CHATTER_HI = /^(सुप्रभात|शुभ प्रभात|शुभकामनाएं)/;

  // Signals that a post carries market news
  const MARKERS = /^\s*(\*|🔴|🚨|⚡|📢|‼|breaking|just in|flash|alert|exclusive|update)|\b(BREAKING|JUST IN|FLASH)\b/i;
  const MARKET_TERMS = new RegExp('\\b(' + [
    'nifty', 'sensex', 'bank ?nifty', 'finnifty', 'midcap', 'smallcap', 'nse', 'bse', 'sebi', 'rbi', 'mpc', 'repo', 'crr', 'slr',
    'fed', 'fomc', 'ecb', 'boj', 'pboc', 'boe', 'imf', 'opec', 'treasury', 'yields?', 'bonds?', 'gilt', 'rupee', 'inr', 'dollar', 'usd', 'dxy',
    'forex', 'crude', 'brent', 'wti', 'oil', 'gold', 'silver', 'copper', 'gas', 'bitcoin', 'btc', 'crypto',
    'gdp', 'cpi', 'wpi', 'pmi', 'iip', 'inflation', 'deflation', 'payrolls?', 'nfp', 'jobless', 'unemployment', 'retail sales', 'trade deficit',
    'rates?', 'rate (cut|hike)', 'interest', 'policy', 'budget', 'fiscal', 'tax', 'gst', 'tariffs?', 'sanctions?', 'duty', 'subsid(y|ies)',
    'earnings', 'results?', 'q[1-4]', 'fy\\d{2,4}', 'profit', 'loss', 'revenue', 'ebitda', 'margin', 'guidance', 'outlook', 'eps',
    'dividend', 'buyback', 'bonus', 'split', 'rights issue', 'ipo', 'fpo', 'qip', 'ofs', 'listing', 'delisting', 'block deal', 'bulk deal',
    'stake', 'acqui(re|res|red|sition)', 'merger', 'takeover', 'deal', 'order', 'contract', 'approv(al|es|ed)', 'clears?', 'launch(es|ed)?', 'inducts?', 'induction', 'capex', 'expansion',
    'upgrade', 'downgrade', 'target', 'rating', 'outperform', 'underperform', 'overweight', 'underweight', 'brokerage',
    'fii', 'dii', 'fpi', 'inflows?', 'outflows?', 'shares?', 'stocks?', 'equit(y|ies)', 'futures', 'options', 'expiry', 'index',
    'rall(y|ies|ied)', 'surges?', 'jumps?', 'gains?', 'rises?', 'falls?', 'drops?', 'slumps?', 'plunges?', 'tumbles?', 'record high', 'record low',
    'ceo', 'cfo', 'chairman', 'resigns?', 'appoint(s|ed)?', 'board', 'promoter', 'pledge', 'default', 'bankruptcy', 'insolvency', 'nclt',
    'probe', 'raid', 'penalty', 'lawsuit', 'court', 'ban', 'government', 'minister', 'ministry', 'parliament', 'election',
  ].join('|') + ')\\b', 'i');
  const MARKET_TERMS_HI = /(निफ्टी|सेंसेक्स|बाजार|बाज़ार|शेयर|स्टॉक|आरबीआई|सेबी|रिजल्ट|नतीजे|मुनाफा|मुनाफ़ा|घाटा|आय|कंपनी|ब्याज|दरों?|महंगाई|रुपया|रुपये|डॉलर|कच्चा तेल|सोना|चांदी|तेजी|तेज़ी|गिरावट|उछाल|ऑर्डर|डील|सौदा|हिस्सेदारी|डिविडेंड|आईपीओ|ब्रेकिंग|बड़ी खबर|सरकार|बजट|टैक्स|जीएसटी|टैरिफ|फेड|कच्चे तेल)/;
  const NUMBERS = /(\d[\d,.]*\s?(%|percent|bps|basis points|crore|cr\b|lakh|lk\b|bn\b|billion|mn\b|million|trillion|tn\b|pts|points)|[₹$€£¥]\s?\d|\d\s?(करोड़|लाख|फीसदी|प्रतिशत))/i;
  const TICKERS = /(\$[A-Z]{1,6}\b|\b(NSE|BSE|NYSE|NASDAQ):\s?[A-Z]{1,12}\b)/;

  const stripUrls = (s) => s.replace(/https?:\/\/\S+|\b[\w-]+\.(com|in|net|org|ly|co|me|io)\/\S*/gi, ' ').replace(/\s+/g, ' ').trim();

  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function wordsRegex(words) {
    const w = (words || []).map((k) => String(k).trim()).filter(Boolean);
    return w.length ? new RegExp(w.map(escRe).join('|'), 'i') : null;
  }

  // mode: 'news' (default) | 'keywords' | 'all'
  function classify(item, { mode = 'news', keywords = [], muteWords = [] } = {}) {
    const full = `${item.text || ''} ${item.summary || ''}`;
    const body = stripUrls(item.text || '');
    const mute = wordsRegex(muteWords);
    if (mute && mute.test(full)) return { keep: false, reason: 'muted word' };
    if (mode === 'all') return { keep: true };
    if (item.kind === 'exchange' && mode === 'news') return { keep: true }; // routine filings are already left out

    const kw = wordsRegex(keywords);
    if (mode === 'keywords') return kw && kw.test(full) ? { keep: true } : { keep: false, reason: 'no keyword' };

    if (PROMO.test(full) || PROMO_HI.test(full)) return { keep: false, reason: 'promo' };
    if (QUOTE_PAGE.test(body)) return { keep: false, reason: 'price page' };
    if (CHATTER.test(body) || CHATTER_HI.test(body)) return { keep: false, reason: 'chit-chat' };
    if (body.replace(/[#@]\w+/g, '').trim().length < 20) return { keep: false, reason: 'too short / link only' };
    const signal = MARKERS.test(body) || MARKET_TERMS.test(full) || MARKET_TERMS_HI.test(full) ||
      NUMBERS.test(full) || TICKERS.test(full) || (kw && kw.test(full));
    return signal ? { keep: true } : { keep: false, reason: 'no news signal' };
  }

  // ---------- duplicate detection ----------
  const STOP = new Set(('the a an and or of to in on at for by with from as is are was were be been it its this that ' +
    'has have had will would says said say over after amid vs via up down out into than more less new ' +
    'का की के है में से को और पर ने भी हैं था थी').split(' '));
  function tokens(s) {
    return new Set(stripUrls(String(s).toLowerCase())
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOP.has(w)));
  }
  function similar(a, b) {
    if (a.size < 4 || b.size < 4) return false;
    let inter = 0;
    for (const w of a) if (b.has(w)) inter++;
    const jaccard = inter / (a.size + b.size - inter);
    const overlap = inter / Math.min(a.size, b.size);
    return jaccard >= 0.5 || (overlap >= 0.8 && Math.min(a.size, b.size) >= 5);
  }
  const ts = (d) => { const t = Date.parse(d); return isNaN(t) ? 0 : t; };

  // Merges the same story told by several sources. Earliest report wins; the
  // others are listed in item.also. Returns newest-first.
  function dedupe(items, windowHours = 6) {
    const sorted = items.slice().sort((x, y) => ts(x.date) - ts(y.date));
    const kept = [];
    const ids = new Set();
    for (const it of sorted) {
      if (ids.has(it.id)) continue;
      ids.add(it.id);
      const tk = tokens(it.text);
      const t = ts(it.date);
      let dup = null;
      for (let i = kept.length - 1; i >= 0; i--) {
        const k = kept[i];
        if (t && k.t && t - k.t > windowHours * 3600e3) break;
        // Filings share standard wording: only those of the same company can be the same story
        if (it.company === k.item.company && similar(tk, k.tk)) { dup = k; break; }
      }
      if (dup) {
        if (dup.item.source !== it.source && !dup.item.also.includes(it.source)) dup.item.also.push(it.source);
      } else {
        kept.push({ item: { ...it, also: [] }, tk, t });
      }
    }
    return kept.map((k) => k.item).reverse();
  }

  window.NewsFilter = { classify, dedupe };
})();
