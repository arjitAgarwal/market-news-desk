// "Market News" tab: market-wide news by topic, plus a search for news on anything.
(function () {
  const TOPICS = [
    { id: 'indices', label: 'Nifty & Sensex', q: 'nifty sensex' },
    { id: 'fii', label: 'FII / DII', q: 'FII DII stock market' },
    { id: 'results', label: 'Results & deals', q: 'India company quarterly results OR order win OR stake sale shares' },
    { id: 'economy', label: 'RBI & economy', q: 'RBI OR inflation OR GDP India economy' },
    { id: 'global', label: 'Global markets', q: 'Wall Street OR Asian markets OR Federal Reserve stocks' },
    { id: 'commodities', label: 'Oil, gold, rupee', q: 'crude oil OR gold price OR rupee dollar India' },
    { id: 'ipo', label: 'IPO', q: 'IPO India listing GMP' },
  ];
  const newsUrl = (q, days = 1) => window.sourceById('googlenews').build(`${q} when:${days}d`);
  let impl = null;
  let feedEl, loadingEl, metaEl, input;

  function show(queries, days) {
    impl?.destroy();
    impl = COLUMN_TYPES.news.create(
      { title: 'Market News', handle: queries.map((q) => newsUrl(q, days)).join(', '), filter: 'news', notify: false },
      feedEl,
      { loading: (on) => loadingEl.classList.toggle('is-loading', on), meta: (t) => { metaEl.textContent = t; } },
    );
  }
  function pick(btn, queries, days) {
    for (const b of document.querySelectorAll('#viewMarket .topic')) b.classList.toggle('on', b === btn);
    show(queries, days);
  }

  window.MarketView = {
    init(root) {
      root.innerHTML = `
        <section class="column" style="--c:#26a69a"><div class="loading"></div>
          <div class="toolbar"><span class="topics"></span>
            <form class="search"><input placeholder="Search any market news, e.g. Tata Motors" /><button>Search</button></form>
            <span class="col-meta"></span></div>
          <div class="col-body"></div></section>`;
      loadingEl = root.querySelector('.column');
      feedEl = root.querySelector('.col-body');
      metaEl = root.querySelector('.col-meta');
      input = root.querySelector('.search input');
      const topics = root.querySelector('.topics');
      const add = (label, queries) => {
        const b = document.createElement('button');
        b.className = 'topic'; b.textContent = label;
        b.onclick = () => { input.value = ''; pick(b, queries); };
        topics.appendChild(b);
        return b;
      };
      const all = add('All', TOPICS.map((t) => t.q));
      for (const t of TOPICS) add(t.label, [t.q]);
      root.querySelector('.search').addEventListener('submit', (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (q) pick(null, [q], 7); else all.click();
      });
      all.click();
    },
    refresh: () => impl?.refresh(),
  };
})();
