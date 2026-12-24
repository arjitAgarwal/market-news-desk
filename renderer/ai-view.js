// "Ask AI" tab: chat with ChatGPT, Gemini or Claude. Keys stay in the main process.
(function () {
  let root, log, input, sendBtn, sel;
  let history = []; // [{ role, content }] without the news snapshot
  let current = null; // { id } while an answer is streaming

  const cleanError = (err) => String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // Small, safe subset of Markdown: everything is escaped first
  function markdown(s) {
    const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    return s.split('\n').map((l) => {
      const h = l.match(/^#{1,4}\s+(.*)/); if (h) return `<div class="ai-h">${inline(h[1])}</div>`;
      const b = l.match(/^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)/);
      if (b) return `<div class="ai-li" style="margin-left:${8 + Math.min(b[1].length, 8) * 6}px">${b[2] ? `${b[2]}.` : '•'} ${inline(b[3])}</div>`;
      return l.trim() ? `<div>${inline(l)}</div>` : '<div class="ai-gap"></div>';
    }).join('');
  }

  // Latest headlines, sent along with a question
  function snapshot() {
    const items = ([...instances.values()][0]?.impl.items?.() || []).slice(0, 100);
    const lines = [`Time: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`, '', 'Latest headlines:'];
    for (const it of items) lines.push(`- [${it.source}, ${timeAgo(it.date)}] ${it.text.replace(/\s+/g, ' ').slice(0, 220)}`);
    return lines.join('\n');
  }

  function bubble(role, html) {
    root.querySelector('.ai-empty')?.remove();
    const el = document.createElement('div');
    el.className = `msg ${role}`;
    el.innerHTML = html;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  async function refreshProviders() {
    const list = await window.api.aiStatus();
    sel.replaceChildren(...list.map((p) => new Option(p.hasKey ? `${p.label} · ${config.ai?.models?.[p.id] || p.defaultModel}` : `${p.label} (no key)`, p.id)));
    sel.value = config.ai?.provider || 'gemini';
    root.querySelector('.ai-setup').style.display = list.find((p) => p.id === sel.value)?.hasKey ? 'none' : '';
  }

  async function send() {
    if (current) { window.api.aiStop(current.id); return; }
    const q = input.value.trim();
    if (!q) return;
    const me = current = { id: `${Date.now()}` };
    input.value = '';
    sendBtn.textContent = 'Stop';
    bubble('user', esc(q).replace(/\n/g, '<br>'));
    const el = bubble('assistant', '<span class="ai-wait">Thinking…</span>');
    let text = '';
    const off = window.api.onAiText((m) => {
      if (m.id !== me.id) return;
      text += m.text;
      const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
      el.innerHTML = markdown(text);
      if (atEnd) log.scrollTop = log.scrollHeight;
    });
    let note = '';
    try {
      const context = root.querySelector('.ai-context input').checked ? snapshot() : '';
      const content = context ? `<app_snapshot>\n${context}\n</app_snapshot>\n\nQuestion: ${q}` : q;
      const provider = sel.value;
      const res = await window.api.aiAsk({ id: me.id, provider, model: config.ai?.models?.[provider], messages: [...history.slice(-12), { role: 'user', content }] });
      note = res.note;
    } catch (err) {
      note = cleanError(err);
    }
    off();
    el.innerHTML = markdown(text) + (note ? `<div class="ai-note">${esc(note)}</div>` : '');
    if (me === current) {
      if (text) history.push({ role: 'user', content: q }, { role: 'assistant', content: text });
      current = null;
      sendBtn.textContent = 'Ask';
      if (!text && !input.value) input.value = q; // nothing came back: let the user retry
    }
    log.scrollTop = log.scrollHeight;
  }

  window.AIView = {
    init(el) {
      root = el;
      root.innerHTML = `
        <section class="column" style="--c:#ab47bc">
          <div class="toolbar"><select title="AI provider"></select>
            <label class="ai-context"><input type="checkbox" checked /> Include my latest news</label>
            <span class="spacer"></span><button class="ai-new">New chat</button></div>
          <div class="ai-log"><div class="ai-empty">Ask anything about the market, for example:
            <button>What is moving the market today?</button><button>Summarise the most important news in 5 points</button>
            <button>Which stocks are falling today, and why?</button></div></div>
          <div class="ai-setup">No API key saved for this provider. <button>Add key in Settings</button></div>
          <form class="ai-form"><textarea rows="2" placeholder="Ask a question… (Enter to send, Shift+Enter for a new line)"></textarea><button class="primary">Ask</button></form>
          <p class="hint">AI can be wrong. Check facts before trading; this is not investment advice.</p></section>`;
      log = root.querySelector('.ai-log');
      input = root.querySelector('textarea');
      sendBtn = root.querySelector('.ai-form button');
      sel = root.querySelector('select');
      const empty = root.querySelector('.ai-empty').cloneNode(true);
      const examples = (box) => { for (const b of box.querySelectorAll('button')) b.onclick = () => { input.value = b.textContent; send(); }; };
      examples(root.querySelector('.ai-empty'));
      sel.onchange = () => { config.ai = { ...config.ai, provider: sel.value }; save(); refreshProviders(); };
      root.querySelector('.ai-setup button').onclick = () => openSettings(true);
      root.querySelector('.ai-new').onclick = () => {
        if (current) window.api.aiStop(current.id);
        current = null; history = []; sendBtn.textContent = 'Ask';
        const box = empty.cloneNode(true);
        log.replaceChildren(box); examples(box);
      };
      root.querySelector('.ai-form').addEventListener('submit', (e) => { e.preventDefault(); send(); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!current) send(); }
      });
      refreshProviders();
    },
    refresh: () => {},
    onSettings: refreshProviders,
  };
})();
