// Market News Desk - UI
// ----------------------------------------------------------------------------
// Each column has a "type". Types live in the COLUMN_TYPES registry below, so a
// new feature (X API feed, alerts panel, watchlist, charts...) is added by
// writing one new entry: { create(col, body, ctx) -> { refresh(), destroy() } }.
// ----------------------------------------------------------------------------

const PARTITION = 'persist:newsdesk';
let config = null;
const instances = new Map(); // column id -> { el, impl }
let refreshTimer = null;
let nextRefreshAt = 0;
let lastRefreshAt = 0;

// Hide X's side navigation etc. so a profile fits nicely in a narrow column.
// Selectors may change when X updates its site; harmless if they stop matching.
const X_COMPACT_CSS = `
  header[role="banner"], [data-testid="sidebarColumn"], [data-testid="BottomBar"],
  [data-testid="DMDrawer"], [aria-label="Sign up"] { display: none !important; }
  main[role="main"] { align-items: stretch !important; }
  [data-testid="primaryColumn"] { max-width: 100% !important; border: 0 !important; }
`;

// ---------- helpers ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanUrl = (u) => {
  try {
    const url = new URL(u.trim());
    if (/(^|\.)(x|twitter)\.com$/i.test(url.hostname)) { url.search = ''; url.hostname = 'x.com'; }
    return url.toString();
  } catch { return u.trim(); }
};
const kwRegex = () => {
  const kws = (config.keywords || []).map((k) => k.trim()).filter(Boolean);
  if (!kws.length) return null;
  return new RegExp(`(${kws.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
};
const highlight = (s, re) => (re ? esc(s).replace(re, '<mark>$1</mark>') : esc(s));
const timeAgo = (d) => {
  const t = Date.parse(d); if (isNaN(t)) return d || '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
};
const setStatus = (msg) => { $('#status').textContent = msg; };
const save = () => window.api.saveConfig(config);

// ---------- column types ----------
const COLUMN_TYPES = {
  // Any web page: X profiles, TradingView News Flow, news sites...
  web: {
    create(col, body, ctx) {
      const wv = document.createElement('webview');
      wv.setAttribute('partition', PARTITION);
      wv.setAttribute('src', col.url);
      wv.setAttribute('allowpopups', '');
      body.appendChild(wv);

      let failed = false;
      wv.addEventListener('did-start-loading', () => { failed = false; ctx.loading(true); });
      wv.addEventListener('did-stop-loading', () => {
        ctx.loading(false);
        if (!failed) ctx.meta(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }));
      });
      wv.addEventListener('dom-ready', () => {
        wv.setZoomFactor(Number(config.zoom) || 1);
        if (/x\.com|twitter\.com/i.test(wv.getURL())) wv.insertCSS(X_COMPACT_CSS);
      });
      wv.addEventListener('did-fail-load', (e) => {
        if (e.errorCode === -3 || !e.isMainFrame) return; // -3 = aborted (normal on reload)
        failed = true; ctx.meta('⚠ offline');
      });

      return {
        refresh: () => { try { wv.reload(); } catch {} },
        home: () => { try { wv.loadURL(col.url); } catch {} },
        currentUrl: () => { try { return wv.getURL(); } catch { return col.url; } },
        applyZoom: () => { try { wv.setZoomFactor(Number(config.zoom) || 1); } catch {} },
        destroy: () => wv.remove(),
      };
    },
  },

  // Native RSS / Atom headlines with keyword highlighting + notifications
  rss: {
    create(col, body, ctx) {
      const feed = document.createElement('div');
      feed.className = 'feed';
      body.appendChild(feed);
      let seen = null; // links already shown

      async function refresh() {
        ctx.loading(true);
        try {
          const items = await window.api.fetchRss(col.url);
          const re = kwRegex();
          const firstLoad = seen === null;
          const nextSeen = new Set();
          feed.innerHTML = '';
          for (const it of items.slice(0, 100)) {
            const key = it.link || it.title;
            nextSeen.add(key);
            const isNew = !firstLoad && !seen.has(key);
            const isMatch = re ? new RegExp(re.source, 'i').test(it.title) : false;
            const div = document.createElement('div');
            div.className = 'item' + (isNew ? ' new' : '') + (isMatch ? ' match' : '');
            div.innerHTML = `<div class="t">${highlight(it.title, re)}</div>` +
              (it.summary ? `<div class="s">${highlight(it.summary, re)}</div>` : '') +
              `<div class="d">${esc(timeAgo(it.date))}</div>`;
            div.title = it.link;
            div.onclick = () => it.link && window.api.openExternal(it.link);
            feed.appendChild(div);
            if (isNew && isMatch && config.notifyOnKeyword) {
              new Notification(col.title, { body: it.title }).onclick = () => it.link && window.api.openExternal(it.link);
            }
          }
          seen = nextSeen;
          ctx.meta(`${items.length} items · ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
        } catch (err) {
          feed.innerHTML = `<div class="error">Could not load feed: ${esc(err.message || err)}</div>`;
          ctx.meta('error');
        } finally {
          ctx.loading(false);
        }
      }
      refresh();
      return { refresh, home: refresh, currentUrl: () => col.url, applyZoom() {}, destroy: () => feed.remove() };
    },
  },

  // Merged + filtered news from X (official API), Telegram channels and RSS feeds
  news: {
    buttons: [{ a: 'hidden', label: '👁', title: 'Show / hide posts the filter removed' }],
    create(col, body, ctx) {
      const feed = document.createElement('div');
      feed.className = 'feed';
      body.appendChild(feed);
      const sources = window.parseNewsSources(col.handle);
      const kindColor = { x: '#e7e9ea', telegram: '#29b6f6', rss: '#fb8c00' };
      let seen = null; // ids already shown
      let showHidden = false;
      let view = null; // { shown, hidden, errors }

      async function refresh() {
        if (!sources.length) {
          feed.innerHTML = '<div class="error">No sources. Click ✎ and add X handles, Telegram channels or feed links.</div>';
          return;
        }
        ctx.loading(true);
        try {
          const res = await window.api.fetchNews(sources);
          const opts = { mode: col.filter || 'news', keywords: config.keywords, muteWords: config.muteWords };
          const kept = [];
          const hidden = [];
          for (const it of res.items) {
            const c = window.NewsFilter.classify(it, opts);
            (c.keep ? kept : hidden).push(c.keep ? it : { ...it, reason: c.reason });
          }
          const shown = window.NewsFilter.dedupe(kept).slice(0, 300);
          hidden.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

          // New-item flash + keyword notifications (never on the first load)
          const re = kwRegex();
          const firstLoad = seen === null;
          let notified = 0;
          for (const it of shown) {
            it.isNew = !firstLoad && !seen.has(it.id);
            if (it.isNew && re && config.notifyOnKeyword && notified < 3 && new RegExp(re.source, 'i').test(it.text)) {
              notified++;
              new Notification(`${col.title} · ${it.source}`, { body: it.text.slice(0, 200) }).onclick = () => it.link && window.api.openExternal(it.link);
            }
          }
          seen = new Set([...shown.map((i) => i.id), ...(seen || [])].slice(0, 2000));
          view = { shown, hidden: hidden.slice(0, 150), errors: res.errors };
          draw();
          lastRefreshAt = Date.now();
          showRefreshTimes();
          ctx.meta(`${shown.length} news · ${hidden.length} filtered · ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}`);
        } catch (err) {
          // Keep the news already on screen if a later refresh fails
          if (!view) feed.innerHTML = `<div class="error">Could not load news: ${esc(err.message || err)}</div>`;
          ctx.meta('refresh failed');
        } finally {
          ctx.loading(false);
        }
      }

      function itemHtml(it, re) {
        const color = kindColor[it.kind] || '#8a91a5';
        const also = it.also?.length ? ` <span class="also">also ${it.also.map(esc).join(', ')}</span>` : '';
        const reason = it.reason ? ` <span class="reason">${esc(it.reason)}</span>` : '';
        return `<div class="src"><span class="chip" style="--k:${color}">${esc(it.source)}</span>${also}${reason}` +
          `<span class="when">${esc(timeAgo(it.date))}</span></div>` +
          `<div class="t">${highlight(it.text, re).replace(/\n/g, '<br>')}</div>`;
      }

      function draw() {
        if (!view) return;
        const re = kwRegex();
        const reTest = re ? new RegExp(re.source, 'i') : null;
        const frag = document.createDocumentFragment();
        if (view.errors.length) {
          const e = document.createElement('div');
          e.className = 'src-errors';
          e.innerHTML = view.errors.map((x) => `⚠ <b>${esc(x.source)}</b>: ${esc(x.message)}`).join('<br>');
          frag.appendChild(e);
        }
        const list = showHidden ? [...view.shown, ...view.hidden.map((h) => ({ ...h, isHidden: true }))] : view.shown;
        if (!list.length) {
          const e = document.createElement('div');
          e.className = 'empty';
          e.textContent = view.hidden.length ? `No news yet: ${view.hidden.length} posts were filtered out (👁 to see them).` : 'No posts yet.';
          frag.appendChild(e);
        }
        for (const it of list) {
          const div = document.createElement('div');
          div.className = 'item news-item' + (it.isNew ? ' new' : '') + (it.isHidden ? ' hidden-item' : '') +
            (!it.isHidden && reTest && reTest.test(it.text) ? ' match' : '');
          div.dataset.id = it.id;
          div.innerHTML = itemHtml(it, re);
          div.title = it.link || '';
          div.onclick = () => it.link && window.api.openExternal(it.link);
          frag.appendChild(div);
        }
        if (showHidden && view.hidden.length) {
          const n = document.createElement('div');
          n.className = 'empty';
          n.textContent = `Showing ${view.hidden.length} filtered-out posts (dimmed). Click 👁 to hide them.`;
          frag.prepend(n);
        }
        // When scrolled down, keep the item being read in place as new ones arrive above it
        const top = feed.scrollTop;
        const anchor = top > 0 ? [...feed.children].find((n) => n.dataset.id && n.offsetTop + n.offsetHeight > top) : null;
        const offset = anchor ? anchor.offsetTop - top : 0;
        feed.replaceChildren(frag);
        const same = anchor && [...feed.children].find((n) => n.dataset.id === anchor.dataset.id);
        feed.scrollTop = same ? same.offsetTop - offset : top;
      }

      refresh();
      return {
        refresh,
        home: () => { feed.scrollTop = 0; },
        currentUrl: () => view?.shown[0]?.link || '',
        applyZoom() {},
        destroy: () => feed.remove(),
        actions: { hidden: () => { showHidden = !showHidden; draw(); } },
      };
    },
  },
};

// ---------- board rendering ----------
function buildColumn(col, index) {
  const type = COLUMN_TYPES[col.type] || COLUMN_TYPES.web;
  const el = document.createElement('section');
  el.className = 'column';
  el.style.setProperty('--c', col.color || '#2962ff');
  const extra = (type.buttons || []).map((b) => `<button data-a="${esc(b.a)}" title="${esc(b.title)}">${esc(b.label)}</button>`).join('');
  el.innerHTML = `
    <div class="loading"></div>
    <div class="col-head">
      <span class="badge">${esc(window.sourceById(col.source).badge)}</span>
      <div class="col-title" title="${esc(col.type === 'news' ? col.handle : col.url)}">${esc(col.title)}</div>
      <span class="col-meta"></span>
      <button data-a="left" title="Move left">◀</button>
      <button data-a="right" title="Move right">▶</button>
      ${extra}
      <button data-a="home" title="Back to source home">⌂</button>
      <button data-a="refresh" title="Reload">⟳</button>
      <button data-a="open" title="Open in browser">↗</button>
      <button data-a="edit" title="Edit">✎</button>
      <button data-a="remove" title="Remove">✕</button>
    </div>
    <div class="col-body"></div>`;
  const body = el.querySelector('.col-body');
  const metaEl = el.querySelector('.col-meta');
  const ctx = {
    loading: (on) => el.classList.toggle('is-loading', on),
    meta: (t) => { metaEl.textContent = t; },
  };
  const impl = type.create(col, body, ctx);

  el.querySelector('.col-head').addEventListener('click', (e) => {
    const a = e.target.dataset?.a; if (!a) return;
    if (impl.actions?.[a]) impl.actions[a]();
    else if (a === 'refresh') impl.refresh();
    else if (a === 'home') impl.home();
    else if (a === 'open') { const u = impl.currentUrl(); if (u) window.api.openExternal(u); }
    else if (a === 'edit') openColumnDialog(col);
    else if (a === 'remove') { if (confirm(`Remove "${col.title}"?`)) { config.columns.splice(config.columns.indexOf(col), 1); save(); render(); } }
    else if (a === 'left' || a === 'right') moveColumn(col, a === 'left' ? -1 : 1);
  });

  instances.set(col.id, { el, impl });
  return el;
}

function moveColumn(col, dir) {
  const i = config.columns.indexOf(col), j = i + dir;
  if (j < 0 || j >= config.columns.length) return;
  [config.columns[i], config.columns[j]] = [config.columns[j], config.columns[i]];
  save();
  // Swap just the two columns in the DOM (the moved page reloads; others stay put)
  const first = instances.get(config.columns[Math.min(i, j)].id).el;
  const second = instances.get(config.columns[Math.max(i, j)].id).el;
  $('#board').insertBefore(first, second);
}

// The one column shown in single-feed mode, or null when showing every column
const singleFeedColumn = () => (config.singleFeed ? config.columns.find((c) => c.type === 'news') : null) || null;

function render() {
  for (const { impl } of instances.values()) impl.destroy();
  instances.clear();
  const board = $('#board');
  board.innerHTML = '';
  document.documentElement.style.setProperty('--col-w', `${config.columnWidth || 420}px`);
  const single = singleFeedColumn();
  board.classList.toggle('single', !!single);
  (single ? [single] : config.columns).forEach((c, i) => board.appendChild(buildColumn(c, i)));
  const btn = $('#btnLayout');
  btn.style.display = config.columns.some((c) => c.type === 'news') ? '' : 'none';
  btn.textContent = single ? '▥ Show all columns' : '▭ News feed only';
  scheduleRefresh();
}

function refreshAll() {
  for (const { impl } of instances.values()) impl.refresh();
  setStatus('Refreshed ' + new Date().toLocaleTimeString('en-IN'));
}

// Auto-refresh skips a page/RSS column under the mouse so it never interrupts reading.
// News feeds always refresh: they keep the scroll position.
function scheduleRefresh() {
  clearInterval(refreshTimer);
  const secs = Number(config.autoRefreshSeconds) || 0;
  nextRefreshAt = secs > 0 ? Date.now() + secs * 1000 : 0;
  showRefreshTimes();
  if (secs <= 0) return;
  refreshTimer = setInterval(() => {
    nextRefreshAt = Date.now() + secs * 1000;
    showRefreshTimes();
    for (const [id, { el, impl }] of instances) {
      const isNews = config.columns.find((c) => c.id === id)?.type === 'news';
      if (isNews || !el.matches(':hover')) impl.refresh();
    }
  }, secs * 1000);
}

function showRefreshTimes() {
  const t = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour12: false });
  $('#refreshInfo').textContent = [
    lastRefreshAt ? `Updated ${t(lastRefreshAt)}` : '',
    nextRefreshAt ? `next ${t(nextRefreshAt)}` : 'auto-refresh off',
  ].filter(Boolean).join(' · ');
}

// ---------- add / edit source dialog ----------
let editing = null;
let titleTouched = false;
const fCol = () => $('#formColumn');

(function fillSourceSelect() {
  const sel = $('#selSource');
  for (const s of window.SOURCES) {
    const o = document.createElement('option');
    o.value = s.id; o.textContent = `${s.badge}  ${s.label}`;
    sel.appendChild(o);
  }
})();

const handlesFromInput = () => {
  const src = window.sourceById(fCol().source.value);
  const raw = fCol().handle.value;
  // URLs, feed links and search phrases are single entries; handles may be comma-separated.
  // A news feed is one column whose list of sources is the whole input.
  if (src.news) return raw.trim() ? [raw.trim()] : [];
  if (['rss', 'website', 'googlenews'].includes(src.id) || /^https?:/i.test(raw.trim())) return [raw.trim()];
  return raw.split(',').map((h) => h.trim()).filter(Boolean);
};

function updateColumnPreview() {
  const f = fCol();
  const src = window.sourceById(f.source.value);
  $('#handleLabel').textContent = src.field.label;
  f.handle.placeholder = src.field.placeholder;
  $('#multiHint').style.display = editing || src.news ? 'none' : '';
  $('#newsHint').style.display = src.news ? '' : 'none';
  $('#filterRow').style.display = src.news ? '' : 'none';
  $('#pvLabel').textContent = src.news ? 'Reads:' : 'Opens:';
  const hs = handlesFromInput();
  const h = hs[0] ?? '';
  if (src.news) {
    if (!titleTouched) f.title.value = 'News feed';
    f.title.placeholder = 'Auto';
    const list = window.parseNewsSources(h);
    const name = { x: '𝕏 X API', telegram: 'TG', rss: 'RSS' };
    $('#urlPreview').textContent = list.length ? list.map((s) => `${name[s.kind]}  ${s.label}`).join('\n') : '—';
    $('#colError').textContent = '';
    return;
  }
  if (!titleTouched) f.title.value = hs.length > 1 ? '' : (h || src.optional ? src.title(h) : '');
  f.title.placeholder = hs.length > 1 ? `${hs.length} columns, auto titles` : 'Auto';
  $('#urlPreview').textContent = h || src.optional
    ? hs.map((x) => src.build(x)).join('\n')
    : '—';
  $('#colError').textContent = '';
}

$('#selSource').addEventListener('change', () => {
  const f = fCol();
  f.color.value = window.sourceById(f.source.value).color;
  updateColumnPreview();
});
$('#inpHandle').addEventListener('input', () => {
  // Pasted a full link? Switch to the matching source automatically.
  const f = fCol();
  const d = window.sourceById(f.source.value).news ? null : window.detectSource(f.handle.value);
  if (d) {
    const target = d.source.id === 'website' && f.source.value === 'rss' ? 'rss' : d.source.id;
    if (target !== f.source.value) { f.source.value = target; f.color.value = window.sourceById(target).color; }
    if (!['rss', 'website'].includes(target)) f.handle.value = d.handle;
  }
  updateColumnPreview();
});
$('#inpTitle').addEventListener('input', () => { titleTouched = fCol().title.value.trim() !== ''; });

function openColumnDialog(col = null) {
  editing = col;
  const f = fCol();
  $('#dlgColumnTitle').textContent = col ? 'Edit source' : 'Add source';
  const src = window.sourceById(col?.source || 'x');
  f.source.value = src.id;
  f.handle.value = col?.handle ?? '';
  f.title.value = col?.title || '';
  titleTouched = !!col;
  f.color.value = col?.color || src.color;
  f.filter.value = col?.filter || 'news';
  updateColumnPreview();
  $('#dlgColumn').showModal();
  f.handle.focus();
}

$('#formColumn').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'ok') return;
  const f = fCol();
  const src = window.sourceById(f.source.value);
  const handles = handlesFromInput();
  if (!handles.length && !src.optional) { e.preventDefault(); $('#colError').textContent = `Please enter a ${src.field.label.toLowerCase()}.`; return; }
  if (src.news && !window.parseNewsSources(handles[0]).length) {
    e.preventDefault(); $('#colError').textContent = 'No sources recognised. Use @handle, tg:channel or a feed link.'; return;
  }
  const list = handles.length ? handles : [''];
  const cols = list.map((h) => ({
    source: src.id, handle: h, type: src.type, url: src.news ? '' : cleanUrl(src.build(h)),
    title: (list.length === 1 && f.title.value.trim()) || src.title(h), color: f.color.value,
    ...(src.news ? { filter: f.filter.value } : {}),
  }));
  const bad = cols.find((c) => c.type !== 'news' && !/^https:\/\//i.test(c.url));
  if (bad) { e.preventDefault(); $('#colError').textContent = `"${bad.url}" is not a valid https:// link.`; return; }
  if (editing && editing.type === 'news' && !src.news) delete editing.filter;
  if (editing) Object.assign(editing, cols[0]);
  else cols.forEach((c, i) => config.columns.push({ id: 'c' + Date.now().toString(36) + i, ...c }));
  if (!editing && !src.news) config.singleFeed = false; // otherwise the new column would be invisible
  save(); render();
  if (!editing) setTimeout(() => { $('#board').scrollLeft = $('#board').scrollWidth; }, 50);
});

// Select a value, adding an option for it if it is not one of the presets
function selectValue(sel, value, label) {
  if (![...sel.options].some((o) => o.value === String(value))) sel.add(new Option(label, value));
  sel.value = String(value);
}
function showCustomRefresh() {
  const custom = $('#selRefresh').value === 'custom';
  $('#customRefreshRow').style.display = custom ? '' : 'none';
  $('#formSettings').autoRefreshSeconds.disabled = !custom; // a hidden invalid value must not block Save
}
$('#selRefresh').addEventListener('change', showCustomRefresh);

function openSettings() {
  const f = $('#formSettings');
  const secs = Number(config.autoRefreshSeconds) || 0;
  const preset = [...f.refreshPreset.options].some((o) => o.value === String(secs));
  f.refreshPreset.value = preset ? String(secs) : 'custom';
  f.autoRefreshSeconds.value = secs || 60;
  showCustomRefresh();
  f.columnWidth.value = config.columnWidth;
  f.zoom.value = config.zoom;
  f.keywords.value = (config.keywords || []).join(', ');
  f.notifyOnKeyword.checked = !!config.notifyOnKeyword;
  f.muteWords.value = (config.muteWords || []).join(', ');
  f.xToken.value = '';
  const xSecs = config.xMinIntervalSeconds ?? 3600;
  selectValue(f.xMinIntervalSeconds, xSecs, `${xSecs} seconds`);
  f.xPostsPerFetch.value = config.xPostsPerFetch ?? 5;
  f.xMonthlyBudgetUSD.value = config.xMonthlyBudgetUSD ?? 5;
  showXStatus();
  $('#dlgSettings').showModal();
}

async function showXStatus() {
  const s = await window.api.xStatus();
  const u = s.usage;
  $('#xStatus').textContent = (s.hasToken ? '✔ Token saved (encrypted on this PC).' : '✖ No token saved yet.') +
    ` This month (${u.month}, estimate): ${u.postReads.toLocaleString('en-IN')} post reads + ${u.userReads} account lookups ≈ $${u.costUSD.toFixed(2)}. Today ≈ $${(u.dayUSD || 0).toFixed(2)}`;
  $('#btnForgetToken').style.display = s.hasToken ? '' : 'none';
}
$('#btnForgetToken').onclick = async () => {
  if (!confirm('Remove the saved X API token from this PC?')) return;
  await window.api.setXToken('');
  showXStatus();
};
$('#dlgSettings').addEventListener('close', async () => {
  const rv = $('#dlgSettings').returnValue;
  if (rv === 'reset') {
    if (confirm('Reset all columns and settings to the defaults?')) { config = await window.api.resetConfig(); render(); }
    return;
  }
  if (rv !== 'ok') return;
  const f = $('#formSettings');
  const widthChanged = Number(f.columnWidth.value) !== config.columnWidth;
  config.autoRefreshSeconds = f.refreshPreset.value === 'custom'
    ? Math.max(15, Number(f.autoRefreshSeconds.value) || 60)
    : Number(f.refreshPreset.value);
  config.columnWidth = Math.min(900, Math.max(280, Number(f.columnWidth.value) || 420));
  config.zoom = Math.min(1.5, Math.max(0.5, Number(f.zoom.value) || 1));
  config.keywords = f.keywords.value.split(',').map((s) => s.trim()).filter(Boolean);
  config.notifyOnKeyword = f.notifyOnKeyword.checked;
  config.muteWords = f.muteWords.value.split(',').map((s) => s.trim()).filter(Boolean);
  config.xMinIntervalSeconds = Math.max(15, Number(f.xMinIntervalSeconds.value) || 3600);
  config.xPostsPerFetch = Math.min(100, Math.max(5, Math.round(Number(f.xPostsPerFetch.value)) || 5));
  config.xMonthlyBudgetUSD = Math.max(0, Number(f.xMonthlyBudgetUSD.value) || 0);
  await save();
  if (f.xToken.value.trim()) {
    try { await window.api.setXToken(f.xToken.value.trim()); } catch (err) { alert(`Could not save the X token: ${err.message || err}`); }
    f.xToken.value = '';
  }
  if (widthChanged) document.documentElement.style.setProperty('--col-w', `${config.columnWidth}px`);
  for (const { impl } of instances.values()) impl.applyZoom();
  scheduleRefresh();
  for (const c of config.columns) if (c.type === 'rss' || c.type === 'news') instances.get(c.id)?.impl.refresh();
});

// ---------- top bar ----------
$('#btnRefreshAll').onclick = refreshAll;
$('#btnLayout').onclick = () => { config.singleFeed = !singleFeedColumn(); save(); render(); };
$('#btnAdd').onclick = () => openColumnDialog();
$('#btnSettings').onclick = openSettings;
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'r') { e.preventDefault(); refreshAll(); }
});
setInterval(() => {
  $('#clock').textContent = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
}, 1000);

// ---------- start ----------
(async () => {
  config = await window.api.getConfig();
  config.columns = config.columns.map((c) => window.inferSource({ ...c, url: cleanUrl(c.url) }));
  render();
})();
