// Automatic updates from the project's GitHub releases.
//
// A release holds the installers and update.json, which gives the version and the SHA-256 of each file.
// Nothing in update.json is ever used as an address: files only come from the release page below.
// Windows: downloaded in the background, installed when the app closes or when asked. Linux: installed when asked, with your password.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { spawn } = require('node:child_process');
const REPO = 'TonyHarvey/cardwright', MAX = 500e6;
const own = process.env.CARDWRIGHT_UPDATE_URL, SITE = own && /^http:\/\/127\.0\.0\.1:\d+$/.test(own) ? own : `https://github.com/${REPO}/releases`; // the override is for tests, and only reaches this computer
const parts = v => v.split('.').map(Number), newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

function readManifest(m, platform) {
  if (!m || !/^\d{1,4}\.\d{1,4}\.\d{1,5}$/.test(m.version)) throw new Error('The update list could not be understood.');
  const f = m.files?.[platform]; if (f && (!/^[A-Za-z0-9][\w.-]{0,99}$/.test(f.name) || !/^[0-9a-f]{64}$/.test(f.sha256) || !(f.size > 0 && f.size < MAX))) throw new Error('The update list could not be understood.');
  return { version: m.version, notes: String(m.notes || '').slice(0, 4000), file: f || null };
}
const hashOf = f => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('error', no).on('end', () => ok(h.digest('hex'))); });

class Updater {
  constructor({ version, dir, fetch, store, changed, platform = process.platform, how }) { Object.assign(this, { version, dir, fetch, store, changed, platform, how, state: 'idle', found: null, error: '', done: 0, busy: null }); }
  get auto() { return this.store.read('update.json', {}).auto !== false; }
  set auto(on) { this.store.write('update.json', { auto: !!on }); }
  info() { return { version: this.version, state: this.state, next: this.found?.version || '', notes: this.found?.notes || '', error: this.error, done: this.done, auto: this.auto, how: this.how, site: `https://github.com/${REPO}/releases` }; }
  set_(s, x = {}) { this.state = s; Object.assign(this, x); this.changed(this.info()); }
  get file() { return path.join(this.dir, this.found.file.name); }
  check() { return (this.busy ||= this.run().finally(() => { this.busy = null; })); }
  async run() {
    const before = this.state; if (before !== 'ready') this.set_('checking', { error: '' });
    try {
      const r = await this.fetch(`${SITE}/latest/download/update.json`, { signal: AbortSignal.timeout(30000), cache: 'no-store' });
      if (r.status === 404) { if (before !== 'ready') this.set_('none'); return this.info(); } if (!r.ok) throw new Error(`The update page answered ${r.status}.`);
      const t = await r.text(); if (t.length > 1e5) throw new Error('The update list could not be understood.'); let m; try { m = readManifest(JSON.parse(t), this.platform); } catch { throw new Error('The update list could not be understood.'); }
      if (!newer(m.version, this.version)) { this.found = null; this.tidy(); this.set_('none'); return this.info(); }
      if (before === 'ready' && this.found?.version === m.version) return this.info();
      this.found = m; if (this.how === 'link' || !m.file) { this.set_('available'); return this.info(); }
      await this.download();
    } catch (e) { if (before === 'ready' && this.found) this.set_('ready'); else this.set_('failed', { error: /timeout|abort|fetch|net::|ENOTFOUND|ECONN/i.test(`${e.name} ${e.message}`) ? 'Could not reach the update page. Check the internet connection.' : e.message }); }
    return this.info();
  }
  async download() {
    const f = this.found.file, to = this.file, part = `${to}.part`; fs.mkdirSync(this.dir, { recursive: true }); this.tidy(f.name);
    if (fs.existsSync(to)) { if (await hashOf(to) === f.sha256) return this.set_('ready'); fs.rmSync(to); }
    this.set_('downloading', { done: 0 }); const r = await this.fetch(`${SITE}/download/v${this.found.version}/${f.name}`, { signal: AbortSignal.timeout(1800000) }); if (!r.ok || !r.body) throw new Error(`The update could not be downloaded (${r.status}).`);
    const h = crypto.createHash('sha256'), out = fs.openSync(part, 'w', 0o600); let n = 0, shown = 0;
    try { for await (const c of r.body) { const b = Buffer.from(c); n += b.length; if (n > f.size) throw new Error('The download does not match the release, so it was thrown away.'); h.update(b); fs.writeSync(out, b); const p = Math.floor(n / f.size * 100); if (p >= shown + 5) { shown = p; this.set_('downloading', { done: p }); } } } catch (e) { fs.closeSync(out); fs.rmSync(part, { force: true }); throw e; }
    fs.closeSync(out); if (n !== f.size || h.digest('hex') !== f.sha256) { fs.rmSync(part, { force: true }); throw new Error('The download does not match the release, so it was thrown away.'); }
    fs.renameSync(part, to); this.set_('ready');
  }
  tidy(keep) { try { for (const n of fs.readdirSync(this.dir)) if (n !== keep) fs.rmSync(path.join(this.dir, n), { force: true }); } catch { /* nothing there */ } }
  // Checked again at the last moment, in case the file changed while it waited.
  async ready() { if (this.state !== 'ready') return false; if (fs.existsSync(this.file) && await hashOf(this.file) === this.found.file.sha256) return true; this.set_('failed', { error: 'The downloaded update was damaged. Check again to fetch it afresh.' }); return false; }
  runSetup(restart) { spawn(this.file, ['/S', ...(restart ? ['/RUN'] : [])], { detached: true, stdio: 'ignore' }).unref(); }
  installDeb() {
    const cmd = process.env.CARDWRIGHT_PKEXEC && own ? process.env.CARDWRIGHT_PKEXEC : 'pkexec';
    return new Promise((ok, no) => { const p = spawn(cmd, ['apt-get', 'install', '-y', this.file], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-2000); }); p.on('error', () => no(new Error(`This system cannot ask for your password here. In a terminal, run: sudo apt install "${this.file}"`))); p.on('exit', c => (c === 0 ? ok() : no(new Error(c === 126 || c === 127 ? 'The update was not installed, because the password was not given.' : `The update did not install. ${err.trim().split('\n').pop() || ''}`)))); });
  }
}
module.exports = { Updater, newer, readManifest, REPO };
