// Hindi translation of headlines, through Google Translate's free web endpoint (no key).
// The endpoint is unofficial, so callers must cope with a failure: untranslated texts come
// back as null together with an error message, and the UI then shows the original.
const URL_HI = 'https://translate.googleapis.com/translate_a/t?client=gtx&sl=auto&tl=hi&format=text';
const MAX_ITEMS = 100; // per request
const MAX_CHARS = 8000; // per request
const MAX_CACHE = 5000; // translations kept on disk
const PAUSE_MS = 60000; // after a failure

// Mostly Devanagari already: nothing to translate
function isHindi(s) {
  const hi = (s.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  return hi > latin;
}

function batches(texts) {
  const out = [];
  let chars = Infinity;
  for (const t of texts) {
    if (chars + t.length > MAX_CHARS || out[out.length - 1].length >= MAX_ITEMS) { out.push([]); chars = 0; }
    out[out.length - 1].push(t);
    chars += t.length;
  }
  return out;
}

async function requestHindi(texts) {
  const body = new URLSearchParams();
  for (const t of texts) body.append('q', t);
  const res = await fetch(URL_HI, { method: 'POST', body, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(res.status === 429 ? 'too many requests' : `HTTP ${res.status}`);
  const data = await res.json();
  const out = Array.isArray(data) ? data.map((d) => (Array.isArray(d) ? d[0] : d)) : [];
  if (out.length !== texts.length || out.some((t) => typeof t !== 'string')) throw new Error('unexpected reply');
  return out;
}

// load() -> [[original, hindi], ...]; store(entries) saves them
module.exports = function createTranslator({ load, store }) {
  let cache = null;
  let saveTimer = null;
  let pausedUntil = 0;
  let lastError = '';
  let queue = Promise.resolve();

  function flush() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    store([...cache]);
  }

  async function run(texts) {
    cache ||= new Map(load());
    const known = (t) => (isHindi(t) ? t : cache.get(t) ?? null);
    const missing = [...new Set(texts)].filter((t) => known(t) === null);
    let error = '';
    for (const batch of batches(missing)) {
      if (Date.now() < pausedUntil) { error = lastError; break; }
      try {
        const done = await requestHindi(batch);
        batch.forEach((t, i) => cache.set(t, done[i]));
        saveTimer ||= setTimeout(flush, 1000);
      } catch (err) {
        const why = err.name === 'TimeoutError' ? 'no answer' : err.message === 'fetch failed' ? 'no connection' : err.message;
        error = lastError = `Hindi translation unavailable (${why}), showing the original text`;
        pausedUntil = Date.now() + PAUSE_MS;
        break;
      }
    }
    const result = { texts: texts.map(known), error };
    // Reuse keeps an entry fresh; the ones unused for longest are dropped first
    for (const t of texts) if (cache.has(t)) { const v = cache.get(t); cache.delete(t); cache.set(t, v); }
    for (const k of cache.keys()) { if (cache.size <= MAX_CACHE) break; cache.delete(k); }
    return result;
  }

  return {
    // One call at a time, so feeds sharing headlines translate them only once
    toHindi(texts) {
      const job = queue.then(() => run(texts));
      queue = job.catch(() => {});
      return job;
    },
    flush,
  };
};
