// "Sources" page (opened from Settings): every source of the News feed, how it is doing,
// and a button to delete it. The figures come from the feed's own refreshes.
(function () {
  const OLD_MS = 7 * 864e5;
  let root = null;
  let undo = null; // { label, tokens, before, after }
  let feedTimer = null;
  const stats = new Map(); // source key -> latest { count, newest, error, noToken }

  const split = (s) => String(s || '').split(/[\s,;]+/).filter(Boolean);
  const keyOf = (token) => { const [s] = window.parseNewsSources(token); return s ? sourceKey(s) : `?:${token}`; };

  // The feed's text list -> one row per source; the same source entered twice is one row
  function rows() {
    const byKey = new Map();
    for (const token of split(feedColumn()?.handle)) {
      const key = keyOf(token);
      if (byKey.has(key)) { byKey.get(key).tokens.push(token); continue; }
      const [src] = window.parseNewsSources(token);
      const row = { key, tokens: [token], type: 'Not recognised', name: token, address: 'This entry is ignored', color: '#ef5350', kind: src?.kind };
      if (src) {
        const found = src.kind === 'rss' ? window.detectSource(src.id) : null;
        const type = found?.source || window.sourceById(src.kind);
        Object.assign(row, { type: type.label, color: type.color, name: src.label, address: token });
        if (type.id === 'googlenews') Object.assign(row, { name: found.handle, address: 'news.google.com' });
      }
      byKey.set(key, row);
    }
    return [...byKey.values()];
  }

  function status(row) {
    if (!row.kind) return { cls: 'bad', text: 'Not a valid source' };
    const s = stats.get(row.key);
    if (!s) return { cls: '', text: 'Waiting for the next refresh…' };
    if (s.noToken) return { cls: 'warn', text: 'Off: needs an X API token (⚙ Settings)' };
    if (s.error) return { cls: 'bad', text: `⚠ ${s.error}` };
    if (!s.count) return { cls: 'warn', text: 'Working, but no posts' };
    const old = s.newest && Date.now() - s.newest > OLD_MS;
    return { cls: old ? 'warn' : 'good', text: `${s.count} posts read${s.newest ? ` · newest ${timeAgo(new Date(s.newest).toISOString())}` : ''}` };
  }

  function draw() {
    if (!root) return;
    const list = rows();
    root.querySelector('.src-count').textContent = `${list.length} source${list.length === 1 ? '' : 's'}`;
    const bar = root.querySelector('.src-undo');
    bar.hidden = !undo;
    if (undo) bar.querySelector('span').textContent = `Deleted ${undo.label}.`;
    const box = root.querySelector('.src-list');
    const top = box.scrollTop;
    box.replaceChildren(...list.map((row) => {
      const st = status(row);
      const el = document.createElement('div');
      el.className = 'src-row';
      el.innerHTML = `<span class="src-type" style="--k:${row.color}">${esc(row.type)}</span>
        <div class="src-name"><b>${esc(row.name)}</b><small title="${esc(row.address)}">${esc(row.address)}</small></div>
        <span class="src-status ${st.cls}">${esc(st.text)}</span>
        <button class="danger" title="Delete this source">Delete</button>`;
      el.querySelector('button').onclick = () => remove(row);
      return el;
    }));
    if (!list.length) box.innerHTML = '<div class="empty">No sources. Click ＋ Add source to add one.</div>';
    box.scrollTop = top;
  }

  function apply(handle) {
    feedColumn().handle = handle;
    save();
    TABS.momentum.at = 0; // it reads the same sources: rebuild when next shown
    draw();
    clearTimeout(feedTimer); // one reload after several quick deletions
    feedTimer = setTimeout(render, 800);
  }
  function remove(row) {
    const before = feedColumn().handle;
    const after = split(before).filter((t) => keyOf(t) !== row.key).join(', ');
    undo = { label: row.name, tokens: row.tokens, before, after };
    apply(after);
  }
  function undoRemove() {
    const now = feedColumn().handle;
    const { before, after, tokens } = undo;
    undo = null;
    apply(now === after ? before : [now, ...tokens].filter(Boolean).join(', ')); // list changed since: add it at the end
  }

  window.SourcesView = {
    init(el) {
      root = el;
      root.innerHTML = `
        <section class="column" style="--c:#ffd54f">
          <div class="toolbar"><button class="src-back">← Back to news</button><b>Sources</b><span class="col-meta src-count"></span>
            <span class="spacer"></span><button class="src-add">＋ Add source</button></div>
          <p class="hint">These feed the News Feed and Gain &amp; Loss News tabs. Market News uses its own topics.</p>
          <div class="src-undo" hidden><span></span> <button>Undo</button></div>
          <div class="src-list"></div></section>`;
      root.querySelector('.src-back').onclick = () => showTab('feed');
      root.querySelector('.src-add').onclick = () => openColumnDialog();
      root.querySelector('.src-undo button').onclick = undoRemove;
      $('#dlgColumn').addEventListener('close', draw);
      draw();
    },
    refresh: draw,
    // Called by the News feed after each refresh
    update(list) {
      for (const s of list || []) stats.set(sourceKey(s), s);
      if (activeTab === 'sources') draw();
    },
  };
})();
