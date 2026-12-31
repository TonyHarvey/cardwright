// Read-only record queries for the desktop app. Nothing here stores connection details.
const LIMIT = 50000;
const readOnly = sql => {
  const s = sql.trim().replace(/;\s*$/, '');
  if (!/^(select|with)\b/i.test(s) || s.includes(';')) throw new Error('Only a single SELECT query is allowed.');
  return s;
};
const tls = m => (m === 'off' ? false : { rejectUnauthorized: m !== 'trust' });
const shape = (columns, rows) => ({ columns: [...new Set(columns)], rows: rows.slice(0, LIMIT) });

const kinds = {
  async postgres(q) {
    const { Client, types } = require('pg');
    // Keep dates as the text the server sent, so time zones cannot shift them by a day.
    const raw = { getTypeParser: (id, f) => ([1082, 1114, 1184].includes(id) ? v => v : types.getTypeParser(id, f)) };
    const c = new Client({ types: raw, host: q.host, port: +q.port, database: q.database, user: q.user, password: q.password, ssl: tls(q.tls), connectionTimeoutMillis: 10000, statement_timeout: 60000 });
    await c.connect();
    try { await c.query('begin read only'); const r = await c.query(readOnly(q.sql)); return shape(r.fields.map(f => f.name), r.rows); } finally { await c.end(); }
  },
  async mysql(q) {
    const c = await require('mysql2/promise').createConnection({ dateStrings: true, host: q.host, port: +q.port, database: q.database, user: q.user, password: q.password, ssl: tls(q.tls) || undefined, connectTimeout: 10000 });
    try { await c.query('start transaction read only'); const [rows, f] = await c.query({ sql: readOnly(q.sql), timeout: 60000 }); return shape(f.map(x => x.name), rows); } finally { await c.end(); }
  },
  mssql(q) {
    const { Connection, Request } = require('tedious');
    return new Promise((ok, no) => {
      const c = new Connection({ server: q.host, authentication: { type: 'default', options: { userName: q.user, password: q.password } }, options: { port: +q.port, database: q.database, encrypt: q.tls !== 'off', trustServerCertificate: q.tls === 'trust', readOnlyIntent: true, connectTimeout: 10000, requestTimeout: 60000 } });
      c.on('connect', e => {
        if (e) return no(e); let cols = []; const rows = [], r = new Request(readOnly(q.sql), x => c.rollbackTransaction(() => { c.close(); x ? no(x) : ok(shape(cols, rows)); }));
        r.on('columnMetadata', m => (cols = m.map(x => x.colName))); r.on('row', v => rows.length < LIMIT && rows.push(Object.fromEntries(v.map(x => [x.metadata.colName, x.value])))); c.beginTransaction(b => (b ? no(b) : c.execSql(r))); // always rolled back
      });
      c.connect();
    });
  },
  async ldap(q) {
    const { Client } = require('ldapts'), attrs = q.attrs.split(',').map(s => s.trim()).filter(Boolean), c = new Client({ url: /^ldaps?:/i.test(q.host) ? q.host : `ldaps://${q.host}`, timeout: 60000, connectTimeout: 10000 });
    try {
      await c.bind(q.user, q.password);
      const { searchEntries } = await c.search(q.base, { scope: 'sub', filter: q.filter, attributes: attrs, explicitBufferAttributes: ['thumbnailPhoto', 'jpegPhoto', 'thumbnailphoto', 'jpegphoto'], paged: { pageSize: 500 } });
      return shape(attrs, searchEntries.map(x => { const e = {}; for (const [k, v] of Object.entries(x)) if (v?.length || !(k.toLowerCase() in e)) e[k.toLowerCase()] = v; return Object.fromEntries(attrs.map(a => { const v = e[a.toLowerCase()]; return [a, Array.isArray(v) ? (Buffer.isBuffer(v[0]) ? v[0] : v.join('; ')) : v ?? '']; })); }));
    } finally { await c.unbind().catch(() => {}); }
  },
};
exports.query = q => { if (!Object.hasOwn(kinds, q.kind)) throw new Error('Unknown source.'); return kinds[q.kind](q); };
exports.readOnly = readOnly;
