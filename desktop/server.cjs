// Print server: other software sends records as JSON and the design that is open here prints them.
const http = require('node:http'), crypto = require('node:crypto');
class PrintServer {
  constructor(run) { this.run = run; this.http = null; this.queue = Promise.resolve(); }
  async start({ port, lan, token }) {
    await this.stop(); const want = crypto.createHash('sha256').update(token).digest();
    const s = http.createServer((q, r) => {
      const say = (c, o, type = 'application/json') => { r.writeHead(c, { 'content-type': type, 'x-content-type-options': 'nosniff' }); r.end(Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
      const got = crypto.createHash('sha256').update((q.headers.authorization || '').replace(/^Bearer /, '')).digest(); if (!crypto.timingSafeEqual(got, want)) return say(401, { error: 'Send the access key as: Authorization: Bearer KEY' });
      if (q.method === 'GET' && q.url === '/status') return this.run({ status: true }).then(o => say(200, o), e => say(500, { error: e.message }));
      if (q.method !== 'POST' || q.url !== '/print') return say(404, { error: 'Use POST /print or GET /status' }); if (!/^application\/json/.test(q.headers['content-type'] || '')) return say(415, { error: 'Send application/json' });
      const parts = []; let size = 0, over = false;
      q.on('data', d => { size += d.length; if (size > 25e6) { if (!over) { over = true; say(413, { error: 'Too large (limit 25 MB)' }); q.destroy(); } } else parts.push(d); });
      q.on('end', () => {
        if (over) return; let j; try { j = JSON.parse(Buffer.concat(parts)); } catch { return say(400, { error: 'That is not valid JSON' }); }
        if (!Array.isArray(j.records) || !j.records.length || j.records.length > 1000 || j.records.some(x => !x || typeof x !== 'object' || Array.isArray(x))) return say(400, { error: 'records must be a list of 1 to 1000 objects' });
        const out = ['print', 'pdf', 'png'].includes(j.output) ? j.output : 'print', job = { records: j.records.map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v == null ? '' : String(v)]))), copies: Math.max(1, Math.min(100, j.copies | 0 || 1)), output: out };
        const done = this.queue.then(() => this.run(job)); this.queue = done.catch(() => {}); // one job at a time
        done.then(o => (o.bytes ? say(200, Buffer.from(o.bytes), o.mime) : say(200, { printed: o.printed })), e => say(500, { error: e.message }));
      });
    });
    await new Promise((y, n) => { s.once('error', n); s.listen(port, lan ? '0.0.0.0' : '127.0.0.1', y); }); this.http = s; return s.address().port;
  }
  async stop() { if (this.http) { const s = this.http; this.http = null; s.closeAllConnections?.(); await new Promise(r => s.close(r)); } }
}
module.exports = { PrintServer };
