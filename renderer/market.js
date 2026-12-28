// "Market News" tab: market-wide news by topic, the user's own topics, and a search for
// news on anything. Own topics are kept in config.marketTopics as plain search words.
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
  let feedEl, loadingEl, metaEl, input, topicsEl;
  let current = 'all'; // selected topic: 'all', a TOPICS id, 'my:<words>', or null for a search
  let drawn = null; // own topics the buttons were drawn with

  function show(queries, days) {
    impl?.destroy();
    impl = COLUMN_TYPES.news.create(
      { title: 'Market News', handle: queries.map((q) => newsUrl(q, days)).join(', '), filter: 'news', notify: false },
      feedEl,
      { loading: (on) => loadingEl.classList.toggle('is-loading', on), meta: (t) => { metaEl.textContent = t; } },
    );
  }
  const myTopics = () => config.marketTopics || [];
  const mark = () => { for (const b of topicsEl.querySelectorAll('.topic')) b.classList.toggle('on', b.dataset.id === current); };
  function pick(id) {
    current = id;
    mark();
    if (id === 'all') show([...TOPICS.map((t) => t.q), ...myTopics()]);
    else if (id.startsWith('my:')) show([id.slice(3)], 7);
    else show([TOPICS.find((t) => t.id === id).q]);
  }

  function drawTopics() {
    drawn = JSON.stringify(myTopics());
    const button = (id, label) => {
      const b = document.createElement('button');
      b.className = 'topic'; b.textContent = label; b.dataset.id = id;
      b.onclick = () => { input.value = ''; pick(id); };
      return b;
    };
    const own = myTopics().map((words) => {
      const box = document.createElement('span');
      box.className = 'my-topic';
      const x = document.createElement('button');
      x.className = 'remove'; x.textContent = '×'; x.title = `Remove "${words}"`;
      x.onclick = () => removeTopic(words);
      box.append(button(`my:${words}`, words), x);
      return box;
    });
    topicsEl.replaceChildren(button('all', 'All'), ...TOPICS.map((t) => button(t.id, t.label)), ...own);
    mark();
  }

  // Several topics can be added at once, separated by commas
  function addTopics() {
    const typed = input.value.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
    if (!typed.length) { input.focus(); setStatus('Type a topic in the box, e.g. Banks, then click ＋ Add topic'); return; }
    const same = (a) => (b) => a.toLowerCase() === b.toLowerCase();
    const list = [...myTopics()];
    for (const t of typed) if (!list.some(same(t))) list.push(t);
    config.marketTopics = list;
    save();
    input.value = '';
    setStatus('Topic saved');
    drawTopics();
    pick(`my:${list.find(same(typed[0]))}`);
  }
  function removeTopic(words) {
    config.marketTopics = myTopics().filter((t) => t !== words);
    save();
    drawTopics();
    if (current === 'all' || current === `my:${words}`) pick('all');
  }

  window.MarketView = {
    init(root) {
      root.innerHTML = `
        <section class="column" style="--c:#26a69a"><div class="loading"></div>
          <div class="toolbar"><span class="topics"></span>
            <form class="search"><input placeholder="Search any market news, e.g. Tata Motors" /><button>Search</button>
              <button type="button" class="add-topic" title="Keep these words as a topic button. Separate several with commas.">＋ Add topic</button></form>
            <span class="col-meta"></span></div>
          <div class="col-body"></div></section>`;
      loadingEl = root.querySelector('.column');
      feedEl = root.querySelector('.col-body');
      metaEl = root.querySelector('.col-meta');
      input = root.querySelector('.search input');
      topicsEl = root.querySelector('.topics');
      root.querySelector('.add-topic').onclick = addTopics;
      root.querySelector('.search').addEventListener('submit', (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (!q) { pick('all'); return; }
        current = null;
        mark();
        show([q], 7);
      });
      drawTopics();
      pick('all');
    },
    refresh() {
      if (JSON.stringify(myTopics()) !== drawn) { // settings were reset
        drawTopics();
        if (current === 'all' || current?.startsWith('my:')) { pick('all'); return; }
      }
      impl?.refresh();
    },
  };
})();
