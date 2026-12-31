// Read-only ODBC queries through the system driver manager (odbc32.dll or unixODBC).
// Runs in a worker thread because ODBC calls block.
const { parentPort, workerData } = require('node:worker_threads');
const koffi = require('koffi'), os = require('node:os');
const LIMIT = 50000, WIN = os.platform() === 'win32';

function load() {
  for (const n of WIN ? ['odbc32.dll'] : ['libodbc.so.2', 'libodbc.so.1', 'libodbc.so']) try { return koffi.load(n); } catch { /* try the next name */ }
  throw new Error(WIN ? 'ODBC is not available on this computer.' : 'ODBC is not installed. Install the unixodbc package and a driver for your database.');
}
const wide = b => { let s = b.toString('utf16le'); const i = s.indexOf('\0'); return i < 0 ? s : s.slice(0, i); };

function run({ connection, user, password, sql }) {
  const L = load(), f = d => L.func(d);
  const Alloc = f('int16 SQLAllocHandle(int16 t, void *in, _Out_ void **out)'), Free = f('int16 SQLFreeHandle(int16 t, void *h)'), EnvAttr = f('int16 SQLSetEnvAttr(void *h, int32 a, intptr_t v, int32 n)'), ConnAttr = f('int16 SQLSetConnectAttr(void *h, int32 a, intptr_t v, int32 n)');
  const Connect = f('int16 SQLDriverConnectW(void *h, void *w, str16 s, int16 n, void *o, int16 m, void *l, uint16 c)'), Off = f('int16 SQLDisconnect(void *h)'), Exec = f('int16 SQLExecDirectW(void *h, str16 s, int32 n)'), Cols = f('int16 SQLNumResultCols(void *h, _Out_ int16 *n)');
  const Desc = f('int16 SQLDescribeColW(void *h, uint16 i, void *name, int16 max, _Out_ int16 *len, _Out_ int16 *type, _Out_ uint64_t *size, _Out_ int16 *dec, _Out_ int16 *nul)'), Fetch = f('int16 SQLFetch(void *h)'), Get = f('int16 SQLGetData(void *h, uint16 i, int16 t, void *b, int64_t n, _Out_ int64_t *ind)');
  const End = f('int16 SQLEndTran(int16 t, void *h, int16 c)'), Diag = f('int16 SQLGetDiagRecW(int16 t, void *h, int16 i, void *st, _Out_ int32 *n, void *msg, int16 max, _Out_ int16 *len)');
  const good = r => r === 0 || r === 1;
  const need = (r, t, h) => { if (good(r)) return; const st = Buffer.alloc(12), m = Buffer.alloc(2048), a = [0], b = [0]; Diag(t, h, 1, st, a, m, 1024, b); throw new Error(wide(m) || 'The ODBC driver reported an error.'); };
  const env = [null], dbc = [null], stmt = [null];
  if (!good(Alloc(1, null, env))) throw new Error('ODBC could not start.');
  EnvAttr(env[0], 200, 3, 0);
  try {
    need(Alloc(2, env[0], dbc), 1, env[0]); ConnAttr(dbc[0], 103, 15, 0); ConnAttr(dbc[0], 101, 1, 0); // login timeout, read-only
    const q = v => (/[;{}=\s]/.test(v) ? `{${v.replace(/}/g, '}}')}` : v);
    let c = /=/.test(connection) ? connection.replace(/;\s*$/, '') : `DSN=${connection}`; if (user) c += `;UID=${q(user)}`; if (password) c += `;PWD=${q(password)}`;
    need(Connect(dbc[0], null, c, -3, null, 0, null, 0), 2, dbc[0]);
    try {
      ConnAttr(dbc[0], 102, 0, 0); need(Alloc(3, dbc[0], stmt), 2, dbc[0]); // autocommit off; always rolled back below
      need(Exec(stmt[0], sql, -3), 3, stmt[0]); const n = [0]; need(Cols(stmt[0], n), 3, stmt[0]); const cols = [];
      for (let i = 1; i <= n[0]; i++) { const b = Buffer.alloc(512), o = [[0], [0], [0], [0], [0]]; need(Desc(stmt[0], i, b, 255, ...o), 3, stmt[0]); cols.push({ name: wide(b) || `Column ${i}`, binary: [-2, -3, -4].includes(o[1][0]) }); }
      const rows = [], buf = Buffer.alloc(65536);
      while (rows.length < LIMIT && good(Fetch(stmt[0]))) {
        const row = {};
        cols.forEach((c, i) => {
          const parts = []; let ind = [0], r;
          do { ind = [0]; r = Get(stmt[0], i + 1, c.binary ? -2 : -8, buf, buf.length, ind); if (!good(r)) break; const left = Number(ind[0]); if (left === -1) return (row[c.name] = null); const room = c.binary ? buf.length : buf.length - 2; parts.push(Buffer.from(buf.subarray(0, left === -4 || left > room ? room : left))); } while (r === 1);
          const all = Buffer.concat(parts); row[c.name] = c.binary ? all : all.toString('utf16le');
        });
        rows.push(row);
      }
      return { columns: [...new Set(cols.map(c => c.name))], rows };
    } finally { if (stmt[0]) Free(3, stmt[0]); End(2, dbc[0], 1); Off(dbc[0]); }
  } finally { if (dbc[0]) Free(2, dbc[0]); Free(1, env[0]); }
}
try { parentPort.postMessage({ ok: run(workerData) }); } catch (e) { parentPort.postMessage({ error: e.message }); }
