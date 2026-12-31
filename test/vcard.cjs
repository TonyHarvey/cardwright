// An emulated NTAG213 or MIFARE Classic card for the vpcd virtual reader. Run directly to leave a tag on the reader.
const net = require('node:net');
// Emulated card. Data survives while it is "on the reader".
function card(kind) {
  const mem = Buffer.alloc(1024), uid = Buffer.from(kind === 'ntag' ? '04A1B2C3D4E5F6' : 'DEADBEEF', 'hex'); let key = null, authed = -1;
  if (kind === 'ntag') Buffer.from('E1101200', 'hex').copy(mem, 12);
  const sw = (s, d = '') => Buffer.concat([Buffer.from(d, 'hex'), Buffer.from(s, 'hex')]);
  const apdu = a => {
    if (a[0] === 0x00 && a[1] === 0xa4) return sw('9000', '6F00'); if (a[0] !== 0xff) return sw('6D00');
    const u = kind === 'ntag' ? 4 : 16, at = a[3] * u;
    if (a[1] === 0xca) return sw('9000', uid.toString('hex'));
    if (a[1] === 0x82) { key = a.subarray(5, 11).toString('hex').toUpperCase(); return sw('9000'); }
    if (a[1] === 0x86) { if (key !== 'FFFFFFFFFFFF') return sw('6300'); authed = a[7] >> 2; return sw('9000'); }
    if (kind === 'classic' && authed !== a[3] >> 2) return sw('6982');
    if (a[1] === 0xb0) return sw('9000', mem.subarray(at, at + a[4]).toString('hex'));
    if (a[1] === 0xd6) { a.copy(mem, at, 5, 5 + a[4]); return sw('9000'); }
    return sw('6D00');
  };
  const s = net.connect(0x8c7b, '127.0.0.1'); let buf = Buffer.alloc(0); const out = b => s.write(Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]));
  s.on('data', d => { buf = Buffer.concat([buf, d]); while (buf.length >= 2 && buf.length >= 2 + buf.readUInt16BE()) { const n = buf.readUInt16BE(), m = Buffer.from(buf.subarray(2, 2 + n)); buf = buf.subarray(2 + n); if (n === 1) { if (m[0] === 4) out(Buffer.from('3B8F8001804F0CA0000003060300030000000068', 'hex')); if (m[0] === 0) authed = -1; } else out(apdu(m)); } });
  return { mem, remove: () => new Promise(r => { s.end(() => setTimeout(r, 1500)); }), ready: new Promise((r, n) => { s.on('connect', () => setTimeout(r, 1500)); s.on('error', n); }) };
}
module.exports = { card };
if (require.main === module) card(process.argv[2] || 'ntag').ready.then(() => console.log('ready'));
