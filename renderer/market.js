// "Market News" tab: market-wide news by topic, the user's own topics, and a search for
// news on anything. Own topics are kept in config.marketTopics as plain search words;
// removed built-in ones are listed in config.hiddenTopics.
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
  const MAX_TOPICS = 12; // "All" makes one Google News request per topic, and Google refuses too many
  const newsUrl = (q, days = 1) => window.sourceById('googlenews').build(`${q} when:${days}d`);
  let impl = null;
  let feedEl, loadingEl, metaEl, input, topicsEl, addBtn;
  let current = 'all'; // selected topic: 'all', a built-in id, 'my:<words>', or null for a search
  let drawn = null; // topics the buttons were drawn with

  function show(queries, days) {
    impl?.destroy();
    feedEl.replaceChildren(); // also clears the "no topics" message
    impl = COLUMN_TYPES.news.create(
      { title: 'Market News', handle: queries.map((q) => newsUrl(q, days)).join(', '), filter: 'news', notify: false },
      feedEl,
      { loading: (on) => loadingEl.classList.toggle('is-loading', on), meta: (t) => { metaEl.textContent = t; } },
    );
  }
  // Topics on screen, built-in ones first: { id, label, q, days }
  const myTopics = () => config.marketTopics || [];
  const hiddenTopics = () => config.hiddenTopics || [];
  const topicList = () => [
    ...TOPICS.filter((t) => !hiddenTopics().includes(t.id)),
    ...myTopics().map((words) => ({ id: `my:${words}`, label: words, q: words, days: 7 })),
  ];
  const mark = () => { for (const b of topicsEl.querySelectorAll('.topic')) b.classList.toggle('on', b.dataset.id === current); };
  function pick(id) {
    current = id;
    mark();
    const list = topicList();
    if (id !== 'all') { const t = list.find((x) => x.id === id); show([t.q], t.days); return; }
    if (list.length) { show(list.map((t) => t.q)); return; }
    impl?.destroy();
    impl = null;
    metaEl.textContent = '';
    loadingEl.classList.remove('is-loading');
    feedEl.innerHTML = '<div class="empty">No topics left. Add one with ＋ Add topic, or bring back the original ones in ⚙ Settings.</div>';
  }

  function drawTopics() {
    const list = topicList();
    drawn = JSON.stringify(list);
    const button = (id, label) => {
      const b = document.createElement('button');
      b.className = 'topic'; b.textContent = label; b.dataset.id = id;
      b.onclick = () => { input.value = ''; pick(id); };
      return b;
    };
    topicsEl.replaceChildren(button('all', 'All'), ...list.map((t) => {
      const box = document.createElement('span');
      box.className = 'topic-box';
      const x = document.createElement('button');
      x.className = 'remove'; x.textContent = '×'; x.title = `Remove "${t.label}"`;
      x.onclick = () => removeTopic(t);
      box.append(button(t.id, t.label), x);
      return box;
    }));
    addBtn.textContent = `＋ Add topic (${list.length}/${MAX_TOPICS})`;
    mark();
  }

  // Several topics can be added at once, separated by commas. The name of a removed
  // built-in topic brings that topic back.
  function addTopics() {
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    const clean = (s) => s.trim().replace(/\s+/g, ' ');
    const builtIn = (name) => TOPICS.find((t) => same(t.label, name));
    const whole = clean(input.value);
    const typed = builtIn(whole) ? [whole] : whole.split(',').map(clean).filter(Boolean); // "Oil, gold, rupee" is one topic
    if (!typed.length) { input.focus(); setStatus('Type a topic in the box, e.g. Banks, then click ＋ Add topic'); return; }
    const left = []; // over the limit
    let first = null;
    for (const name of typed) {
      let topic = topicList().find((t) => same(t.label, name));
      if (!topic) {
        if (topicList().length >= MAX_TOPICS) { left.push(name); continue; }
        const b = builtIn(name);
        if (b) config.hiddenTopics = hiddenTopics().filter((id) => id !== b.id);
        else config.marketTopics = [...myTopics(), name];
        topic = topicList().find((t) => same(t.label, name));
      }
      first ||= topic.id;
    }
    input.value = left.join(', '); // still there to add after removing something
    setStatus(left.length ? `Limit of ${MAX_TOPICS} topics reached. Not added: ${left.join(', ')}. Remove a topic with × first.` : 'Topic saved');
    if (!first) return;
    save();
    drawTopics();
    pick(first);
  }
  function removeTopic(t) {
    if (t.id.startsWith('my:')) config.marketTopics = myTopics().filter((words) => words !== t.label);
    else config.hiddenTopics = [...hiddenTopics(), t.id];
    save();
    setStatus(`Removed "${t.label}"`);
    drawTopics();
    if (current === 'all' || current === t.id) pick('all');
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
      addBtn = root.querySelector('.add-topic');
      addBtn.onclick = addTopics;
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
      if (JSON.stringify(topicList()) !== drawn) { // topics were reset in Settings
        drawTopics();
        if (current && !topicList().some((t) => t.id === current)) { pick('all'); return; }
      }
      impl?.refresh();
    },
  };
})();
