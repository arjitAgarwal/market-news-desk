// "Impact" button on every news item: which stocks the news may help or hurt, judged by the
// AI provider chosen in Settings. Asked only on click, so it does not use up the AI quota.
(function () {
  const state = new Map(); // language + text -> { open, loading, data, error }; shared by all tabs
  const hindi = () => config.newsLanguage === 'hi';
  const keyOf = (it) => `${hindi() ? 'hi' : 'en'}|${it.text}`;

  function side(cls, title, list) {
    const rows = list.map((s) => `<li><b>${esc(s.stock)}</b>${s.symbol ? ` <code>${esc(s.symbol)}</code>` : ''}` +
      `${s.direct ? '' : ' <i>indirect</i>'}${s.why ? `: ${esc(s.why)}` : ''}</li>`).join('');
    return `<div class="impact-side ${cls}"><h5>${title}</h5>${rows ? `<ul>${rows}</ul>` : '<span class="none">No clear stock</span>'}</div>`;
  }
  function html(s) {
    if (s.loading) return '<span class="none">Checking which stocks this may affect…</span>';
    if (s.error) return `<span class="impact-error">${esc(s.error)}</span> ${/API key/.test(s.error) ? '<button class="impact-settings">Open Settings</button>' : ''}`;
    return `<div class="impact-sides">${side('up', '▲ Positive impact', s.data.positive)}${side('down', '▼ Negative impact', s.data.negative)}</div>` +
      `${s.data.note ? `<p>${esc(s.data.note)}</p>` : ''}<p class="none">AI estimate from the headline, not investment advice. It can be wrong.</p>`;
  }
  function paint(div) {
    const s = state.get(div.dataset.impact);
    const box = div.querySelector('.impact');
    box.innerHTML = s?.open ? html(s) : '';
    div.querySelector('.impact-btn').classList.toggle('on', !!s?.open);
    const settings = box.querySelector('.impact-settings');
    if (settings) settings.onclick = () => openSettings(true);
  }
  // The list may have been redrawn while waiting, and the same news can be on several tabs
  const paintAll = (key) => { for (const d of document.querySelectorAll('.news-item')) if (d.dataset.impact === key) paint(d); };

  async function toggle(it, key) {
    const s = state.get(key) || {};
    state.set(key, s);
    s.open = !s.open;
    if (s.open && !s.data && !s.loading) {
      s.loading = true; s.error = '';
      paintAll(key);
      try {
        s.data = await window.api.aiImpact({ text: it.text, summary: it.summary, source: it.source, date: it.date, hindi: key.startsWith('hi|') });
      } catch (err) {
        s.error = String(err.message || err).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
      }
      s.loading = false;
    }
    paintAll(key);
  }

  window.ImpactView = {
    button: '<button class="impact-btn" title="Which stocks may this news help or hurt? (uses your AI key)">± Impact</button>',
    attach(div, it) {
      const key = div.dataset.impact = keyOf(it);
      div.querySelector('.impact-btn').onclick = (e) => { e.stopPropagation(); toggle(it, key); };
      div.querySelector('.impact').onclick = (e) => e.stopPropagation(); // reading the answer must not open the news
      if (state.get(key)?.open) paint(div);
    },
  };
})();
