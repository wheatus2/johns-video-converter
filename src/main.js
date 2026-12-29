'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, powerSaveBlocker, Notification, Menu, session } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const { Engine, FORMATS, VIDEO_EXT, AUDIO_EXT } = require('./engine');

const TITLE = "John's Video Converter";
app.setName(TITLE);
app.setPath('userData', path.join(app.getPath('appData'), 'Johns Video Converter'));
app.setAppUserModelId('uk.co.nexulabs.johnsvideoconverter');
if (!app.requestSingleInstanceLock()) app.quit();

const bin = process.env.JVC_BIN || (app.isPackaged ? path.join(process.resourcesPath, 'bin') : null);
const engine = new Engine(bin);
const cfgFile = path.join(app.getPath('userData'), 'settings.json');
const defaultDir = path.join(app.getPath('videos') || os.homedir(), 'Converted Videos');
let cfg = { format: 'mp4', small: false, dir: defaultDir, beside: false };
try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')) }; } catch {}
if (!FORMATS[cfg.format]) cfg.format = 'mp4';
const save = () => { try { fs.mkdirSync(path.dirname(cfgFile), { recursive: true }); fs.writeFileSync(cfgFile, JSON.stringify(cfg)); } catch {} };

let win, busy = false, blocker = null; const infos = new Map(), outputs = new Set(), aborts = new Map();
const send = (c, d) => { if (win && !win.isDestroyed()) win.webContents.send(c, d); };

function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1120, height: 760, minWidth: 860, minHeight: 600, title: TITLE, backgroundColor: '#0c2431', show: false,
    icon: path.join(__dirname, 'ui', 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0c2431', symbolColor: '#dfe9ec', height: 48 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, nodeIntegration: false } });
  const show = () => { if (win && !win.isDestroyed() && !win.isVisible()) win.show(); };
  win.once('ready-to-show', show); win.webContents.once('did-finish-load', () => setTimeout(show, 1200)); // second line: slow graphics drivers
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (!busy) return;
    const c = dialog.showMessageBoxSync(win, { type: 'question', title: TITLE, message: 'A video is still converting.', detail: 'If you close now, this video will not be finished.', buttons: ['Keep converting', 'Stop and close'], defaultId: 0, cancelId: 0, noLink: true });
    if (c === 0) e.preventDefault(); else { busy = false; for (const a of aborts.values()) a.abort(); }
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

function expand(paths, depth = 0) { // Folders are searched for videos
  const out = [];
  for (const p of paths) {
    let st; try { st = fs.statSync(p); } catch { continue; }
    if (st.isFile()) { if (!depth || VIDEO_EXT.includes(path.extname(p).slice(1).toLowerCase())) out.push(p); }
    else if (st.isDirectory() && depth < 6) { let k = []; try { k = fs.readdirSync(p).filter(n => !n.startsWith('.')).map(n => path.join(p, n)); } catch {} out.push(...expand(k, depth + 1)); }
  }
  return out;
}
const own = e => { if (!win || e.sender !== win.webContents) throw new Error('blocked'); };
const handle = (n, f) => ipcMain.handle(n, (e, ...a) => { own(e); return f(...a); });

handle('init', () => ({ cfg, formats: Object.entries(FORMATS).map(([id, f]) => ({ id, name: f.name, about: f.about, audio: !!f.audioOnly })) }));
handle('config', c => {
  if (FORMATS[c.format]) cfg.format = c.format;
  if (typeof c.small === 'boolean') cfg.small = c.small;
  if (typeof c.beside === 'boolean') cfg.beside = c.beside;
  save(); return cfg;
});
handle('hardware', () => engine.detectHardware());
handle('pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose videos', defaultPath: app.getPath('videos'), properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Videos', extensions: [...VIDEO_EXT, ...AUDIO_EXT] }, { name: 'All files', extensions: ['*'] }] });
  return r.canceled ? [] : r.filePaths;
});
handle('pickDir', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose where to save', defaultPath: cfg.dir, properties: ['openDirectory', 'createDirectory'] });
  if (!r.canceled && r.filePaths[0]) { cfg.dir = r.filePaths[0]; cfg.beside = false; save(); }
  return cfg;
});
handle('expand', paths => expand((paths || []).filter(p => typeof p === 'string')));
handle('add', async (id, file) => {
  try {
    const i = await engine.probe(file); infos.set(id, i);
    const quick = Object.fromEntries(Object.keys(FORMATS).map(f => [f, engine.isQuick(i, f, false)]));
    engine.thumbs(i, 8, (n, src) => send('thumb', { id, n, src })).catch(() => {});
    return { ok: true, name: path.basename(file), duration: i.duration, size: i.size, width: i.width, height: i.height, video: !!i.v, sound: !!i.audio.length, quick };
  } catch (e) { return { ok: false, name: path.basename(file), error: e.message }; }
});
handle('remove', id => { aborts.get(id)?.abort(); infos.delete(id); });
handle('cancel', id => { aborts.get(id)?.abort(); });
handle('convert', async (id, format, small) => {
  const i = infos.get(id); if (!i || !FORMATS[format]) return { ok: false, error: 'Add this file again.' };
  const ac = new AbortController(); aborts.set(id, ac); let t = 0;
  let dir = cfg.beside ? path.dirname(i.file) : cfg.dir;
  if (cfg.beside) { try { const p = path.join(dir, '.jvc-test-' + Date.now()); fs.writeFileSync(p, ''); fs.rmSync(p); } catch { dir = defaultDir; } } // DVD or locked USB stick
  try {
    const r = await engine.convert(i, format, { small: !!small, dir, signal: ac.signal, onProgress: p => { const n = Date.now(); if (n - t > 80) { t = n; send('progress', { id, ...p }); } } });
    outputs.add(r.out); return { ok: true, ...r, name: path.basename(r.out), folder: path.basename(path.dirname(r.out)) };
  } catch (e) {
    if (e.message === 'cancelled') return { ok: false, cancelled: true };
    const msg = e.code === 'ENOENT' || e.code === 'EACCES' || e.code === 'EPERM' ? 'This save folder is not available. Choose a different folder, then try again.' : e.message;
    return { ok: false, error: msg };
  } finally { aborts.delete(id); }
});
handle('busy', b => {
  busy = !!b;
  if (busy && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!busy && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; win.setProgressBar(-1); }
});
handle('overall', p => win.setProgressBar(Math.max(0, Math.min(1, Number(p) || 0))));
handle('finished', n => { if (!win.isFocused() && Notification.isSupported()) { const x = new Notification({ title: TITLE, body: n === 1 ? 'Your video is ready.' : `Your ${n} videos are ready.` }); x.on('click', () => { win.show(); win.focus(); }); x.show(); win.flashFrame(true); } });
handle('play', p => { if (outputs.has(p)) return shell.openPath(p); });
handle('reveal', p => { if (outputs.has(p)) shell.showItemInFolder(p); });

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  create(); engine.detectHardware();
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => engine.killAll());
