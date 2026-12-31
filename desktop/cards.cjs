// Contact and contactless cards through PC/SC (built into Windows; pcscd on Linux).
// Supports reading card numbers, MIFARE Classic blocks, NDEF on Ultralight/NTAG, and custom APDUs.
const os = require('node:os'), WIN = os.platform() === 'win32';
let api;
function pcsc() {
  if (api) return api;
  const koffi = require('koffi'); let L;
  try { L = koffi.load(WIN ? 'winscard.dll' : 'libpcsclite.so.1'); } catch { throw new Error(WIN ? 'Smart card support is not available on this computer.' : 'Smart card support is not installed. Install the pcscd package.'); }
  // PC/SC uses 32-bit counters on Windows and native longs on Linux.
  const D = WIN ? 'uint32_t' : 'unsigned long', H = WIN ? 'uintptr_t' : 'long', A = WIN ? 'A' : '', cc = WIN ? '__stdcall ' : '', R = WIN ? 'int32_t' : 'long';
  const f = s => L.func(s.replace(/\bD\b/g, D).replace(/\bH\b/g, H).replace(/^R /, `${R} ${cc}`));
  api = {
    word: WIN ? 4 : 8,
    establish: f('R SCardEstablishContext(D s, void *a, void *b, _Out_ H *c)'), release: f('R SCardReleaseContext(H c)'),
    list: f(`R SCardListReaders${A}(H c, void *g, void *b, _Inout_ D *n)`), connect: f(`R SCardConnect${A}(H c, str r, D share, D proto, _Out_ H *h, _Out_ D *p)`),
    disconnect: f('R SCardDisconnect(H h, D how)'), transmit: f('R SCardTransmit(H h, void *pci, void *send, D n, void *rpci, void *recv, _Inout_ D *m)'),
  };
  return api;
}
const code = r => Number(BigInt.asUintN(32, BigInt(r)));
const WHY = { 0x8010000c: 'There is no card on the reader.', 0x80100069: 'The card was taken away too soon.', 0x8010002e: 'No card reader is connected.', 0x8010001d: 'The smart card service is not running.', 0x80100009: 'That card reader is not connected.', 0x8010000b: 'Another program is using the card.', 0x80100066: 'The card is not responding.' };
const fail = r => Object.assign(new Error(WHY[code(r)] || `Card reader error 0x${code(r).toString(16)}.`), { code: code(r) });

function withContext(fn) { const p = pcsc(), c = [0]; const r = p.establish(2, null, null, c); if (r) throw fail(r); try { return fn(p, c[0]); } finally { p.release(c[0]); } }
function readers() {
  return withContext((p, c) => { const n = [0]; let r = p.list(c, null, null, n); if (code(r) === 0x8010002e) return []; if (r) throw fail(r); const b = Buffer.alloc(Number(n[0])); r = p.list(c, null, b, n); if (r) throw fail(r); return b.toString().split('\0').filter(Boolean); });
}
const hex = b => Buffer.from(b).toString('hex').toUpperCase();
const bytes = s => { const t = String(s).replace(/[\s:]/g, ''); if (!/^([0-9a-f]{2})+$/i.test(t)) throw new Error('That is not valid hexadecimal.'); return Buffer.from(t, 'hex'); };

function session(reader, fn) {
  return withContext((p, c) => {
    const h = [0], proto = [0]; let r = p.connect(c, reader, 2, 3, h, proto); if (r) throw fail(r);
    const pci = Buffer.alloc(p.word * 2); if (WIN) { pci.writeUInt32LE(Number(proto[0]), 0); pci.writeUInt32LE(8, 4); } else { pci.writeBigUInt64LE(BigInt(proto[0]), 0); pci.writeBigUInt64LE(16n, 8); }
    const raw = a => { const out = Buffer.alloc(4096), n = [out.length], x = p.transmit(h[0], pci, Buffer.from(a), a.length, null, out, n); if (x) throw fail(x); const m = Number(n[0]); return { data: Buffer.from(out.subarray(0, Math.max(0, m - 2))), sw: m >= 2 ? out.readUInt16BE(m - 2) : 0 }; };
    const send = a => { let x = raw(a), d = x.data; while (x.sw >> 8 === 0x61) { x = raw([0x00, 0xc0, 0, 0, x.sw & 255]); d = Buffer.concat([d, x.data]); } if (x.sw >> 8 === 0x6c) return raw([...a.slice(0, a.length > 5 ? a.length - 1 : 4), x.sw & 255]); return { data: d, sw: x.sw }; };
    const need = (a, why) => { const x = send(a); if (x.sw !== 0x9000) throw new Error(`${why} (card answered ${x.sw.toString(16).padStart(4, '0')}).`); return x.data; };
    try { return fn(send, need); } finally { p.disconnect(h[0], 0); }
  });
}
const uid = need => need([0xff, 0xca, 0, 0, 0], 'The card number could not be read');

// NDEF message holding one web address or one piece of text.
function ndef(kind, value) {
  let type, body;
  if (kind === 'url') { const P = ['', 'http://www.', 'https://www.', 'http://', 'https://', 'tel:', 'mailto:']; let i = 0; P.forEach((p, n) => { if (p && value.startsWith(p) && p.length > P[i].length) i = n; }); type = 'U'; body = Buffer.concat([Buffer.from([i]), Buffer.from(value.slice(P[i].length))]); }
  else { type = 'T'; body = Buffer.concat([Buffer.from([2]), Buffer.from('en'), Buffer.from(value)]); }
  const long = body.length > 255, head = long ? Buffer.from([0xc1, 1, 0, 0, body.length >> 8, body.length & 255]) : Buffer.from([0xd1, 1, body.length]);
  return Buffer.concat([head, Buffer.from(type), body]);
}
function writeNdef(need, kind, value) {
  const read = pg => need([0xff, 0xb0, 0, pg, 4], 'The tag could not be read'), cc = read(3).subarray(0, 4);
  if (cc[0] !== 0xe1) throw new Error('This tag is not formatted for NFC data. Use an NTAG or Ultralight tag.');
  if (cc[3] & 0x0f) throw new Error('This tag is locked and cannot be changed.');
  const m = ndef(kind, value), len = m.length < 255 ? [m.length] : [0xff, m.length >> 8, m.length & 255]; let d = Buffer.concat([Buffer.from([3, ...len]), m, Buffer.from([0xfe])]);
  if (d.length > cc[2] * 8) throw new Error(`Too much data for this tag (${d.length} bytes, room for ${cc[2] * 8}).`);
  d = Buffer.concat([d, Buffer.alloc((4 - (d.length % 4)) % 4)]);
  // The first page goes last, so a card pulled away part-way is left empty rather than half-written.
  const put = i => need([0xff, 0xd6, 0, 4 + i, 4, ...d.subarray(i * 4, i * 4 + 4)], 'Writing to the tag failed'), n = d.length / 4;
  need([0xff, 0xd6, 0, 4, 4, 3, 0, 0xfe, 0], 'Writing to the tag failed'); for (let i = 1; i < n; i++) put(i); put(0);
  for (let i = 0; i < n; i++) if (!read(4 + i).subarray(0, 4).equals(d.subarray(i * 4, i * 4 + 4))) throw new Error('The tag did not keep the data. Try again.');
}
// Sector trailers hold the keys and access bits; writing one wrongly ruins the sector, so they are refused.
const guard = b => { if (!Number.isInteger(b) || b < 1 || b > 255) throw new Error('Choose a block from 1 to 255.'); if (b < 128 ? b % 4 === 3 : b % 16 === 15) throw new Error(`Block ${b} holds the sector's keys and cannot be written here.`); };
function classicAuth(need, block, key, type) { const k = bytes(key); if (k.length !== 6) throw new Error('A MIFARE Classic key is 12 hexadecimal digits.'); need([0xff, 0x82, 0, 0, 6, ...k], 'The reader refused the key'); need([0xff, 0x86, 0, 0, 5, 1, 0, block, type === 'B' ? 0x61 : 0x60, 0], 'The key is wrong for this block'); }

function encode(job) {
  return session(job.reader, (send, need) => {
    let id = ''; try { id = hex(uid(need)); } catch (e) { if (job.kind === 'uid') throw e; } // contact cards have no number
    if (job.expect && job.expect !== id) throw new Error('This is a different card.');
    if (job.kind === 'url' || job.kind === 'text') writeNdef(need, job.kind, job.value);
    else if (job.kind === 'classic') {
      const block = +job.block; guard(block); let d = job.hex ? bytes(job.value) : Buffer.from(job.value, 'utf8'); if (d.length > 16) throw new Error(`Too long for one block (${d.length} bytes, limit 16).`); d = Buffer.concat([d, Buffer.alloc(16 - d.length)]);
      classicAuth(need, block, job.key, job.keyType); need([0xff, 0xd6, 0, block, 16, ...d], 'Writing the block failed'); if (!need([0xff, 0xb0, 0, block, 16], 'Checking the block failed').equals(d)) throw new Error('The card did not keep the data. Try again.');
    } else if (job.kind === 'apdu') {
      const log = []; for (const line of job.value.split(/\r?\n/)) { const [cmd, want = '9000'] = line.replace(/(#|\/\/).*$/, '').split('=>').map(s => s.trim()); if (!cmd) continue; const x = send([...bytes(cmd)]), sw = x.sw.toString(16).padStart(4, '0').toUpperCase(); log.push(`${hex(x.data)} ${sw}`.trim()); if (!new RegExp(`^${want.toUpperCase().replace(/[^0-9A-FX]/g, '').replace(/X/g, '.')}$`).test(sw)) throw new Error(`The card answered ${sw} to ${cmd}`); }
      return { uid: id, log };
    }
    return { uid: id };
  });
}
function readBlock({ reader, block, key, keyType }) { return session(reader, (_, need) => { classicAuth(need, +block, key, keyType); const d = need([0xff, 0xb0, 0, +block, 16], 'The block could not be read'); return { hex: hex(d), text: d.toString('utf8').replace(/\0+$/, '') }; }); }
// null while the reader is empty, otherwise the card's number.
function present(reader) { try { return session(reader, (s, need) => { try { return { uid: hex(uid(need)) }; } catch { return { uid: '' }; } }); } catch (e) { if ([0x8010000c, 0x80100069, 0x80100066].includes(e.code)) return null; throw e; } }
module.exports = { readers, encode, readBlock, present };
