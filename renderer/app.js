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

// ---------- news language ----------
// Filtering, keywords and duplicate merging always use the original text; Hindi is display only.
const hindi = new Map(); // original text -> Hindi
const newsText = (it) => (config.newsLanguage === 'hi' && hindi.get(it.text)) || it.text;
// Returns an error message, or '' when everything is translated
async function loadHindi(items) {
  if (config.newsLanguage !== 'hi') return '';
  const texts = [...new Set(items.map((it) => it.text))].filter((t) => !hindi.has(t));
  if (!texts.length) return '';
  try {
    const res = await window.api.toHindi(texts);
    texts.forEach((t, i) => { if (res.texts[i]) hindi.set(t, res.texts[i]); });
    for (const k of hindi.keys()) { if (hindi.size <= 5000) break; hindi.delete(k); }
    return res.error;
  } catch (err) {
    return `Hindi translation failed: ${err.message || err}`;
  }
}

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
      const kindColor = { x: '#e7e9ea', telegram: '#29b6f6', rss: '#fb8c00', exchange: '#ba68c8' };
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
          window.SourcesView.update(res.sources);
          const opts = { mode: col.filter || 'news', keywords: config.keywords, muteWords: config.muteWords };
          const kept = [];
          const hidden = [];
          for (const it of res.items) {
            if (col.accept && !col.accept(it)) continue; // e.g. only news about falling stocks
            const c = window.NewsFilter.classify(it, opts);
            (c.keep ? kept : hidden).push(c.keep ? it : { ...it, reason: c.reason });
          }
          const shown = window.NewsFilter.dedupe(kept).slice(0, 300);
          hidden.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

          // New-item flash + keyword notifications (never on the first load)
          const re = kwRegex();
          const firstLoad = seen === null;
          const alerts = [];
          for (const it of shown) {
            it.isNew = !firstLoad && !seen.has(it.id);
            if (it.isNew && re && col.notify !== false && config.notifyOnKeyword && alerts.length < 3 && new RegExp(re.source, 'i').test(it.text)) {
              alerts.push(it);
            }
          }
          seen = new Set([...shown.map((i) => i.id), ...(seen || [])].slice(0, 2000));
          const mine = view = { shown, hidden: hidden.slice(0, 150), errors: res.errors };
          if (firstLoad) draw(); // show something at once; Hindi follows
          const problem = await loadHindi(shown);
          if (problem) mine.errors = [...mine.errors, { source: 'हिन्दी', message: problem }];
          draw();
          for (const it of alerts) {
            new Notification(`${col.title} · ${it.source}`, { body: newsText(it).slice(0, 200) }).onclick = () => it.link && window.api.openExternal(it.link);
          }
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
          `<span class="when">${esc(timeAgo(it.date))}</span>${window.ImpactView.button}</div>` +
          `<div class="t">${highlight(newsText(it), re).replace(/\n/g, '<br>')}</div>${config.stockTags === false || it.isHidden ? '' : window.StockTags.html(it)}<div class="impact"></div>`;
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
          div.title = [newsText(it) !== it.text && it.text, it.link].filter(Boolean).join('\n\n');
          div.onclick = () => it.link && window.api.openExternal(it.link);
          window.ImpactView.attach(div, it);
          frag.appendChild(div);
        }
        if (showHidden && view.hidden.length) {
          const n = document.createElement('div');
          n.className = 'empty';
          n.textContent = `Showing ${view.hidden.length} filtered-out posts (dimmed). Click 👁 to hide them.`;
          frag.prepend(n);
        }
        if (!feed.offsetParent) { feed.replaceChildren(frag); return; } // tab not on screen: the browser keeps the scroll position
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
        items: () => view?.shown || [],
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

// ---------- tabs ----------
// The News feed always keeps running (for alerts); other tabs load when first opened
// and refresh only while they are on screen.
const TABS = {
  feed: { el: '#board' },
  market: { el: '#viewMarket', view: () => window.MarketView },
  momentum: { el: '#viewMomentum', view: () => window.MomentumView },
  ai: { el: '#viewAI', view: () => window.AIView },
  sources: { el: '#viewSources', view: () => window.SourcesView }, // no tab button: opened from Settings
};
let activeTab = 'feed';
function showTab(id) {
  activeTab = id;
  for (const [k, t] of Object.entries(TABS)) {
    $(t.el).hidden = k !== id;
    $(`#tabs [data-tab="${k}"]`)?.classList.toggle('on', k === id);
  }
  const t = TABS[id];
  if (!t.view) return;
  if (!t.ready) { t.ready = true; t.at = Date.now(); t.view().init($(t.el)); }
  else if (id === 'sources' || Date.now() - t.at > 60000) refreshTab();
}
function refreshTab() {
  const t = TABS[activeTab];
  if (t.view && t.ready) { t.at = Date.now(); t.view().refresh(); }
}
$('#tabs').addEventListener('click', (e) => { if (e.target.dataset.tab) showTab(e.target.dataset.tab); });

function refreshAll() {
  refreshTab();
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
    refreshTab();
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
  const name = { x: '𝕏 X API', telegram: 'TG', rss: 'RSS', exchange: '🏛' };
  const { parsed } = readInput();
  $('#urlPreview').textContent = parsed.map((s) => `${name[s.kind]}  ${s.label}`).join('\n') || '—';
  $('#colError').textContent = '';
}

let presetText = ''; // text put in the box by the chosen source, removed again if another one is chosen
$('#selSource').addEventListener('change', () => {
  const box = fCol().handle;
  if (!box.value.trim() || box.value === presetText) box.value = currentSource().preset || '';
  presetText = currentSource().preset || '';
  updateColumnPreview();
});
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

// AI settings: one set of fields, switched by provider; edits are kept until Save / Cancel
let aiDraft = {}; // provider -> { key, model }
let aiList = [];
const aiFields = () => { const f = $('#formSettings'); return { sel: f.aiProvider, key: f.aiKey, model: f.aiModel }; };
function showAiProvider() {
  const { sel, key, model } = aiFields();
  const p = aiList.find((x) => x.id === sel.value);
  sel.dataset.shown = p.id;
  key.value = aiDraft[p.id]?.key || '';
  model.value = aiDraft[p.id]?.model ?? config.ai?.models?.[p.id] ?? '';
  model.placeholder = `${p.defaultModel} (default)`;
  $('#aiModels').replaceChildren();
  $('#aiStatus').textContent = p.hasKey ? '✔ Key saved (encrypted on this PC).' : '✖ No key saved yet.';
  $('#aiKeyHint').textContent = {
    gemini: 'Free key: aistudio.google.com → Get API key. The default model has a free tier with daily limits; Google may use free-tier content to improve its products.',
    openai: 'Key: platform.openai.com → API keys. Paid separately from a ChatGPT Plus subscription.',
    claude: 'Key: platform.claude.com → API keys. Paid separately from a Claude Pro subscription.',
  }[p.id];
  $('#btnForgetAiKey').style.display = p.hasKey ? '' : 'none';
}
function keepAiDraft() {
  const { sel, key, model } = aiFields();
  if (sel.dataset.shown) aiDraft[sel.dataset.shown] = { key: key.value, model: model.value };
}
async function loadAiSettings() {
  aiDraft = {};
  aiList = await window.api.aiStatus();
  const { sel } = aiFields();
  sel.replaceChildren(...aiList.map((p) => new Option(p.label, p.id)));
  sel.value = config.ai?.provider || 'gemini';
  showAiProvider();
}
$('#formSettings').aiProvider.addEventListener('change', () => { keepAiDraft(); showAiProvider(); });
$('#btnForgetAiKey').onclick = async () => {
  const id = aiFields().sel.value;
  if (!confirm('Remove this saved API key from this PC?')) return;
  await window.api.setAiKey(id, '');
  aiList = await window.api.aiStatus();
  keepAiDraft(); showAiProvider();
  if (TABS.ai.ready) window.AIView.onSettings();
};
$('#btnAiModels').onclick = async () => {
  const { sel, key } = aiFields();
  const id = sel.value;
  const st = $('#aiStatus');
  st.textContent = 'Checking…';
  try {
    if (key.value.trim()) { await window.api.setAiKey(id, key.value.trim()); key.value = ''; aiList = await window.api.aiStatus(); }
    const list = await window.api.aiModels(id);
    if (sel.value !== id) return;
    keepAiDraft(); showAiProvider();
    $('#aiModels').replaceChildren(...list.map((m) => new Option(m, m)));
    st.textContent = `✔ Key works. ${list.length} models available: clear the model box to see the list.`;
  } catch (err) {
    st.textContent = `✖ ${String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`;
  }
};

async function openSettings(toAi = false) {
  await loadAiSettings();
  const f = $('#formSettings');
  const secs = Number(config.autoRefreshSeconds) || 0;
  const preset = [...f.refreshPreset.options].some((o) => o.value === String(secs));
  f.refreshPreset.value = preset ? String(secs) : 'custom';
  f.autoRefreshSeconds.value = secs || 60;
  showCustomRefresh();
  $('#topicsStatus').textContent = '';
  f.stockTags.checked = config.stockTags !== false;
  f.newsLanguage.value = config.newsLanguage || 'original';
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
  if (toAi === true) { $('#aiSettings').scrollIntoView(); f.aiKey.focus(); }
}

async function showXStatus() {
  const s = await window.api.xStatus();
  const u = s.usage;
  $('#xStatus').textContent = (s.hasToken ? '✔ Token saved (encrypted on this PC).' : '✖ No token saved yet.') +
    ` This month (${u.month}, estimate): ${u.postReads.toLocaleString('en-IN')} post reads + ${u.userReads} account lookups ≈ $${u.costUSD.toFixed(2)}. Today ≈ $${(u.dayUSD || 0).toFixed(2)}`;
  $('#btnForgetToken').style.display = s.hasToken ? '' : 'none';
}
$('#btnSources').onclick = () => { $('#dlgSettings').close('cancel'); showTab('sources'); };
$('#btnAllSources').onclick = () => { $('#dlgColumn').close('cancel'); showTab('sources'); };
$('#btnResetTopics').onclick = async () => {
  if (!confirm('Bring back the original Market News topics and remove the ones you added?')) return;
  config.marketTopics = [];
  config.hiddenTopics = [];
  await save();
  if (TABS.market.ready) window.MarketView.refresh();
  $('#topicsStatus').textContent = '✔ Original topics restored.';
};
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
  config.newsLanguage = f.newsLanguage.value;
  config.stockTags = f.stockTags.checked;
  config.keywords = f.keywords.value.split(',').map((s) => s.trim()).filter(Boolean);
  config.notifyOnKeyword = f.notifyOnKeyword.checked;
  config.muteWords = f.muteWords.value.split(',').map((s) => s.trim()).filter(Boolean);
  config.xMinIntervalSeconds = Math.max(15, Number(f.xMinIntervalSeconds.value) || 3600);
  config.xPostsPerFetch = Math.min(100, Math.max(5, Math.round(Number(f.xPostsPerFetch.value)) || 5));
  config.xMonthlyBudgetUSD = Math.max(0, Number(f.xMonthlyBudgetUSD.value) || 0);
  keepAiDraft();
  const models = { ...config.ai?.models };
  for (const [id, d] of Object.entries(aiDraft)) { if (d.model.trim()) models[id] = d.model.trim(); else delete models[id]; }
  config.ai = { provider: f.aiProvider.value, models };
  await save();
  for (const [id, d] of Object.entries(aiDraft)) {
    if (!d.key.trim()) continue;
    try { await window.api.setAiKey(id, d.key.trim()); } catch (err) { alert(`Could not save the AI key: ${err.message || err}`); }
  }
  f.aiKey.value = ''; aiDraft = {};
  if (TABS.ai.ready) window.AIView.onSettings();
  if (f.xToken.value.trim()) {
    try { await window.api.setXToken(f.xToken.value.trim()); } catch (err) { alert(`Could not save the X token: ${err.message || err}`); }
    f.xToken.value = '';
  }
  scheduleRefresh();
  for (const { impl } of instances.values()) impl.refresh();
  for (const t of Object.values(TABS)) t.at = 0; // other tabs pick up the changes when next shown
  refreshTab();
});

// ---------- top bar ----------
$('#btnRefreshAll').onclick = refreshAll;
$('#btnAdd').onclick = () => openColumnDialog();
$('#btnSettings').onclick = () => openSettings();
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'r') { e.preventDefault(); refreshAll(); }
  if (e.ctrlKey && /^[1-4]$/.test(e.key) && !document.querySelector('dialog[open]')) { e.preventDefault(); showTab(Object.keys(TABS)[e.key - 1]); }
});
setInterval(() => {
  $('#clock').textContent = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
}, 1000);

// ---------- start ----------
(async () => {
  config = await window.api.getConfig();
  render();
  showTab('feed');
})();
