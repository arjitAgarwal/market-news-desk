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
};

// ---------- board rendering ----------
function buildColumn(col, index) {
  const el = document.createElement('section');
  el.className = 'column';
  el.style.setProperty('--c', col.color || '#2962ff');
  el.innerHTML = `
    <div class="loading"></div>
    <div class="col-head">
      <span class="badge">${esc(window.sourceById(col.source).badge)}</span>
      <div class="col-title" title="${esc(col.url)}">${esc(col.title)}</div>
      <span class="col-meta"></span>
      <button data-a="left" title="Move left">◀</button>
      <button data-a="right" title="Move right">▶</button>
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
  const type = COLUMN_TYPES[col.type] || COLUMN_TYPES.web;
  const impl = type.create(col, body, ctx);

  el.querySelector('.col-head').addEventListener('click', (e) => {
    const a = e.target.dataset?.a; if (!a) return;
    if (a === 'refresh') impl.refresh();
    else if (a === 'home') impl.home();
    else if (a === 'open') window.api.openExternal(impl.currentUrl());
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

function render() {
  for (const { impl } of instances.values()) impl.destroy();
  instances.clear();
  const board = $('#board');
  board.innerHTML = '';
  document.documentElement.style.setProperty('--col-w', `${config.columnWidth || 420}px`);
  config.columns.forEach((c, i) => board.appendChild(buildColumn(c, i)));
  scheduleRefresh();
}

function refreshAll() {
  for (const { impl } of instances.values()) impl.refresh();
  setStatus('Refreshed ' + new Date().toLocaleTimeString('en-IN'));
}

// Auto-refresh skips the column under the mouse so it never interrupts reading
function scheduleRefresh() {
  clearInterval(refreshTimer);
  const secs = Number(config.autoRefreshSeconds) || 0;
  if (secs <= 0) return;
  refreshTimer = setInterval(() => {
    for (const { el, impl } of instances.values()) if (!el.matches(':hover')) impl.refresh();
  }, secs * 1000);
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
  // URLs, feed links and search phrases are single entries; handles may be comma-separated
  if (['rss', 'website', 'googlenews'].includes(src.id) || /^https?:/i.test(raw.trim())) return [raw.trim()];
  return raw.split(',').map((h) => h.trim()).filter(Boolean);
};

function updateColumnPreview() {
  const f = fCol();
  const src = window.sourceById(f.source.value);
  $('#handleLabel').textContent = src.field.label;
  f.handle.placeholder = src.field.placeholder;
  $('#multiHint').style.display = editing ? 'none' : '';
  const hs = handlesFromInput();
  const h = hs[0] ?? '';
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
  const d = window.detectSource(f.handle.value);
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
  const list = handles.length ? handles : [''];
  const cols = list.map((h) => ({
    source: src.id, handle: h, type: src.type, url: cleanUrl(src.build(h)),
    title: (list.length === 1 && f.title.value.trim()) || src.title(h), color: f.color.value,
  }));
  const bad = cols.find((c) => !/^https:\/\//i.test(c.url));
  if (bad) { e.preventDefault(); $('#colError').textContent = `"${bad.url}" is not a valid https:// link.`; return; }
  if (editing) Object.assign(editing, cols[0]);
  else cols.forEach((c, i) => config.columns.push({ id: 'c' + Date.now().toString(36) + i, ...c }));
  save(); render();
  if (!editing) setTimeout(() => { $('#board').scrollLeft = $('#board').scrollWidth; }, 50);
});

function openSettings() {
  const f = $('#formSettings');
  f.autoRefreshSeconds.value = config.autoRefreshSeconds;
  f.columnWidth.value = config.columnWidth;
  f.zoom.value = config.zoom;
  f.keywords.value = (config.keywords || []).join(', ');
  f.notifyOnKeyword.checked = !!config.notifyOnKeyword;
  $('#dlgSettings').showModal();
}
$('#dlgSettings').addEventListener('close', async () => {
  const rv = $('#dlgSettings').returnValue;
  if (rv === 'reset') {
    if (confirm('Reset all columns and settings to the defaults?')) { config = await window.api.resetConfig(); render(); }
    return;
  }
  if (rv !== 'ok') return;
  const f = $('#formSettings');
  const widthChanged = Number(f.columnWidth.value) !== config.columnWidth;
  config.autoRefreshSeconds = Math.max(0, Number(f.autoRefreshSeconds.value) || 0);
  config.columnWidth = Math.min(900, Math.max(280, Number(f.columnWidth.value) || 420));
  config.zoom = Math.min(1.5, Math.max(0.5, Number(f.zoom.value) || 1));
  config.keywords = f.keywords.value.split(',').map((s) => s.trim()).filter(Boolean);
  config.notifyOnKeyword = f.notifyOnKeyword.checked;
  save();
  if (widthChanged) document.documentElement.style.setProperty('--col-w', `${config.columnWidth}px`);
  for (const { impl } of instances.values()) impl.applyZoom();
  scheduleRefresh();
  for (const c of config.columns) if (c.type === 'rss') instances.get(c.id)?.impl.refresh();
});

// ---------- top bar ----------
$('#btnRefreshAll').onclick = refreshAll;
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
