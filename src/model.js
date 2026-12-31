// Document model. All geometry is in millimetres, measured from the card's top-left corner.
export const FORMATS = {
  'CR80 (standard, 85.6 × 54)': [85.6, 53.98, 3.18],
  'CR79 (83.9 × 51)': [83.9, 51, 3.18],
  'CR100 (98.5 × 67)': [98.5, 67, 3.18],
  'Event badge (86 × 124)': [86, 124, 3],
  'Key tag (54 × 28)': [54, 28, 3],
};
export const uid = () => Math.random().toString(36).slice(2, 10);
export const PT = 25.4 / 72;

// The number {counter} shows while designing. A print run gives each card its own.
let counterNext = 1;
export const setCounter = n => { counterNext = n; };

// Set by script.js. Returns the record with any scripted fields added.
let compute = (doc, row) => row;
export const setCompute = f => { compute = f; };
export const fullRow = (doc, row, index = 0) => (row ? compute(doc, row, index) : row);

export const newLayout = (name, match = '') => ({ id: uid(), name, match, sides: [{ bg: '#ffffff', objects: [] }, { bg: '#ffffff', objects: [] }] });
export function layoutIndex(doc, row, index = 0) {
  if (!doc.layoutField || !row) return -1;
  row = fullRow(doc, row, index);
  const v = String(row[doc.layoutField] ?? '').trim().toLowerCase();
  return doc.layouts.findIndex(l => l.match.split(',').some(m => m.trim() !== '' && m.trim().toLowerCase() === v));
}
// Records that match no layout use the first one.
export const layoutFor = (doc, row, index) => doc.layouts[Math.max(0, layoutIndex(doc, row, index))];

export function newDoc() {
  return {
    app: 'cardwright', version: 1, name: 'Untitled card',
    card: { w: 85.6, h: 53.98, r: 3.18 },
    twoSided: false,
    layouts: [newLayout('Layout 1')], // a record uses the first layout whose "match" equals its layoutField value
    layoutField: '', script: '', // see script.js
    encode: { kind: 'none', value: '', block: 4, hex: false },
    counter: 1, // the next number {counter} prints; it moves on after each print run
    cardType: 'plain', // plain, mag, chip or both: shows the areas to keep clear

    data: { columns: [], rows: [] },
    mag: ['', '', ''],
    assets: {}, // id -> { name, url } where url is a data: URL
  };
}

const BASE = { x: 10, y: 10, w: 30, h: 10, rot: 0, opacity: 1, locked: false, hidden: false, panel: 'colour', guide: false, cond: { field: '', op: 'eq', value: '' } };
const TYPES = {
  text: { w: 45, h: 7, text: 'Text', font: 'Arial', size: 12, bold: false, italic: false, underline: false, color: '#16181d', color2: '', spacing: 0, curve: 0, align: 'left', valign: 'middle', fit: 'shrink', lineHeight: 1.15, bg: '', stroke: '#16181d', strokeW: 0, pad: 0 },
  image: { w: 25, h: 32, asset: '', src: '', fit: 'cover', shape: 'rect', radius: 0, fx: 0.5, fy: 0.5, zoom: 1, gray: false, stroke: '#16181d', strokeW: 0 },
  rect: { w: 30, h: 15, fill: '#1f3a8a', fill2: '', gradAngle: 0, stroke: '#16181d', strokeW: 0, radius: 0, form: 'rect' },
  ellipse: { w: 15, h: 15, fill: '#1f3a8a', fill2: '', gradAngle: 0, stroke: '#16181d', strokeW: 0 },
  line: { w: 40, h: 2, stroke: '#16181d', strokeW: 0.5 },
  barcode: { w: 45, h: 12, bcid: 'code128', text: '12345678', showText: true, color: '#000000', bg: '#ffffff' },
};
// Which ribbon panel prints the object. Overlay and UV are kept off the colour image and output separately.
export const PANELS = { colour: 'Colour (YMC)', black: 'Black resin (K)', overlay: 'Overlay / varnish', uv: 'UV fluorescent (F)' };
export const FORMS = { rect: 'Rectangle', triangle: 'Triangle', peak: 'Triangle, full height', diamond: 'Diamond', pentagon: 'Pentagon', hexagon: 'Hexagon', octagon: 'Octagon', star: 'Star', arrow: 'Arrow', chevron: 'Chevron', heart: 'Heart', shield: 'Shield', cross: 'Cross' };
export const LABELS = { text: 'Text', image: 'Image', rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', barcode: 'Barcode' };
export function newObject(type, props = {}) {
  return { id: uid(), type, name: LABELS[type], ...structuredClone(BASE), ...structuredClone(TYPES[type]), ...props };
}

// Bring a loaded document up to the current shape, dropping anything unusable.
export function normalise(raw) {
  if (!raw || raw.app !== 'cardwright' || !Array.isArray(raw.layouts) || !raw.layouts.length) throw new Error('This is not a Cardwright document.');
  const d = { ...newDoc(), ...raw };
  d.layouts = raw.layouts.map((l, n) => ({ ...newLayout(`Layout ${n + 1}`), ...l, sides: [0, 1].map(i => {
    const s = l.sides?.[i] || {};
    return { bg: s.bg || '#ffffff', objects: (s.objects || []).filter(o => TYPES[o.type]).map(o => ({ ...newObject(o.type), ...o })) };
  }) }));
  return d;
}

const pad = n => String(n).padStart(2, '0');
export function formatDate(v, fmt) {
  const s = String(v).trim();
  let y, m, d, x;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) [, y, m, d] = x;
  else if ((x = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(s))) [, d, m, y] = x; // day first
  else return s;
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const map = { YYYY: y, YY: String(y).slice(2), MMMM: names[m - 1] || '', MMM: (names[m - 1] || '').slice(0, 3), MM: pad(m), M: +m, DD: pad(d), D: +d };
  return fmt.replace(/YYYY|YY|MMMM|MMM|MM|M|DD|D/g, t => map[t]);
}

const FILTERS = {
  upper: v => v.toUpperCase(), lower: v => v.toLowerCase(),
  title: v => v.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()),
  trim: v => v.trim(), first: (v, n) => v.slice(0, +n || 1), last: (v, n) => v.slice(-(+n || 1)),
  default: (v, d) => v.trim() || d || '', replace: (v, a) => { const [x, y = ''] = (a || '').split(':'); return x ? v.replaceAll(x, y) : v; },
  if: (v, a) => { const [x, y = '', z = ''] = (a || '').split(':'); return v.trim().toLowerCase() === x.trim().toLowerCase() ? y : z; },
  mod10: v => { const d = v.replace(/\D/g, ''); let s = 0; [...d].reverse().forEach((c, i) => { let n = +c; if (i % 2 === 0) { n *= 2; if (n > 9) n -= 9; } s += n; }); return v + ((10 - (s % 10)) % 10); },
  num: (v, d) => { const n = parseFloat(String(v).replace(/[^\d.-]/g, '')), k = Math.max(0, Math.min(6, +d || 0)); return Number.isFinite(n) ? n.toLocaleString('en-GB', { minimumFractionDigits: k, maximumFractionDigits: k }) : v; },
  pad: (v, n) => v.padStart(+n || 0, '0'), date: (v, f) => formatDate(v, f || 'DD/MM/YYYY'),
};
// "{First name} {Surname|upper}", "{#|pad:6}" is the record number, "{today|date:DD/MM/YY}" the date.
export function merge(tpl, row, index = 0, missing) {
  return String(tpl ?? '').replace(/\{([^{}]+)\}/g, (all, expr) => {
    const [key, ...fs] = expr.split('|').map(s => s.trim());
    let v;
    if (row && Object.hasOwn(row, key)) v = row[key];
    else if (row) { const k = Object.keys(row).find(c => c.toLowerCase() === key.toLowerCase()); if (k !== undefined) v = row[k]; }
    if (v === undefined && key === '#') v = index + 1;
    if (v === undefined && key === 'counter') v = counterNext;
    if (v === undefined && key === 'today') { const t = new Date(); v = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; }
    if (v === undefined && key === 'time') { const t = new Date(); v = `${pad(t.getHours())}:${pad(t.getMinutes())}`; }
    if (v === undefined) { missing?.add(key); return row ? '' : all; }
    v = String(v ?? '');
    for (const f of fs) { const i = f.indexOf(':'); const n = i < 0 ? f : f.slice(0, i); if (Object.hasOwn(FILTERS, n)) v = FILTERS[n](v, i < 0 ? undefined : f.slice(i + 1)); }
    return v;
  });
}

export function isShown(o, row) {
  if (o.hidden) return false;
  if (!o.cond?.field || !row) return true;
  const v = String(row[o.cond.field] ?? '').trim().toLowerCase(), t = String(o.cond.value ?? '').trim().toLowerCase();
  return { eq: v === t, ne: v !== t, has: v.includes(t), set: v !== '', unset: v === '' }[o.cond.op] ?? true;
}

// ISO 7811 character sets and lengths. Counts exclude the start/end sentinels and check character.
export const TRACKS = [
  { max: 76, re: /^[ -_]*$/, bad: /[%?]/, note: 'Track 1 (IATA): up to 76 capitals, digits and symbols' },
  { max: 37, re: /^[0-9:<=>]*$/, bad: /$^/, note: 'Track 2 (ABA): up to 37 digits, with = as separator' },
  { max: 104, re: /^[0-9:<=>]*$/, bad: /$^/, note: 'Track 3: up to 104 digits, with = as separator' },
];
export function checkTrack(i, v) {
  const t = TRACKS[i];
  if (v.length > t.max) return `too long (${v.length}, limit ${t.max})`;
  if (!t.re.test(v) || t.bad.test(v)) return 'contains characters this track cannot hold';
  return '';
}
