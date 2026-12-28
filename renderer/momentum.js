// "Gain & Loss News" tab: one screen split in the middle. Left: news saying a stock is
// gaining. Right: news saying a stock is falling. Decided from the headline, not from prices.
(function () {
  const GAIN = /\b(surg(e[sd]?|ing)|jump(s|ed|ing)?|soar(s|ed|ing)?|rall(y|ies|ied|ying)|zoom(s|ed|ing)?|skyrocket\w*|spik(e[sd]?|ing)|climb(s|ed|ing)?|gain(s|ed|ing|ers?)?|ris(e[sn]?|ing)|rose|rebound(s|ed|ing)?|recover(s|ed|ing)?|bounc(e[sd]?|ing)|up (by |over |nearly |around |almost |about |more than )?\d[\d.]*\s?(%|per ?cent)|(trad(es?|ing)|ends?|closes?|opens?) higher|(52|fifty.two).week high|(record|all.time|lifetime|multi.year|fresh) high|upper circuit|positive breakout|multibaggers?|on fire|shin(es?|ing))(?!\w)/i;
  const LOSS = /\b(fall(s|en|ing)?|fell|drop(s|ped|ping)?|slump(s|ed|ing)?|plung(e[sd]?|ing)|tumbl(e[sd]?|ing)|crash(es|ed|ing)?|s[ai]nk(s|ing)?|slid(e[sd]?|ing)?|slip(s|ped|ping)?|tank(s|ed|ing)?|declin(e[sd]?|ing)|div(e[sd]|ing)|nosediv\w*|plummet\w*|shed(s|ding)?|losers?|los(es|ing)|lost|sell.?off|selling pressure|crack(s|ed)?|down (by |over |nearly |around |almost |about |more than |up to )?\d[\d.]*\s?(%|per ?cent)|(trad(es?|ing)|ends?|closes?|opens?) lower|(52|fifty.two).week low|(record|all.time|lifetime|multi.year|fresh) low|lower circuit|negative breakout|bleed(s|ing)?|in (the )?red|under pressure|drags?)(?!\w)/i;
  const GAIN_HI = /(तेजी|तेज़ी|उछाल|उछल|चढ़|चढ़|अपर सर्किट|रिकॉर्ड हाई|रॉकेट|भागा|भागे)/;
  const LOSS_HI = /(गिरावट|गिरा|गिरे|टूटा|टूटे|टूटकर|लुढ़क|लुढ़क|लोअर सर्किट|धड़ाम|धड़ाम|फिसल)/;
  // The headline must be about shares, not the whole market
  const SHARES = /\b(shares?|stocks?|scrips?|counters?|multibaggers?|(upper|lower) circuit|52.week (high|low)|gainers?|losers?)(?!\w)|शेयर|स्टॉक/i;
  const NOT_SHARES = /\b(stock|share|equity) (markets?|exchanges?|splits?)\b|\bmarket share\b|शेयर बाजार|शेयर बाज़ार|स्टॉक मार्केट/gi;
  // Parts of a headline about something else that rises or falls
  const OTHER = /\b(sensex|nifty|dow|nasdaq|s&p|index|indices|markets?|gold|silver|crude|brent|oil prices?|rupee|dollar|bitcoin|yields?|inflation|gdp|profits?|revenue|sales|income|ebitda|margins?|pat|gmp)\b|सेंसेक्स|निफ्टी|बाजार|मुनाफा/i;

  // Foreign shares, and "stocks" meaning stored goods
  const ELSEWHERE = /\b(US|U\.S\.|Wall Street|Wall St|Dow|Nasdaq|NYSE|Asian?|Asia-Pacific|European?|Chinese|Japan(ese)?|Nikkei|Kospi|Hang Seng) (\w+ )?(stocks?|shares?|markets?|equities)\b|\bWall Street\b|\b(NYSE|NASDAQ):|\bUSD\b|(?<!\w)\$\d|\b(tonnes|barrels|inventor(y|ies)|gasoline)\b/i;

  const first = (s, en, hi) => {
    const at = [en, hi].map((re) => s.search(re)).filter((i) => i >= 0);
    return at.length ? Math.min(...at) : -1;
  };

  // -> { gain, loss }: a headline naming both rising and falling stocks counts as both
  function classify(text) {
    const s = String(text || '').split('\n')[0].replace(/https?:\/\/\S+/g, ' ').replace(NOT_SHARES, ' market ');
    const out = { gain: false, loss: false };
    if (!SHARES.test(s) || ELSEWHERE.test(s)) return out;
    for (const part of s.split(/[;:|?!–—]|,\s|\.\s|\s-\s|\s(?:but|while|whereas|even as|as|on|amid)\s/i)) {
      const now = part.split(/\s(?:after|following|despite|from|post|since)\s/i)[0]; // "rebounds after 20% fall" is a gain
      if (OTHER.test(now) && !SHARES.test(now)) continue;
      const g = first(now, GAIN, GAIN_HI);
      const l = first(now, LOSS, LOSS_HI);
      if (/gainers?\W+(and |& )?losers?/i.test(now)) { out.gain = out.loss = true; continue; }
      if (g >= 0 && (l < 0 || g < l)) out.gain = true;
      else if (l >= 0) out.loss = true;
    }
    return out;
  }

  const QUERIES = {
    gain: ['shares (surge OR jump OR soar OR rally OR zoom) India', 'stock ("upper circuit" OR "52-week high" OR "record high") (NSE OR BSE OR crore)', 'stocks top gainers NSE BSE'],
    loss: ['shares (fall OR slump OR plunge OR tank OR crash) India', 'stock ("lower circuit" OR "52-week low" OR "record low") (NSE OR BSE OR crore)', 'stocks top losers NSE BSE'],
  };
  let root;
  let views = [];
  let builtFor = null; // the News Feed source list the two halves were built with

  function build() {
    for (const v of views) v.destroy();
    builtFor = feedColumn()?.handle || '';
    views = ['gain', 'loss'].map((side) => {
      const half = root.querySelector(`.half.${side}`);
      const google = QUERIES[side].map((q) => window.sourceById('googlenews').build(`${q} when:1d`));
      return COLUMN_TYPES.news.create(
        { title: side === 'gain' ? 'Gaining' : 'Losing', handle: [builtFor, ...google].join(', '), filter: 'news', notify: false, accept: (it) => it.kind !== 'exchange' && classify(it.text)[side] },
        half.querySelector('.col-body'),
        { loading: (on) => half.classList.toggle('is-loading', on), meta: (t) => { half.querySelector('.half-meta').textContent = t; } },
      );
    });
  }

  window.MomentumView = {
    classify,
    words: { GAIN, LOSS }, // also used by stock-tags.js
    init(el) {
      root = el;
      const half = (side, title) => `<div class="half column ${side}"><div class="loading"></div>
        <h4>${title}<span class="half-meta"></span></h4><div class="col-body"></div></div>`;
      root.innerHTML = half('gain', '▲ Stocks gaining, in the news') + half('loss', '▼ Stocks falling, in the news');
      build();
    },
    refresh() {
      if ((feedColumn()?.handle || '') !== builtFor) build(); // sources were added or removed
      else for (const v of views) v.refresh();
    },
  };
})();
