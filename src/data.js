// Record sources: CSV/TSV, Excel .xlsx, SQLite and Microsoft Access. Files are only ever read.
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm';
import MDBReader from 'mdb-reader';
import { Buffer } from 'buffer';
import { readXls } from './xls.js';
import { sniff, unzip, decodeText, carveImages, toDataUrl, MIME } from './bytes.js';

export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const head = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '');
  const sep = [',', ';', '\t', '|'].map(s => [head.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}
export function toCsv(columns, rows) {
  // A leading apostrophe stops spreadsheets running a cell as a formula.
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && !/^[+-]?[\d.]+$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + [columns, ...rows.map(r => columns.map(c => r[c]))].map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}
function tableFromRows(name, rows) {
  const seen = new Set();
  const columns = (rows[0] || []).map((c, i) => { let n = String(c ?? '').trim().replace(/[{}|]/g, '') || `Column ${i + 1}`, b = n, j = 2; while (seen.has(n)) n = `${b} ${j++}`; seen.add(n); return n; });
  return { name, columns, rows: rows.slice(1).map(r => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? '']))) };
}

const xml = b => new DOMParser().parseFromString(decodeText(b), 'application/xml');
const all = (n, t) => [...n.getElementsByTagNameNS('*', t)];
function readXlsx(bytes) {
  const z = unzip(bytes), wb = xml(z['xl/workbook.xml']);
  const rels = Object.fromEntries(all(xml(z['xl/_rels/workbook.xml.rels']), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const text = n => all(n, 't').filter(t => !t.closest('rPh')).map(t => t.textContent).join('');
  const shared = z['xl/sharedStrings.xml'] ? all(xml(z['xl/sharedStrings.xml']), 'si').map(text) : [];
  let dates = [];
  if (z['xl/styles.xml']) {
    const s = xml(z['xl/styles.xml']);
    const custom = Object.fromEntries(all(s, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
    dates = all(all(s, 'cellXfs')[0] || s, 'xf').map(x => { const id = +x.getAttribute('numFmtId'); return (id >= 14 && id <= 17) || id === 22 || /[dy]/i.test((custom[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')); });
  }
  const off = all(wb, 'workbookPr')[0]?.getAttribute('date1904') === '1' ? 1462 : 0;
  return all(wb, 'sheet').map(s => {
    const t = rels[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')];
    const part = t && z[t.startsWith('/') ? t.slice(1) : 'xl/' + t];
    const rows = !part ? [] : all(xml(part), 'row').map(r => {
      const out = [];
      all(r, 'c').forEach((c, i) => {
        const ref = /^[A-Z]+/.exec(c.getAttribute('r') || '')?.[0], col = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : i;
        const v = all(c, 'v')[0]?.textContent ?? '', ty = c.getAttribute('t');
        out[col] = ty === 's' ? shared[+v] ?? '' : ty === 'inlineStr' ? text(c) : ty === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : ty === 'str' || ty === 'e' ? v
          : v !== '' && dates[+c.getAttribute('s')] ? new Date((+v + off - 25569) * 864e5).toISOString().slice(0, 10) : v !== '' && /e/i.test(v) ? String(+v) : v;
      });
      return Array.from(out, x => x ?? '');
    }).filter(r => r.some(c => c !== ''));
    return tableFromRows(s.getAttribute('name'), rows);
  }).filter(t => t.columns.length);
}

// Database cells: blobs that hold a picture become pictures, including ones wrapped in Access OLE headers.
export function cell(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (ArrayBuffer.isView(v)) {
    const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength), k = sniff(b);
    if (MIME[k]) return toDataUrl(b, MIME[k]);
    const f = carveImages(b, 1)[0];
    return f ? toDataUrl(f.bytes, MIME[f.kind]) : `(${b.length} bytes)`;
  }
  if (Array.isArray(v)) { const f = v.find(a => a?.data); return f ? cell(f.data) : ''; }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}
let SQL;
export async function readSqlite(bytes) {
  SQL ??= await initSqlJs({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) });
  const db = new SQL.Database(bytes);
  try {
    const names = (db.exec("select name from sqlite_master where type in ('table','view') and name not like 'sqlite_%' order by name")[0]?.values || []).map(r => r[0]);
    return names.map(n => {
      const q = db.prepare(`select * from "${n.replace(/"/g, '""')}"`), columns = q.getColumnNames(), rows = [];
      while (q.step()) { const r = q.get(); rows.push(Object.fromEntries(columns.map((c, i) => [c, cell(r[i])]))); }
      q.free(); return { name: n, columns, rows };
    });
  } finally { db.close(); }
}
function readAccess(bytes, password) {
  const db = new MDBReader(Buffer.from(bytes), password ? { password } : undefined);
  return db.getTableNames().map(n => {
    const t = db.getTable(n), columns = t.getColumnNames();
    return { name: n, columns, rows: t.getData().map(r => Object.fromEntries(columns.map(c => [c, cell(r[c])]))) };
  });
}
export async function readTables(bytes, name = '', password) {
  const k = sniff(bytes);
  if (k === 'zip') return readXlsx(bytes);
  if (k === 'sqlite') return readSqlite(bytes);
  if (k === 'access') return readAccess(bytes, password);
  if (k === 'ole') return readXls(bytes).map(s => tableFromRows(s.name, s.rows));
  if (k !== 'text' && k !== 'json' && k !== 'xml' && k !== 'binary') throw new Error('That file is not a CSV, Excel, SQLite or Access file.');
  if (k === 'binary' && !(bytes[0] === 0xff && bytes[1] === 0xfe)) throw new Error('That file is not a CSV, Excel, SQLite or Access file.');
  return [tableFromRows(name.replace(/\.[^.]+$/, '') || 'Records', parseCsv(decodeText(bytes)))];
}
