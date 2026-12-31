// Prints cards through the Windows printer driver (GDI), one picture dot per printer dot.
// Each page is a colour bitmap, then black shapes, then any magnetic stripe text. Card printer drivers send
// black shapes to the resin panel, but by default print black inside a bitmap with the colour panels.
// Runs in a worker thread: messages are { id, op, ... } and each gets { id, ok } or { id, error }.
const { parentPort } = require('node:worker_threads'), koffi = require('koffi');
let g;
function api() {
  if (g) return g;
  const gdi = koffi.load('gdi32.dll'), spl = koffi.load('winspool.drv'), k32 = koffi.load('kernel32.dll'), H = 'intptr_t';
  const DOCINFO = koffi.struct('DOCINFOW', { cbSize: 'int', name: 'str16', out: 'str16', type: 'str16', flags: 'uint32_t' });
  const f = (l, s) => l.func(s.replace(/\bH\b/g, H));
  return (g = {
    DOCINFO, err: f(k32, 'uint32_t __stdcall GetLastError()'),
    defaultPrinter: f(spl, 'int __stdcall GetDefaultPrinterW(void *b, _Inout_ uint32_t *n)'), open: f(spl, 'int __stdcall OpenPrinterW(str16 n, _Out_ H *h, void *d)'), getP: f(spl, 'int __stdcall GetPrinterW(H h, uint32_t level, void *b, uint32_t size, _Out_ uint32_t *need)'), closeP: f(spl, 'int __stdcall ClosePrinter(H h)'),
    props: f(spl, 'int32_t __stdcall DocumentPropertiesW(H w, H p, str16 n, void *out, void *in, uint32_t m)'), caps: f(spl, 'int __stdcall DeviceCapabilitiesW(str16 n, str16 port, uint16_t c, void *o, void *dm)'),
    createDC: f(gdi, 'H __stdcall CreateDCW(str16 d, str16 n, str16 o, void *dm)'), deleteDC: f(gdi, 'int __stdcall DeleteDC(H dc)'), dev: f(gdi, 'int __stdcall GetDeviceCaps(H dc, int i)'),
    startDoc: f(gdi, 'int __stdcall StartDocW(H dc, DOCINFOW *d)'), endDoc: f(gdi, 'int __stdcall EndDoc(H dc)'), abort: f(gdi, 'int __stdcall AbortDoc(H dc)'), startPage: f(gdi, 'int __stdcall StartPage(H dc)'), endPage: f(gdi, 'int __stdcall EndPage(H dc)'),
    dib: f(gdi, 'int __stdcall StretchDIBits(H dc, int x, int y, int w, int h, int sx, int sy, int sw, int sh, void *bits, void *info, uint32_t use, uint32_t rop)'), mode: f(gdi, 'int __stdcall SetStretchBltMode(H dc, int m)'),
    stock: f(gdi, 'H __stdcall GetStockObject(int i)'), select: f(gdi, 'H __stdcall SelectObject(H dc, H o)'), del: f(gdi, 'int __stdcall DeleteObject(H o)'), poly: f(gdi, 'int __stdcall PolyPolygon(H dc, void *p, void *n, int c)'),
    font: f(gdi, 'H __stdcall CreateFontW(int h, int w, int e, int o, int wt, uint32_t i, uint32_t u, uint32_t s, uint32_t cs, uint32_t op, uint32_t cp, uint32_t q, uint32_t pf, str16 face)'), colour: f(gdi, 'uint32_t __stdcall SetTextColor(H dc, uint32_t c)'), bk: f(gdi, 'int __stdcall SetBkMode(H dc, int m)'), text: f(gdi, 'int __stdcall TextOutW(H dc, int x, int y, str16 s, int n)'),
  });
}
let job = null;
const fail = what => { throw new Error(`${what} (Windows error ${g.err()}).`); };
function drop(abort) { if (!job) return; const j = job; job = null; if (j.started) (abort ? g.abort : g.endDoc)(j.dc); g.deleteDC(j.dc); }

const ops = {
  // What Windows reports about a printer. Many card printer drivers only report whether it is connected.
  status({ device }) {
    const a = api(), h = [0]; if (!a.open(device, h, null)) return { flags: 0, offline: true, jobs: 0 };
    try { const need = [0]; a.getP(h[0], 2, null, 0, need); if (!need[0]) return null; const b = Buffer.alloc(need[0]); if (!a.getP(h[0], 2, b, b.length, need)) return null; const p = koffi.sizeof('void *'), at = p * 13; return { flags: b.readUInt32LE(at + 20), offline: !!(b.readUInt32LE(at) & 0x400), jobs: b.readUInt32LE(at + 24) }; } finally { a.closeP(h[0]); }
  },
  open({ device, landscape, duplex, name, out }) {
    const a = api(); drop(true);
    if (!device) { const n = [256], b = Buffer.alloc(512); if (!a.defaultPrinter(b, n)) throw new Error('Windows has no default printer. Choose one in the print window.'); device = b.toString('utf16le').split('\0')[0]; }
    const h = [0]; if (!a.open(device, h, null)) throw new Error(`Windows could not open the printer "${device}".`); let dm, two;
    try {
      const n = a.props(0, h[0], device, null, null, 0); if (n < 156) fail('The printer driver did not give its settings'); dm = Buffer.alloc(n + 64); if (a.props(0, h[0], device, dm, null, 2) < 0) fail('The printer driver did not give its settings');
      two = a.caps(device, null, 7, null, null) === 1;
      // Keep every setting made in the driver, changing only orientation and sides, and let the driver check the result.
      const dv = dm.readUInt32LE(72); dm.writeUInt32LE((dv | 1 | (two ? 0x1000 : 0)) >>> 0, 72); dm.writeInt16LE(landscape ? 2 : 1, 76); if (two) dm.writeInt16LE(duplex ? 2 : 1, 94); const ok = Buffer.alloc(dm.length); if (a.props(0, h[0], device, ok, dm, 10) >= 0) dm = ok;
    } finally { a.closeP(h[0]); }
    const dc = a.createDC('WINSPOOL', device, null, dm); if (!dc) fail('The printer could not be started'); job = { dc, name: name || 'Cards', out: out || null, started: false };
    const c = i => a.dev(dc, i); return { device, w: c(8), h: c(10), dpiX: c(88), dpiY: c(90), offX: c(112), offY: c(113), duplex: two };
  },
  page({ x, y, w, h, bits, rects, text }) {
    const a = g; if (!job) throw new Error('The print job has ended.');
    if (!job.started) { if (a.startDoc(job.dc, { cbSize: koffi.sizeof(a.DOCINFO), name: job.name, out: job.out, type: null, flags: 0 }) <= 0) fail('Windows did not accept the print job'); job.started = true; }
    if (a.startPage(job.dc) <= 0) fail('The printer did not start the card');
    const bi = Buffer.alloc(40); bi.writeUInt32LE(40, 0); bi.writeInt32LE(w, 4); bi.writeInt32LE(-h, 8); bi.writeUInt16LE(1, 12); bi.writeUInt16LE(24, 14); a.mode(job.dc, 3);
    const r = a.dib(job.dc, x, y, w, h, 0, 0, w, h, Buffer.from(bits.buffer, bits.byteOffset, bits.byteLength), bi, 0, 0x00cc0020); if (r === 0 || r === -1) fail('The picture could not be sent to the printer');
    if (rects?.length) {
      const pen = a.select(job.dc, a.stock(8)), brush = a.select(job.dc, a.stock(4)), N = 400; // no outline, solid black
      for (let i = 0; i < rects.length; i += N * 4) { const n = Math.min(N, (rects.length - i) / 4), p = Buffer.alloc(n * 32), c = Buffer.alloc(n * 4); for (let k = 0; k < n; k++) { const [l, t, R, b] = rects.subarray(i + k * 4, i + k * 4 + 4); [l, t, R, t, R, b, l, b].forEach((v, m) => p.writeInt32LE(v + (m % 2 ? y : x), k * 32 + m * 4)); c.writeInt32LE(4, k * 4); } if (!a.poly(job.dc, p, c, n)) fail('The black shapes could not be sent to the printer'); }
      a.select(job.dc, pen); a.select(job.dc, brush);
    }
    if (text?.length) { const ft = a.font(-14, 0, 0, 0, 400, 0, 0, 0, 0, 4, 0, 3, 0, 'Arial'), old = a.select(job.dc, ft); a.colour(job.dc, 0); a.bk(job.dc, 1); text.forEach((s, i) => { if (!a.text(job.dc, 12, 12 + i * 22, s, s.length)) fail('The stripe data could not be sent to the printer'); }); a.select(job.dc, old); a.del(ft); }
    if (a.endPage(job.dc) <= 0) fail('The printer did not finish the card'); return true;
  },
  close({ abort }) { drop(abort); return true; },
};
parentPort.on('message', m => { try { parentPort.postMessage({ id: m.id, ok: ops[m.op](m) }); } catch (e) { if (m.op === 'page') try { drop(true); } catch { /* already gone */ } parentPort.postMessage({ id: m.id, error: e.message }); } });
