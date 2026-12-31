const { app, BrowserWindow, ipcMain, dialog, net, session, shell, Menu } = require('electron');
const fs = require('node:fs'), path = require('node:path'), { Worker } = require('node:worker_threads'), crypto = require('node:crypto'), { query } = require('./db.cjs'), cards = require('./cards.cjs'), { Store } = require('./store.cjs'), { PrintServer } = require('./server.cjs'), { Updater } = require('./update.cjs');
let store;
app.commandLine.appendSwitch('disable-component-update'); // no background downloads
let win, pending = null;
const fileArg = argv => argv.slice(1).find(a => /\.(cardw|card|cardmodel|cardbackup|cardtemplate)$/i.test(a) && fs.existsSync(a));
const DESIGN = /\.(cardw|card|cardmodel|cardbackup|cardtemplate)$/i, known = new Set(); // files the user has picked, which may be saved to again
const remember = f => { known.add(f); if (!/\.cardw$/i.test(f)) return; const l = store.read('recent.json', []).filter(x => x !== f); store.write('recent.json', [f, ...l].slice(0, 12)); };
const send = f => { f = path.resolve(f); remember(f); win.webContents.send('open-file', path.basename(f), fs.readFileSync(f), f); };

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_, argv) => { const f = fileArg(argv); if (f) send(f); if (win.isMinimized()) win.restore(); win.focus(); });
app.whenReady().then(() => {
  // No spelling dictionary downloads: Cardwright makes no connections the user did not ask for.
  session.defaultSession.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/'); session.defaultSession.setSpellCheckerEnabled(false);
  store = new Store(path.join(app.getPath('userData'), 'cardwright'));
  Menu.setApplicationMenu(null); pending = fileArg(process.argv);
  // Only the camera and font list are needed; every other permission is refused.
  const allow = new Set(['media', 'local-fonts', 'fileSystem', 'clipboard-sanitized-write', 'serial']);
  session.defaultSession.setPermissionRequestHandler((_, p, done) => done(allow.has(p))); session.defaultSession.setPermissionCheckHandler((_, p) => allow.has(p));
  // Ask which serial port the magnetic card writer is on.
  session.defaultSession.on('select-serial-port', async (e, ports, _, pick) => { e.preventDefault(); if (!ports.length) { await dialog.showMessageBox(win, { type: 'info', message: 'No card writer was found.', detail: 'Plug in the writer, install its USB serial driver if it needs one, and try again.' }); return pick(''); } const names = ports.map(p => [p.displayName, p.portName].filter(Boolean).join(' on ') || p.portId), { response } = await dialog.showMessageBox(win, { message: 'Which port is the card writer on?', buttons: [...names, 'Cancel'], cancelId: names.length }); pick(ports[response]?.portId || ''); });
  session.defaultSession.setDevicePermissionHandler(d => d.deviceType === 'serial');
  win = new BrowserWindow({ width: 1360, height: 860, minWidth: 720, minHeight: 520, backgroundColor: '#d5d7da', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  // Give the page a chance to offer saving. If it does not answer at all, close anyway.
  let closing = false; win.on('close', e => { if (closing) return; e.preventDefault(); const t = setTimeout(() => { closing = true; win.destroy(); }, 4000); ipcMain.once('close-ack', () => clearTimeout(t)); ipcMain.removeAllListeners('close-answer'); ipcMain.once('close-answer', (_, ok) => { if (ok) { closing = true; win.close(); } else restart = false; }); win.webContents.send('closing'); });
  for (const n of ['query-session-end', 'session-end']) win.on(n, () => { ending = true; }); // Windows is shutting down: leave any update for next time
  startUpdates();
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(__dirname, '..', 'dist', 'cardwright.html'));
  if (process.env.CARDWRIGHT_SMOKE) win.webContents.once('did-finish-load', async () => { await new Promise(r => setTimeout(r, 2500)); fs.writeFileSync(process.env.CARDWRIGHT_SMOKE, (await win.webContents.capturePage()).toPNG()); app.exit(0); });
});
ipcMain.on('ready', () => { if (pending) { send(pending); pending = null; } });
app.on('window-all-closed', async () => {
  server.stop(); try { if (updater?.how === 'setup' && !ending && (restart || updater.auto) && await updater.ready()) updater.runSetup(restart); } catch { /* the update waits for next time */ }
  app.quit();
});

// Updates. See update.cjs.
let updater = null, restart = false, ending = false;
function startUpdates() {
  const here = path.dirname(process.execPath), test = process.env.CARDWRIGHT_UPDATE_HOW, how = test || (!app.isPackaged ? 'link' : process.platform === 'win32' && fs.existsSync(path.join(here, 'Uninstall.exe')) ? 'setup' : process.platform === 'linux' && here === '/opt/Cardwright' ? 'deb' : 'link');
  updater = new Updater({ version: process.env.CARDWRIGHT_UPDATE_FROM || app.getVersion(), dir: path.join(app.getPath('userData'), 'updates'), fetch: (u, o) => net.fetch(u, o), store, how, changed: i => { if (!win.isDestroyed()) win.webContents.send('update', i); } });
  if (app.isPackaged && !test) { const look = () => { if (updater.auto && !win.isDestroyed()) updater.check(); }; setTimeout(look, 15000); setInterval(look, 12 * 3600000); }
}

const handle = (name, f) => ipcMain.handle(name, (e, ...a) => { if (e.sender !== win.webContents) throw new Error('Refused.'); return f(...a); });
const pack = f => { const s = fs.statSync(f); if (s.size > 1e9) throw new Error('That file is too large.'); remember(f); return { path: f, name: path.basename(f), bytes: fs.readFileSync(f) }; };
handle('update', async (what, a) => {
  if (what === 'info') return updater.info();
  if (what === 'auto') { store.need('admin'); updater.auto = !!a; return updater.info(); }
  if (what === 'check') return updater.check();
  if (what === 'site') { shell.openExternal(updater.info().site); return updater.info(); }
  if (what !== 'install') throw new Error('Unknown request.');
  if (gdi && gdiWait.size || jobs && waiting.size) throw new Error('Cards are printing. Try again when they have finished.');
  if (!await updater.ready()) return updater.info();
  if (updater.how === 'deb') { await updater.installDeb(); app.relaunch(); }
  restart = true; win.close(); return updater.info(); // closing still offers to save first
});
// Card templates: the user's own folder, plus one other folder they choose, such as ID-ALL's.
const TPL = /\.(cardw|cardtemplate)$/i, ownTemplates = () => path.join(app.getPath('documents'), 'Cardwright Templates'), idall = path.join(process.env.ProgramData || 'C:\\ProgramData', 'ID-ALL', 'contents', 'EN', 'templates');
const listTemplates = () => { const out = [], extra = store.read('templates.json', {}).folder; for (const [d, mine] of [[ownTemplates(), true], [extra, false]]) { if (!d) continue; const go = (dir, deep) => { let l = []; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of l) { if (out.length >= 2000) return; const f = path.join(dir, e.name); if (e.isDirectory() && deep) go(f, false); else if (e.isFile() && TPL.test(e.name)) out.push({ path: f, name: e.name.replace(TPL, ''), mine }); } }; go(d, true); } return { files: out, folder: extra || '', offer: !extra && fs.existsSync(idall) }; };
handle('templates', async (what, a, bytes) => {
  if (what === 'list') return listTemplates();
  if (what === 'open') { if (!listTemplates().files.some(f => f.path === a)) throw new Error('That template is no longer there.'); if (fs.statSync(a).size > 1e8) throw new Error('That file is too large.'); return fs.readFileSync(a); }
  if (what === 'forget') { store.write('templates.json', {}); return listTemplates(); }
  if (what === 'folder') { const r = await dialog.showOpenDialog(win, { title: 'Choose a folder of templates', defaultPath: fs.existsSync(idall) ? idall : ownTemplates(), properties: ['openDirectory'] }); if (!r.canceled) store.write('templates.json', { folder: r.filePaths[0] }); return listTemplates(); }
  if (what === 'save') { const n = String(a).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 100) || 'Template', f = path.join(ownTemplates(), `${n}.cardw`); if (fs.existsSync(f) && (await dialog.showMessageBox(win, { type: 'question', message: `Replace the template “${n}”?`, buttons: ['Replace', 'Cancel'], cancelId: 1, defaultId: 1 })).response) return null; fs.mkdirSync(ownTemplates(), { recursive: true }); fs.writeFileSync(f, bytes); return f; }
  throw new Error('Unknown request.');
});
handle('openDialog', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Card designs', extensions: ['cardw', 'card', 'cardmodel', 'cardBackup', 'cardTemplate'] }] }); return r.canceled ? null : pack(r.filePaths[0]); });
handle('recents', () => store.read('recent.json', []).filter(f => fs.existsSync(f)).map(f => ({ path: f, name: path.basename(f, '.cardw'), folder: path.dirname(f), time: fs.statSync(f).mtimeMs })));
handle('openRecent', f => { if (!store.read('recent.json', []).includes(f)) throw new Error('That file is not in the recent list.'); return pack(f); });
handle('saveFile', async (f, name, bytes) => {
  if (!f || !known.has(f) || !/\.cardw$/i.test(f)) { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(f && known.has(f) ? path.dirname(f) : app.getPath('documents'), path.basename(name)), filters: [{ name: 'Cardwright design', extensions: ['cardw'] }] }); if (r.canceled) return null; f = /\.cardw$/i.test(r.filePath) ? r.filePath : r.filePath + '.cardw'; }
  // Write beside the file and swap it in, so a failure part-way never damages the saved design.
  backup(f);
  const t = `${f}.saving`; try { fs.writeFileSync(t, bytes); fs.renameSync(t, f); } catch (e) { try { fs.unlinkSync(t); } catch { /* nothing to tidy */ } throw new Error(e.code === 'EACCES' || e.code === 'EPERM' ? 'You do not have permission to save there. Use Save as and choose another folder.' : e.message); }
  remember(f); return f;
});
// Keeps the version being replaced, at most one every ten minutes, and the newest ten of each design.
function backup(f) {
  try {
    if (!fs.existsSync(f)) return; const dir = path.join(app.getPath('documents'), 'Cardwright Backups'), name = path.basename(f, '.cardw'), mine = () => fs.readdirSync(dir).filter(n => n.startsWith(`${name} (`) && n.endsWith(').cardw')).sort(); fs.mkdirSync(dir, { recursive: true });
    const old = mine(), last = old.length && fs.statSync(path.join(dir, old.at(-1))).mtimeMs; if (Date.now() - last < 600000) return;
    const d = new Date(), p = n => String(n).padStart(2, '0'); fs.copyFileSync(f, path.join(dir, `${name} (${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}).cardw`));
    for (const n of mine().slice(0, -10)) fs.rmSync(path.join(dir, n));
  } catch { /* a backup must never stop a save */ }
}
handle('print', ({ w, h, device, silent, duplex }) => {
  store.need();
  if (process.env.CARDWRIGHT_PRINT_DIR) return win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true }).then(b => fs.writeFileSync(path.join(process.env.CARDWRIGHT_PRINT_DIR, `print-${Date.now()}.pdf`), b)); // send jobs to PDF files instead of a printer
  const o = { silent: !!silent, printBackground: true, margins: { marginType: 'none' }, scaleFactor: 100, landscape: false, pageSize: { width: Math.round(w * 1000), height: Math.round(h * 1000) } }; if (device) o.deviceName = device; if (silent && duplex) o.duplexMode = 'longEdge';
  return new Promise((ok, no) => win.webContents.print(o, (done, why) => (done || /cancel/i.test(why) ? ok() : no(new Error(`The printer did not accept the job: ${why}`)))));
});
// Direct card printing (Windows). One worker holds the open job.
let gdi = null, gdiId = 0; const gdiWait = new Map();
handle('gdi', (op, a) => {
  store.need(); if (!['open', 'page', 'close', 'status'].includes(op)) throw new Error('Unknown request.');
  if (!gdi) { gdi = new Worker(path.join(__dirname, process.env.CARDWRIGHT_GDI_FAKE ? '../test/fakegdi.cjs' : 'winprint.cjs')); const end = e => { gdi = null; for (const w of gdiWait.values()) w.no(new Error(e?.message || 'Printing stopped unexpectedly.')); gdiWait.clear(); }; gdi.on('message', m => { const w = gdiWait.get(m.id); gdiWait.delete(m.id); m.error ? w?.no(new Error(m.error)) : w?.ok(m.ok); }); gdi.on('error', end); gdi.on('exit', () => gdi && end()); }
  return new Promise((ok, no) => { const id = ++gdiId; gdiWait.set(id, { ok, no }); gdi.postMessage({ device: a.device, landscape: a.landscape, duplex: a.duplex, name: a.name, x: a.x, y: a.y, w: a.w, h: a.h, bits: a.bits, rects: a.rects, text: a.text, abort: a.abort, id, op }); });
});
// Opens the driver's own preferences window.
handle('printerSettings', async n => { store.need(); if (process.platform !== 'win32') throw new Error('Open the printer settings from your system settings.'); const all = await win.webContents.getPrintersAsync(); if (!all.some(p => p.name === n)) throw new Error('That printer is not installed.'); require('node:child_process').spawn('rundll32.exe', ['printui.dll,PrintUIEntry', '/e', '/n', n], { detached: true, stdio: 'ignore' }).unref(); });
handle('printers', async () => process.env.CARDWRIGHT_GDI_FAKE ? [{ name: 'Magicard Enduro+', label: 'Magicard Enduro+' }] : (await win.webContents.getPrintersAsync()).map(p => ({ name: p.name, label: p.displayName || p.name })));
const odbc = q => new Promise((ok, no) => { const w = new Worker(path.join(__dirname, 'odbc.cjs'), { workerData: q }), t = setTimeout(() => { w.terminate(); no(new Error('The database took too long to answer.')); }, 90000); w.once('message', m => { clearTimeout(t); m.error ? no(new Error(m.error)) : ok(m.ok); }); w.once('error', e => { clearTimeout(t); no(e); }); });
handle('auth', (what, a) => { switch (what) { case 'state': return store.state(); case 'login': return store.login(a.name, a.password); case 'logout': return store.logout(); case 'save': return store.saveUser(a); case 'remove': return store.removeUser(a); default: throw new Error('Unknown request.'); } });
handle('log', (action, design, detail) => { store.need(); store.log(action, design, detail); }); handle('entries', () => store.entries());
handle('cards', (fn, arg) => { store.need(); if (!['readers', 'encode', 'readBlock', 'present'].includes(fn)) throw new Error('Unknown request.'); return cards[fn](arg); });

// Print server. Off until switched on; the access key is kept with the other settings.
let jobs = 0; const waiting = new Map(), server = new PrintServer(job => new Promise((ok, no) => { const id = ++jobs, t = setTimeout(() => { waiting.delete(id); no(new Error('The job took too long.')); }, 600000); waiting.set(id, { ok, no, t }); win.webContents.send('job', id, job); }));
ipcMain.on('job-done', (_, id, error, out) => { const j = waiting.get(id); if (!j) return; waiting.delete(id); clearTimeout(j.t); error ? j.no(new Error(error)) : j.ok(out); });
handle('server', async (what, a) => {
  store.need('admin'); const c = { on: false, port: 8737, lan: false, token: crypto.randomBytes(24).toString('hex'), device: '', ...store.read('server.json', {}) };
  if (what === 'start') { Object.assign(c, { on: true, port: Math.max(1024, Math.min(65535, a.port | 0)), lan: !!a.lan, device: String(a.device || '') }); try { await server.start(c); } catch (e) { throw new Error(e.code === 'EADDRINUSE' ? 'Another program is using that port.' : e.message); } store.log('Print server started', '', `port ${c.port}${c.lan ? ', network' : ''}`); } else if (what === 'stop') { c.on = false; await server.stop(); store.log('Print server stopped'); } else if (what === 'key') { c.token = crypto.randomBytes(24).toString('hex'); if (server.http) await server.start(c); }
  store.write('server.json', c); return { ...c, on: !!server.http };
});
handle('query', q => { store.need('admin', 'designer'); return q.kind === 'odbc' ? odbc({ connection: q.host, user: q.user, password: q.password, sql: require('./db.cjs').readOnly(q.sql) }) : query(q); });
handle('fetch', async url => { store.need('admin', 'designer'); if (!/^https?:\/\//i.test(url)) throw new Error('Only web addresses can be opened.'); const r = await net.fetch(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`The server answered ${r.status}.`); return Buffer.from(await r.arrayBuffer()); });
