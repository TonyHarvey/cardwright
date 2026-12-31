// Reads ID-ALL designs: .cardTemplate, .cardModel and unlocked .card files.
//
// These are plain zip files. design/items.xml lists every object, positioned in hundredths of a millimetre,
// and pictures sit beside it. The layout was worked out from files saved by the program itself.
// Designs that cardPresso has locked are not opened; previewDoc() uses the preview picture that it leaves readable.
import { unzipSync, strFromU8 } from 'fflate';
import { zipDirectory, sniff, toDataUrl, MIME } from './bytes.js';
import { newDoc, newLayout, newObject, uid } from './model.js';
import { BARCODES, barcodeMatrix, is2D } from './render.js';

const LIMIT = 200e6;
const read = (b, want) => { let total = 0; return unzipSync(b, { filter: f => { if (!want(f.name)) return false; total += f.originalSize; if (total > LIMIT) throw new Error('This file is too large to open.'); return true; } }); };
const names = b => { try { return sniff(b) === 'zip' ? zipDirectory(b) : []; } catch { return []; } };
export const isIdAll = b => { const d = names(b); return d.some(e => e.name === 'design/items.xml' && !e.encrypted); };

// Flattens <item> to { 'position/pos1/x': '0', … }.
function flat(el) { const o = {}, go = (n, p) => { for (const c of n.children) { const q = p ? `${p}/${c.localName}` : c.localName; if (!c.children.length) o[q] = c.textContent; else { const t = [...c.childNodes].filter(x => x.nodeType === 3).map(x => x.nodeValue).join('').trim(); if (t) o[q] = t; go(c, q); } } }; go(el, ''); return o; }
const xml = (z, n) => { if (!z[n]) return null; const d = new DOMParser().parseFromString(strFromU8(z[n]), 'application/xml'); return d.getElementsByTagName('parsererror').length ? null : d.documentElement; };
// #rrggbb, or #aarrggbb with alpha first. Returns '' when nothing should be drawn.
export function tint(v) { v = String(v || '').trim(); let m; if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase(); if ((m = /^#([0-9a-f]{2})([0-9a-f]{6})$/i.exec(v))) return m[1] === '00' ? '' : `#${m[2].toLowerCase()}`; return { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff' }[v.toLowerCase()] || ''; }
const CODES = { CODE128: 'code128', CODE39: 'code39', CODE93: 'code93', QRCODE: 'qrcode', DATAMATRIX: 'datamatrix', PDF417: 'pdf417', AZTEC: 'azteccode', EAN13: 'ean13', EAN8: 'ean8', UPCA: 'upca', ITF: 'interleaved2of5', ITF14: 'itf14', CODABAR: 'rationalizedCodabar', MSI: 'msi', GS1128: 'gs1-128', EAN128: 'gs1-128' };
const SHAPES = { rectangle: ['rect', 'rect'], roundrectangle: ['rect', 'rect'], circle: ['ellipse'], ellipse: ['ellipse'], triangle: ['rect', 'peak'], diamond: ['rect', 'diamond'], pentagon: ['rect', 'pentagon'], hexagon: ['rect', 'hexagon'], octagon: ['rect', 'octagon'], star: ['rect', 'star'], line: ['line'] };

// Vector artwork: give it a size, and the colour chosen in the design.
function vector(bytes, colour) {
  const d = new DOMParser().parseFromString(strFromU8(bytes), 'image/svg+xml'), s = d.documentElement; if (s.localName !== 'svg') return '';
  for (const n of [...s.querySelectorAll('script,foreignObject')]) n.remove();
  const vb = (s.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number), w = vb[2] || parseFloat(s.getAttribute('width')) || 100, h = vb[3] || parseFloat(s.getAttribute('height')) || 100;
  s.setAttribute('width', w); s.setAttribute('height', h); if (!s.hasAttribute('viewBox')) s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (colour) { const st = d.createElementNS('http://www.w3.org/2000/svg', 'style'); st.textContent = `path:not([fill="none"]),rect:not([fill="none"]),circle:not([fill="none"]),ellipse:not([fill="none"]),polygon:not([fill="none"]),text{fill:${colour}!important}`; s.append(st); }
  return `data:image/svg+xml;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(new XMLSerializer().serializeToString(d)).reduce((a, c) => (a.push(c), a), [])))}`;
}

export function importIdAll(bytes, name) {
  const z = read(bytes, n => /^design\//.test(n) || n === 'encoding/encoding.xml'), root = xml(z, 'design/items.xml'); if (!root) throw new Error('The design in this file is damaged.');
  const doc = newDoc(), notes = new Set(), assets = new Map(); doc.name = name.replace(/\.[^.]+$/, ''); let mapped = 0;
  const asset = (path, colour) => {
    const key = `${path}|${colour || ''}`; if (assets.has(key)) return assets.get(key); const b = z[path]; let id = '';
    if (b) { const k = sniff(b), url = /<svg[\s>]/i.test(strFromU8(b.subarray(0, 2000))) ? vector(b, colour) : MIME[k] ? toDataUrl(b, MIME[k]) : ''; if (url) { id = uid(); doc.assets[id] = { name: path.split('/').pop(), url }; } }
    if (!id) notes.add('A picture in the file could not be read.'); assets.set(key, id); return id;
  };
  const layouts = [...(xml(z, 'design/layouts.xml')?.children || [])].map(l => ({ id: l.getAttribute('ID'), name: flat(l)['layout/name'] })).filter(l => l.id); if (!layouts.length) layouts.push({ id: 'L1', name: 'Layout 1' });
  doc.layouts = layouts.map(l => newLayout(l.name || l.id)); let sized = false;
  for (const el of root.children) {
    const p = flat(el), num = (k, d = NaN) => { const v = parseFloat(p[k]); return Number.isFinite(v) ? v : d; }, type = p['item/type'] || '', side = +p['item/side'] === 8192 ? 1 : 0;
    const x1 = num('position/pos1/x') / 100, y1 = num('position/pos1/y') / 100, x2 = num('position/pos2/x') / 100, y2 = num('position/pos2/y') / 100; if ([x1, y1, x2, y2].some(Number.isNaN)) continue;
    const where = doc.layouts.filter((_, i) => p['item/layout'] === '*' || p['item/layout'] === layouts[i].id), put = o => { for (const [i, l] of where.entries()) l.sides[side].objects.push(i ? { ...structuredClone(o), id: uid() } : o); mapped++; };
    const base = { name: (p['item/userID'] || '').slice(0, 60) || undefined, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(0.3, Math.abs(x2 - x1)), h: Math.max(0.3, Math.abs(y2 - y1)), rot: num('rotation/angle', 0), opacity: Math.min(1, Math.max(0, num('item/opacity', 100) / 100)), hidden: p['item/hidden'] === 'true' };
    for (const k of ['x', 'y', 'w', 'h']) base[k] = Math.round(base[k] * 100) / 100; if (!base.name) delete base.name;
    const solid = tint(p['fill/type/solid/color']), filled = p['fill/type'] === 'solid' || (p['fill/type'] === undefined && solid) ? solid : '', pen = p['line/style'] && p['line/style'] !== 'NoPen' ? tint(p['line/color']) : '', line = pen ? { stroke: pen, strokeW: Math.round(num('line/width', 20)) / 100 } : { strokeW: 0 };
    if (type === 'background') {
      if (!sized) { doc.card.w = base.w; doc.card.h = base.h; sized = true; }
      const kind = p['background/type'], colour = tint(p['background/type/solid/color']); if (kind === 'solid') for (const l of where) l.sides[side].bg = colour || '#ffffff';
      const a = kind === 'picture' && p['imageAcquisition/picture/data'] && asset(p['imageAcquisition/picture/data']); if (a) put(newObject('image', { ...base, name: 'Background', asset: a, fit: p['imageAcquisition/picture/canDistort'] === 'false' ? 'cover' : 'stretch', locked: true })); continue;
    }
    // Stripe, chip and antenna areas belong to the blank card. They are shown while designing and never print.
    if (p['item/print'] === 'no' || /^(magband|chip|contact|antenna|rfid)/i.test(type)) { put(newObject('rect', { ...base, name: /mag/i.test(type) ? 'Magnetic stripe area' : 'Chip area', fill: '#5c6068', opacity: 0.35, locked: true, guide: true })); continue; }
    let words = p['data/final'] ?? ''; const field = p['source/database/field'] || p['source/database/fieldName'] || p['source/field'] || p['source/fieldName'], kind = p['source/dataType/ID'];
    if (field) { words = `{${field.replace(/[{}|]/g, '')}}`; if (!doc.data.columns.includes(field)) doc.data.columns.push(field); }
    else if (kind === 'COUNTER' || p['source/type'] === 'printcounter') words = '{#}';
    else if (words.includes('{')) notes.add('Text containing { or } may be read as a field name.');
    if (type === 'text') {
      const st = p['font/style'] || '', auto = !(num('font/pointSize') > 0), h = p['alignment/horizontalAlignment'], v = p['alignment/verticalAlignment'], cap = p['font/capitalization'];
      if (cap === 'AllUppercase') words = field ? words.replace(/}$/, '|upper}') : words.toUpperCase(); else if (cap === 'AllLowercase') words = field ? words.replace(/}$/, '|lower}') : words.toLowerCase(); if (p['font/strikeOut'] === 'true') notes.add('Struck-out text is shown without the line through it.');
      put(newObject('text', { ...base, ...line, text: words, font: p['font/family'] || 'Arial', size: auto ? 12 : num('font/pointSize'), fit: auto ? 'fill' : base.h > 2.2 * num('font/pointSize') * 25.4 / 72 * 1.15 ? 'wrapshrink' : 'wrap', lineHeight: 1.15, bold: /bold/i.test(st), italic: /italic|oblique/i.test(st), underline: p['font/underline'] === 'true', color: tint(p['font/color']) || '#000000', bg: filled, align: /Right/.test(h) ? 'right' : /Left/.test(h) ? 'left' : 'center', valign: /Top/.test(v) ? 'top' : /Bottom/.test(v) ? 'bottom' : 'middle' }));
    } else if (/^barcode/i.test(type)) {
      const s = String(p['barcode/symbol'] || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), bcid = CODES[s] || (BARCODES[s.toLowerCase()] ? s.toLowerCase() : ''); if (!bcid) notes.add(`The barcode type ${p['barcode/symbol']} is not supported, so Code 128 or a QR code is used.`);
      const colour = tint(p['font/color']) || '#000000', code = bcid || (p['barcode/type'] === '2D' ? 'qrcode' : 'code128');
      // ID-ALL fills the box edge to edge. Widen it a little where that lets the bars stay as thick, with a clear margin each side.
      if (!is2D(code) && !/\{/.test(words) && base.rot % 180 === 0) { const m = barcodeMatrix(code, words), dots = 300 / 25.4, full = m.cols && Math.round(base.w * dots / m.cols), w = (m.cols + 4) * full / dots; if (full >= 1 && w > base.w && w < base.w * 1.15) { base.x = Math.round((base.x - (w - base.w) / 2) * 100) / 100; base.w = Math.ceil(w * 100 + 5) / 100; } }
      put(newObject('barcode', { ...base, bcid: code, text: words, showText: p['barcode/HUMANEX'] !== 'NONE', color: colour, bg: filled, panel: colour === '#000000' ? 'black' : 'colour' }));
    } else if (p["clipart/image/data"] && p['fill/type'] === 'none' && !pen) continue; // switched off in the original
    else if (p['clipart/image/data']) put(newObject('image', { ...base, asset: asset(p['clipart/image/data'], filled), fit: 'stretch', ...line }));
    else if (type === 'image' || p['imageAcquisition/picture/data']) {
      const a = p['imageAcquisition/picture/data'] ? asset(p['imageAcquisition/picture/data']) : '', c = String(p['clipping/shape'] || '').toLowerCase();
      put(newObject('image', { ...base, asset: a, src: field ? words : '', fit: { 0: 'stretch', 2: 'cover' }[p['image/fitOption']] || 'contain', shape: /circle|ellipse/.test(c) ? 'ellipse' : ['hexagon', 'star'].includes(c) ? c : 'rect', radius: c === 'roundrectangle' ? 3 : 0, ...line }));
    } else if (p['clipping/shape'] || /rectangle|circle|shape|line/i.test(type)) {
      const [t, form] = SHAPES[String(p['clipping/shape'] || type).toLowerCase()] || ['rect', 'rect'];
      if (t === 'line') { const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy); put(newObject('line', { ...base, x: (x1 + x2 - len) / 2, y: (y1 + y2) / 2 - 0.5, w: Math.max(0.3, len), h: 1, rot: base.rot + Math.atan2(dy, dx) * 180 / Math.PI, stroke: pen || '#000000', strokeW: line.strokeW || 0.2 })); }
      else put(newObject(t, { ...base, ...(form ? { form } : {}), fill: filled, radius: /^round/i.test(p['clipping/shape']) ? Math.min(base.w, base.h) / 2 : 0, ...line }));
    } else notes.add(`An object of a kind Cardwright does not have (${type || 'unknown'}) was left out.`);
  }
  doc.twoSided = doc.layouts.some(l => l.sides[1].objects.some(o => !o.guide) || l.sides[1].bg !== '#ffffff');
  if (/activeTags/.test(z['encoding/encoding.xml'] ? strFromU8(z['encoding/encoding.xml']) : '') && /tag|magnetic|chip/i.test(strFromU8(z['encoding/encoding.xml']))) notes.add('This design also encodes the card. Set that up again under Tools, Encode cards.');
  return { doc, mapped, notes: [...notes] };
}

// The readable preview pictures inside a design, front first.
export function previews(bytes) {
  const all = names(bytes).filter(e => !e.encrypted && /(^|\/)thumbnail[^/]*\.(jpe?g|png)$/i.test(e.name)), best = back => all.filter(e => /back/i.test(e.name) === back).sort((a, b) => b.size - a.size)[0]?.name, want = [best(false), best(true)];
  const z = read(bytes, n => want.includes(n)); return want.map(n => { const b = n && z[n], k = b && sniff(b); return b && MIME[k] ? toDataUrl(b, MIME[k]) : ''; });
}
// For a locked design: its preview, faded, locked and never printed, ready to build over.
export async function previewDoc(bytes, name) {
  const p = previews(bytes); if (!p[0]) return null; const doc = newDoc(); doc.name = name.replace(/\.[^.]+$/, '');
  for (const [i, url] of p.entries()) { if (!url) continue; const im = new Image(); im.src = url; await im.decode(); if (!i && im.naturalHeight > im.naturalWidth) [doc.card.w, doc.card.h] = [doc.card.h, doc.card.w]; const id = uid(); doc.assets[id] = { name: 'preview', url }; doc.layouts[0].sides[i].objects.push(newObject('image', { name: 'Old card, for tracing', asset: id, x: 0, y: 0, w: doc.card.w, h: doc.card.h, fit: 'contain', opacity: 0.5, locked: true, guide: true })); if (i) doc.twoSided = true; }
  return doc;
}
