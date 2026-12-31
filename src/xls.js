// Reader for old Excel workbooks (.xls, BIFF8: Excel 97 to 2003). Values only.
import CFB from 'cfb';
export function readXls(bytes) {
  const c = CFB.read(bytes, { type: 'array' }), f = CFB.find(c, 'Workbook'); if (!f) throw new Error('This .xls file is too old or damaged. Save it as .xlsx and try again.');
  const b = Uint8Array.from(f.content), v = new DataView(b.buffer), recs = [];
  for (let p = 0; p + 4 <= b.length;) { const t = v.getUint16(p, true), n = v.getUint16(p + 2, true); if (!t && !n) break; recs.push({ t, p: p + 4, n, at: p }); p += 4 + n; }
  if (recs[0]?.t !== 0x809 || v.getUint16(recs[0].p, true) !== 0x600) throw new Error('This .xls file is from before Excel 97. Save it as .xlsx and try again.');
  if (recs.some(r => r.t === 0x2f)) throw new Error('This workbook is password protected. Remove the password in Excel first.');
  // Strings may switch between 8 and 16 bit part-way through when they cross into a CONTINUE record.
  const sst = [], i0 = recs.findIndex(r => r.t === 0xfc);
  if (i0 >= 0) {
    const segs = [recs[i0]]; for (let i = i0 + 1; recs[i]?.t === 0x3c; i++) segs.push(recs[i]);
    let s = 0, p = segs[0].p + 8; const end = () => segs[s].p + segs[s].n, hop = () => { while (p >= end() && s < segs.length - 1) p = segs[++s].p; }, u8 = () => { hop(); return b[p++]; }, u16 = () => u8() | (u8() << 8), total = v.getUint32(segs[0].p + 4, true);
    for (let i = 0; i < total; i++) {
      let n = u16(), fl = u8(), wide = fl & 1, runs = fl & 8 ? u16() : 0, ext = fl & 4 ? u16() | (u16() << 16) : 0, o = '';
      while (n > 0) { if (p >= end()) { if (s === segs.length - 1) break; p = segs[++s].p; wide = b[p++] & 1; } o += String.fromCharCode(wide ? b[p] | (b[p + 1] << 8) : b[p]); p += wide ? 2 : 1; n--; }
      for (let k = runs * 4 + ext; k > 0; k--) u8(); sst.push(o);
    }
  }
  const str = (p, n8) => { const n = n8 ? b[p] : v.getUint16(p, true), q = p + (n8 ? 1 : 2), w = b[q] & 1; let o = ''; for (let i = 0; i < n; i++) o += String.fromCharCode(w ? v.getUint16(q + 1 + i * 2, true) : b[q + 1 + i]); return o; };
  const fm = {}, xf = []; let base = 0; const sheets = [];
  for (const r of recs) { if (r.t === 0x41e) fm[v.getUint16(r.p, true)] = str(r.p + 2); if (r.t === 0xe0) xf.push(v.getUint16(r.p + 2, true)); if (r.t === 0x22) base = v.getUint16(r.p, true) ? 1462 : 0; if (r.t === 0x85 && b[r.p + 5] === 0) sheets.push({ at: v.getUint32(r.p, true), name: str(r.p + 6, true) }); }
  const isDate = x => { const id = xf[x]; return (id >= 14 && id <= 17) || id === 22 || /[dy]/i.test((fm[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')); };
  const num = (n, x) => (isDate(x) ? new Date(Math.round((n + base - 25569) * 864e5)).toISOString().slice(0, 10) : String(+n.toPrecision(15)));
  const rk = p => { const r = v.getInt32(p, true); let n; if (r & 2) n = r >> 2; else { const d = new DataView(new ArrayBuffer(8)); d.setInt32(4, r & ~3, true); n = d.getFloat64(0, true); } return r & 1 ? n / 100 : n; };
  return sheets.map(sh => {
    const rows = []; let i = recs.findIndex(r => r.at === sh.at), depth = 0, wait = null; const set = (r, c, x) => ((rows[r] ??= [])[c] = x);
    for (; i >= 0 && i < recs.length; i++) {
      const { t, p, n } = recs[i]; if (t === 0x809) depth++; if (t === 0x0a && --depth === 0) break; if (depth !== 1) continue; const R = v.getUint16(p, true), C = v.getUint16(p + 2, true), X = n >= 6 ? v.getUint16(p + 4, true) : 0;
      if (t === 0xfd) set(R, C, sst[v.getUint32(p + 6, true)] ?? ''); else if (t === 0x203) set(R, C, num(v.getFloat64(p + 6, true), X)); else if (t === 0x27e) set(R, C, num(rk(p + 6), X)); else if (t === 0xbd) for (let k = 0; k < (n - 6) / 6; k++) set(R, C + k, num(rk(p + 6 + k * 6), v.getUint16(p + 4 + k * 6, true)));
      else if (t === 0x204) set(R, C, str(p + 6)); else if (t === 0x205) set(R, C, b[p + 7] ? '' : b[p + 6] ? 'TRUE' : 'FALSE');
      else if (t === 0x06) { if (v.getUint16(p + 12, true) !== 0xffff) set(R, C, num(v.getFloat64(p + 6, true), X)); else if (b[p + 6] === 0) wait = [R, C]; else if (b[p + 6] === 1) set(R, C, b[p + 8] ? 'TRUE' : 'FALSE'); } else if (t === 0x207 && wait) { set(...wait, str(p)); wait = null; }
    }
    return { name: sh.name, rows: Array.from(rows, r => Array.from(r || [], x => x ?? '')).filter(r => r.some(x => x !== '')) };
  }).filter(s => s.rows.length);
}
