// ODBC, MariaDB and smart card checks. Needs unixodbc + libsqliteodbc, a MariaDB socket user, and
// pcscd with the vpcd virtual reader. vcard.cjs emulates the cards.
const { card } = require('./vcard.cjs'), path = require('node:path'), { Worker } = require('node:worker_threads');
const cards = require('../desktop/cards.cjs'); let bad = 0;
const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x); if (!c) bad++; };
const fails = async (n, f, re) => { try { const v = await f(); ok(n, false, v); } catch (e) { ok(n, re.test(e.message), e.message); } };
const odbc = d => new Promise((y, n) => new Worker(path.join(__dirname, '../desktop/odbc.cjs'), { workerData: d }).on('message', m => (m.error ? n(new Error(m.error)) : y(m.ok))).on('error', n));

// The card calls run in a child so the emulated card, which lives here, can answer them.
const call = (fn, arg) => new Promise((y, n) => { const c = require('node:child_process').execFile(process.execPath, ['-e', `const c=require(${JSON.stringify(path.join(__dirname, '../desktop/cards.cjs'))});try{console.log(JSON.stringify({ok:c[${JSON.stringify(fn)}](${JSON.stringify(arg)})}))}catch(e){console.log(JSON.stringify({error:e.message}))}`], (e, o) => { if (e) return n(e); const r = JSON.parse(o); r.error ? n(new Error(r.error)) : y(r.ok); }); return c; });

(async () => {
  const db = path.join(__dirname, 'fixtures/people.sqlite'), dsn = `Driver={SQLite3};Database=${db}`;
  let r = await odbc({ connection: dsn, sql: 'select * from people order by id' }); ok('odbc rows, accents and pictures', r.rows[0].name === 'Zoë' && Buffer.from(r.rows[0].photo).subarray(1, 4).toString() === 'PNG' && r.rows[0].photo.length > 5000 && r.rows[1].photo === null, r);
  r = await odbc({ connection: dsn, sql: "select replace(hex(zeroblob(60000)),'0','é') as big" }); ok('odbc long text in several reads', r.rows[0].big.length === 120000 && /^é+$/.test(r.rows[0].big), r.rows[0].big.length);
  await fails('odbc reports SQL errors', () => odbc({ connection: dsn, sql: 'select * from nope' }), /no such table/i); await fails('odbc reports missing drivers', () => odbc({ connection: 'NoSuchDsn', sql: 'select 1' }), /not found|IM002/i);
  if (process.env.MYPORT) { const { query } = require('../desktop/db.cjs'), my = { kind: 'mysql', host: '127.0.0.1', port: process.env.MYPORT, database: 'cards', user: 'reader', password: 'pw', tls: 'off' }; r = await query({ ...my, sql: 'select * from people' }); ok('mariadb rows', r.rows[0].name === 'Zoë' && r.rows[0].joined === '2026-07-01' && Buffer.isBuffer(r.rows[0].photo), r); await fails('mariadb refuses writes', () => query({ ...my, sql: 'with x as (select 1) delete from people' }), /READ ONLY|syntax/i); }

  const reader = (await call('readers')).find(x => /Virtual/.test(x)); ok('reader listed', !!reader); if (!reader) process.exit(1);
  ok('empty reader', await call('present', reader) === null); await fails('writing with no card', () => call('encode', { reader, kind: 'uid' }), /no card/i);
  let c = card('ntag'); await c.ready; ok('card number', (await call('encode', { reader, kind: 'uid' })).uid === '04A1B2C3D4E5F6'); ok('presence', (await call('present', reader)).uid === '04A1B2C3D4E5F6');
  await call('encode', { reader, kind: 'url', value: 'https://example.com/id/42' }); ok('ndef address', c.mem.subarray(16, 48).toString('hex').startsWith('0316d1011255046578616d706c652e636f6d2f69642f3432fe'), c.mem.subarray(16, 48).toString('hex'));
  await fails('ndef too long', () => call('encode', { reader, kind: 'text', value: 'x'.repeat(200) }), /Too much data/); await fails('wrong card', () => call('encode', { reader, kind: 'uid', expect: 'AA' }), /different card/);
  r = await call('encode', { reader, kind: 'apdu', value: '00A40400 # select\nFFCA000000 => 9000' }); ok('custom commands', r.log.length === 2 && r.log[1].startsWith('04A1B2'), r); await fails('custom command errors stop', () => call('encode', { reader, kind: 'apdu', value: '80010000' }), /6D00/); c.mem[15] = 0x0f; await fails('locked tag', () => call('encode', { reader, kind: 'text', value: 'a' }), /locked/); await c.remove();
  c = card('classic'); await c.ready; const b = { reader, kind: 'classic', block: 4, key: 'FFFFFFFFFFFF', keyType: 'A' };
  await call('encode', { ...b, value: 'HW100234' }); ok('mifare block written', c.mem.subarray(64, 72).toString() === 'HW100234'); ok('mifare block read', (await call('readBlock', b)).text === 'HW100234');
  await fails('key block protected', () => call('encode', { ...b, block: 7, value: 'x' }), /keys/); await fails('wrong key', () => call('encode', { ...b, key: 'A0A1A2A3A4A5', value: 'x' }), /key is wrong/); await c.remove();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
