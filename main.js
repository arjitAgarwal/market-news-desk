// Market News Desk - main process
const { app, BrowserWindow, ipcMain, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { XMLParser } = require('fast-xml-parser');

const DEFAULT_CONFIG = require('./default-config.json');
const PARTITION = 'persist:newsdesk'; // shared, persistent session: log in to X once
// Plain Chrome user agent (some sites serve degraded pages to "Electron" UAs)
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const configPath = () => path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return { ...DEFAULT_CONFIG, ...saved };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  }
}

function saveConfig(cfg) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2), 'utf8');
}

const isHttp = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 950,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b0e14',
    title: 'Market News Desk',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

// Security + link handling for every embedded page
app.on('web-contents-created', (_e, contents) => {
  // Lock down <webview> tags created by the renderer
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    if (!/^https:\/\//i.test(params.src || '')) event.preventDefault();
  });

  if (contents.getType() === 'webview') {
    // Links that try to open a new window go to the user's default browser
    contents.setWindowOpenHandler(({ url }) => {
      if (isHttp(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
  }
});

// ---------- IPC ----------
ipcMain.handle('config:get', () => loadConfig());
ipcMain.handle('config:save', (_e, cfg) => {
  saveConfig(cfg);
  return true;
});
ipcMain.handle('config:reset', () => {
  try { fs.unlinkSync(configPath()); } catch {}
  return loadConfig();
});
ipcMain.handle('open:external', (_e, url) => {
  if (isHttp(url)) shell.openExternal(url);
});

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
const text = (v) => (v == null ? '' : typeof v === 'object' ? v['#text'] ?? '' : String(v));
const stripHtml = (s) => text(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

ipcMain.handle('rss:fetch', async (_e, url) => {
  if (!isHttp(url)) throw new Error('Invalid feed URL');
  const res = await fetch(url, { headers: { 'User-Agent': CHROME_UA, Accept: 'application/rss+xml, application/xml, text/xml, */*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const doc = xml.parse(await res.text());

  // RSS 2.0
  let items = doc?.rss?.channel?.item;
  if (items) {
    items = [].concat(items).map((it) => ({
      title: stripHtml(it.title),
      link: text(it.link),
      date: text(it.pubDate) || text(it['dc:date']),
      summary: stripHtml(it.description).slice(0, 280),
    }));
  } else {
    // Atom
    const entries = [].concat(doc?.feed?.entry || []);
    items = entries.map((en) => {
      const links = [].concat(en.link || []);
      const alt = links.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') || links[0] || {};
      return {
        title: stripHtml(en.title),
        link: alt['@_href'] || '',
        date: text(en.updated) || text(en.published),
        summary: stripHtml(en.summary || en.content).slice(0, 280),
      };
    });
  }
  return items.filter((i) => i.title);
});

// ---------- App lifecycle ----------
app.whenReady().then(() => {
  session.fromPartition(PARTITION).setUserAgent(CHROME_UA);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
