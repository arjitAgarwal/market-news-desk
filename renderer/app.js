// Market News Desk - UI
// ----------------------------------------------------------------------------
// Each column has a "type". Types live in the COLUMN_TYPES registry below, so a
// new feature (X API feed, alerts panel, watchlist, charts...) is added by
// writing one new entry: { create(col, body, ctx) -> { refresh(), destroy() } }.
// ----------------------------------------------------------------------------

let config = null;
const instances = new Map(); // column id -> { el, impl }
let refreshTimer = null;
let nextRefreshAt = 0;
let lastRefreshAt = 0;

// ---------- helpers ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
          ctx.meta(`${shown.length} news · ${hidden.length} filtered${res.noToken ? ' · X off (no token)' : ''} · ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}`);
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
        destroy: () => feed.remove(),
        actions: { hidden: () => { showHidden = !showHidden; draw(); } },
      };
    },
  },
};

// ---------- board rendering ----------
function buildColumn(col, index) {
  const type = COLUMN_TYPES[col.type] || COLUMN_TYPES.news;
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
      ${extra}
      <button data-a="refresh" title="Reload">⟳</button>
      <button data-a="edit" title="Edit or remove sources">✎</button>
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
    else if (a === 'edit') openColumnDialog(col);
  });

  instances.set(col.id, { el, impl });
  return el;
}

function render() {
  for (const { impl } of instances.values()) impl.destroy();
  instances.clear();
  const board = $('#board');
  board.innerHTML = '';
  config.columns.forEach((c, i) => board.appendChild(buildColumn(c, i)));
  scheduleRefresh();
}

function refreshAll() {
  for (const { impl } of instances.values()) impl.refresh();
  setStatus('Refreshed ' + new Date().toLocaleTimeString('en-IN'));
}

// The feed keeps its scroll position, so refreshing never interrupts reading
function scheduleRefresh() {
  clearInterval(refreshTimer);
  const secs = Number(config.autoRefreshSeconds) || 0;
  nextRefreshAt = secs > 0 ? Date.now() + secs * 1000 : 0;
  showRefreshTimes();
  if (secs <= 0) return;
  refreshTimer = setInterval(() => {
    nextRefreshAt = Date.now() + secs * 1000;
    showRefreshTimes();
    for (const { impl } of instances.values()) impl.refresh();
  }, secs * 1000);
}

function showRefreshTimes() {
  const t = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour12: false });
  $('#refreshInfo').textContent = [
    lastRefreshAt ? `Updated ${t(lastRefreshAt)}` : '',
    nextRefreshAt ? `next ${t(nextRefreshAt)}` : 'auto-refresh off',
  ].filter(Boolean).join(' · ');
}

// ---------- add source (into the feed) / edit feed dialog ----------
let editing = null; // the feed column when editing its whole list; null when adding a source
const fCol = () => $('#formColumn');
const feedColumn = () => config.columns.find((c) => c.type === 'news');
const sourceKey = (s) => `${s.kind}:${s.kind === 'rss' ? s.id : s.id.toLowerCase()}`;

for (const s of window.SOURCES) {
  if (!s.news) $('#selSource').add(new Option(`${s.badge}  ${s.label}`, s.id));
}

const currentSource = () => (editing ? window.sourceById('news') : window.sourceById(fCol().source.value));

// What the input adds to the feed: { entries: text for the list, parsed: sources }
function readInput() {
  const src = currentSource();
  const raw = fCol().handle.value.trim();
  if (!raw) return { entries: [], parsed: [] };
  const handles = src.single || src.news ? [raw] : raw.split(',').map((h) => h.trim()).filter(Boolean);
  const entries = src.news ? handles : handles.map((h) => (/^https?:/i.test(h) ? h : (src.entry || src.build)(h)));
  return { entries, parsed: window.parseNewsSources(entries.join(', ')) };
}

function updateColumnPreview() {
  const src = currentSource();
  $('#handleLabel').textContent = src.field.label;
  fCol().handle.placeholder = src.field.placeholder;
  $('#multiHint').style.display = src.news || src.single ? 'none' : '';
  const name = { x: '𝕏 X API', telegram: 'TG', rss: 'RSS' };
  const { parsed } = readInput();
  $('#urlPreview').textContent = parsed.map((s) => `${name[s.kind]}  ${s.label}`).join('\n') || '—';
  $('#colError').textContent = '';
}

$('#selSource').addEventListener('change', updateColumnPreview);
$('#inpHandle').addEventListener('input', () => {
  // Pasted a full link? Switch to the matching source automatically.
  const f = fCol();
  const d = editing ? null : window.detectSource(f.handle.value);
  if (d) {
    f.source.value = d.source.id;
    if (d.source.id !== 'rss') f.handle.value = d.handle;
  }
  updateColumnPreview();
});

function openColumnDialog(col = null) {
  editing = col;
  const f = fCol();
  $('#dlgColumnTitle').textContent = col ? 'Edit News feed' : 'Add a source to the News feed';
  for (const el of f.querySelectorAll('.add-only')) el.style.display = col ? 'none' : '';
  for (const el of f.querySelectorAll('.edit-only')) el.style.display = col ? '' : 'none';
  f.source.value = 'telegram';
  f.handle.value = col?.handle ?? '';
  f.title.value = col?.title || '';
  f.color.value = col?.color || '#ffd54f';
  f.filter.value = col?.filter || 'news';
  updateColumnPreview();
  $('#dlgColumn').showModal();
  f.handle.focus();
}

$('#formColumn').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault(); // closed below, once the input is accepted
  const f = fCol();
  const fail = (msg) => { $('#colError').textContent = msg; };
  const { entries, parsed } = readInput();
  if (!parsed.length) { fail('No source recognised. Check the name or link.'); return; }

  if (editing) {
    Object.assign(editing, { handle: f.handle.value.trim(), title: f.title.value.trim() || 'News feed', color: f.color.value, filter: f.filter.value });
    $('#dlgColumn').close();
    save(); render();
    return;
  }

  if (parsed.length !== entries.length) { fail('One of these names is not valid, or is entered twice.'); return; }
  const col = feedColumn();
  const have = new Set(window.parseNewsSources(col.handle).map(sourceKey));
  const fresh = entries.filter((_, i) => !have.has(sourceKey(parsed[i])));
  const freshParsed = parsed.filter((s) => !have.has(sourceKey(s)));
  if (!fresh.length) { fail('Already in your News feed.'); return; }

  // Read each free source once before adding it. X is not test-read because posts cost money.
  const btn = e.submitter;
  btn.disabled = true;
  fail('');
  $('#urlPreview').textContent = 'Checking…';
  let note = '';
  try {
    const free = freshParsed.filter((s) => s.kind !== 'x');
    if (free.length) {
      const res = await window.api.fetchNews(free);
      if (res.errors.length) {
        updateColumnPreview();
        fail(res.errors.map((x) => `Cannot read ${x.source}: ${x.message}`).join('\n'));
        return;
      }
      const opts = { mode: col.filter || 'news', keywords: config.keywords, muteWords: config.muteWords };
      const kept = res.items.filter((it) => window.NewsFilter.classify(it, opts).keep).length;
      note = `${kept} of ${res.items.length} posts pass the news filter`;
    }
    if (free.length < freshParsed.length && !(await window.api.xStatus()).hasToken) {
      note = [note, 'X posts appear after you add an X API token in Settings'].filter(Boolean).join('; ');
    }
  } catch (err) {
    updateColumnPreview();
    fail(`Could not check the source: ${err.message || err}`);
    return;
  } finally {
    btn.disabled = false;
  }
  if (!$('#dlgColumn').open) return; // cancelled while checking
  col.handle = [col.handle, ...fresh].filter(Boolean).join(', ');
  $('#dlgColumn').close();
  save(); render();
  setStatus(`Added ${freshParsed.map((s) => s.label).join(', ')}${note ? ` (${note})` : ''}`);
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
    if (confirm('Reset all sources and settings to the defaults?')) { config = await window.api.resetConfig(); render(); }
    return;
  }
  if (rv !== 'ok') return;
  const f = $('#formSettings');
  config.autoRefreshSeconds = f.refreshPreset.value === 'custom'
    ? Math.max(15, Number(f.autoRefreshSeconds.value) || 60)
    : Number(f.refreshPreset.value);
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
  scheduleRefresh();
  for (const { impl } of instances.values()) impl.refresh();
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
  render();
})();
