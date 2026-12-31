// Users, roles and the activity log. Files live in the app's own data folder on this computer.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const ROLES = ['admin', 'designer', 'operator'];
class Store {
  constructor(dir) { this.dir = dir; fs.mkdirSync(dir, { recursive: true }); this.user = null; this.fails = 0; this.until = 0; this.users = this.read('users.json', []); }
  file(n) { return path.join(this.dir, n); }
  read(n, d) { try { return JSON.parse(fs.readFileSync(this.file(n), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw new Error(`${n} in the Cardwright data folder is damaged. Restore or remove it.`); } }
  write(n, v) { const t = this.file(n + '.tmp'); fs.writeFileSync(t, JSON.stringify(v, null, 1), { mode: 0o600 }); fs.renameSync(t, this.file(n)); }
  hash(p, salt) { return crypto.scryptSync(p, Buffer.from(salt, 'hex'), 32, { N: 32768, r: 8, p: 1, maxmem: 64 << 20 }).toString('hex'); }
  state() { return { enabled: this.users.length > 0, user: this.user && { name: this.user.name, role: this.user.role }, names: this.users.map(u => ({ name: u.name, role: u.role })) }; }
  // With no users set up, everything is open. Otherwise the signed-in role decides.
  need(...roles) { if (!this.users.length) return; if (!this.user) throw new Error('Sign in first.'); if (roles.length && !roles.includes(this.user.role)) throw new Error('Your account is not allowed to do that.'); }
  login(name, password) {
    if (Date.now() < this.until) throw new Error('Too many attempts. Wait half a minute and try again.');
    const u = this.users.find(x => x.name.toLowerCase() === String(name).trim().toLowerCase()), h = this.hash(String(password), u?.salt || '00'.repeat(16));
    if (!u || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash))) { if (++this.fails >= 5) { this.fails = 0; this.until = Date.now() + 30000; } this.log('Failed sign-in', '', String(name).slice(0, 60)); throw new Error('That name or password is not right.'); }
    this.fails = 0; this.user = u; this.log('Signed in'); return this.state();
  }
  logout() { this.log('Signed out'); this.user = null; return this.state(); }
  saveUser({ name, role, password }) {
    this.need('admin'); name = String(name || '').trim().slice(0, 60); if (!name) throw new Error('Give the user a name.'); if (!ROLES.includes(role)) throw new Error('Choose a role.');
    const old = this.users.find(u => u.name.toLowerCase() === name.toLowerCase()); if (!this.users.length && role !== 'admin') throw new Error('The first user must be an administrator.');
    if (!old && !password) throw new Error('Set a password.'); if (password && String(password).length < 8) throw new Error('Use at least 8 characters for the password.');
    if (old?.role === 'admin' && role !== 'admin' && this.users.filter(u => u.role === 'admin').length === 1) throw new Error('There must be at least one administrator.');
    const u = old || { name }; u.role = role; if (password) { u.salt = crypto.randomBytes(16).toString('hex'); u.hash = this.hash(String(password), u.salt); } if (!old) this.users.push(u); this.write('users.json', this.users);
    if (this.users.length === 1) this.user = u; this.log(old ? 'Changed user' : 'Added user', '', `${name} (${role})`); return this.state();
  }
  removeUser(name) { this.need('admin'); const u = this.users.find(x => x.name === name); if (!u) return this.state(); if (u.role === 'admin' && this.users.length > 1 && this.users.filter(x => x.role === 'admin').length === 1) throw new Error('There must be at least one administrator.'); this.users = this.users.filter(x => x !== u); this.write('users.json', this.users); this.log('Removed user', '', name); if (this.user === u) this.user = null; return this.state(); }
  log(action, design = '', detail = '') { const e = { time: new Date().toISOString(), user: this.user?.name || '', action: String(action).slice(0, 60), design: String(design).slice(0, 120), detail: String(detail).slice(0, 500) }; fs.appendFileSync(this.file('activity.jsonl'), JSON.stringify(e) + '\n', { mode: 0o600 }); }
  entries() { this.need('admin'); try { return fs.readFileSync(this.file('activity.jsonl'), 'utf8').trim().split('\n').slice(-20000).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse(); } catch { return []; } }
}
module.exports = { Store };
