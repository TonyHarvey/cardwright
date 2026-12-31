import { initScripts, scriptError } from './script.js';
import { installTools } from './tools.js';
import { PT, FORMS, fullRow, newDoc, newLayout, layoutIndex, newObject, normalise, uid, FORMATS, LABELS, PANELS, merge, TRACKS, checkTrack, setCounter } from './model.js';
import { checkSide, drawSide, drawObject, fontMissing, getImage, renderSide, resolveImage, BARCODES, is2D } from './render.js';
import { readTables, toCsv, parseCsv, cell } from './data.js';
import { canvasOf, adjust, removeBackground, faceCrop, findFace, crop } from './photo.js';
import { TEMPLATES, BACKGROUNDS, microtext, CLIPART, clipart } from './templates.js';
import { importCard } from './cardpresso.js';
import { isIdAll, importIdAll, previewDoc, previews } from './idall.js';
import { sniff, toDataUrl, MIME } from './bytes.js';
import { printerSettings, savePrinter, lastPrinter, isMagicard, testCard, printDirect } from './cardprint.js';
import { isLocked, lock, unlock, saveDoc, loadDoc, makePdf, makePdfBlob, makePngs, printCards, trackRows } from './output.js';

const $ = id => document.getElementById(id);
// Builds elements with text nodes only, so nothing from a file is ever treated as markup.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e;
}
const ICONS = {
  art: 'm12 3 2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100-4.400-4.300 6.100-.9z',
  tl: 'M4 6h16M4 12h10M4 18h13', tc: 'M4 6h16M7 12h10M5 18h14', tr: 'M4 6h16M10 12h10M7 18h13', vt: 'M4 4h16M9 8h6v9H9z', vm: 'M4 12h4M16 12h4M9 7h6v10H9z', vb: 'M4 20h16M9 7h6v9H9z', al: 'M4 4v16M8 7h12v4H8zM8 14h7v4H8z', ac: 'M12 4v3M12 11v3M12 18v2M5 7h14v4H5zM8 14h8v4H8z', ar: 'M20 4v16M4 7h12v4H4zM9 14h7v4H9z', at: 'M4 4h16M7 8h4v12H7zM14 8h4v7h-4z', am: 'M4 12h3M11 12h3M18 12h2M7 5h4v14H7zM14 8h4v8h-4z', ab: 'M4 20h16M7 4h4v12H7zM14 9h4v7h-4z', top: 'M12 20V8M7 12l5-5 5 5M5 4h14', low: 'M12 4v12M7 12l5 5 5-5M5 20h14', rl: 'M8 5 4 9l4 4M4 9h9a6 6 0 0 1 6 6v4', rr: 'm16 5 4 4-4 4M20 9h-9a6 6 0 0 0-6 6v4',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z', sign: 'M3 17c4 0 5-11 8-11s-2 11 1 11 2-5 4-5 1 5 5 4M3 21h18', back: 'M3 5h18v14H3zM3 10c4-3 6 3 10 0s5-1 8-1M3 15c4-3 6 3 10 0s5-1 8-1',
  text: 'M5 5h14M12 5v14M9 19h6', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01', photo: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4-5.500 8-5.500s7 1.500 8 5.500', rect: 'M4 6h16v12H4z', ellipse: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', line: 'M4 19 20 5',
  barcode: 'M4 5v14M7 5v14M10.500 5v14M13 5v14M17 5v14M20 5v14', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6M17 17h.01', undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  eye: 'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', off: 'M4 4l16 16M3 12s3-6 9-6c2 0 4 .7 5 1.600M21 12s-3 6-9 6c-1 0-2-.2-3-.5', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', open: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.500-1.800', up: 'm6 14 6-6 6 6', down: 'm6 10 6 6 6-6', left: 'm14 6-6 6 6 6', right: 'm10 6 6 6-6 6',
};
const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };
let toastT; function toast(m, ms = 3500) { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }

// ---------- State ----------
let path = '', style = null, secret = '', operator = false, grid = false, both = false, source = null;
let doc = newDoc(), lay = 0, side = 0, sel = new Set(), rec = -1, tab = 'object', dirty = false, handle = null;
let undo = [], redo = [], clip = [], last = '';
const cur = () => doc.layouts[lay] || doc.layouts[0];
const objs = () => cur().sides[side].objects, picked = () => objs().filter(o => sel.has(o.id)), row = () => doc.data.rows[rec] || null;
const snap = () => ({ json: JSON.stringify({ name: doc.name, card: doc.card, twoSided: doc.twoSided, layouts: doc.layouts, layoutField: doc.layoutField, script: doc.script, encode: doc.encode, mag: doc.mag, counter: doc.counter, cardType: doc.cardType }), data: doc.data, assets: doc.assets });
let base;
// Call after a change. Changes sharing a key within a second (dragging a slider, typing) undo as one step.
let lastAt = 0;
function commit(key = '') {
  const now = Date.now();
  if (!(key && key === last && now - lastAt < 1000)) { undo.push(base); if (undo.length > 150) undo.shift(); }
  base = snap(); redo = []; last = key; lastAt = now; dirty = true; autosave(); refreshTop(); draw();
}
function travel(from, to) {
  if (!from.length) return; to.push(base); base = from.pop(); Object.assign(doc, JSON.parse(base.json), { data: base.data, assets: base.assets });
  if (!doc.layouts[lay]) lay = 0; sel = new Set([...sel].filter(i => objs().some(o => o.id === i))); rec = Math.min(rec, doc.data.rows.length - 1); if (!doc.twoSided) side = 0; if (!doc.layouts[lay]) lay = 0; last = ''; dirty = true; autosave(); refresh();
}
function load(d, keep) { doc = d; path = ''; secret = ''; source = null; side = 0; sel.clear(); rec = d.data.rows.length ? 0 : -1; lay = Math.max(0, layoutIndex(d, row())); undo = []; redo = []; base = snap(); dirty = !!keep; handle = null; fit(); refresh(); if (keep) autosave(); if (d.script?.trim()) initScripts().then(() => { if (doc === d) refresh(); }); }
const setRows = rows => { doc.data = { ...doc.data, rows }; };

// Autosave to this browser only, for crash recovery.
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('cardwright', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
// Pictures are stored one by one and only written when they change, so typing never rewrites every photo.
const ME = uid(), PICS = IDBKeyRange.bound('a:', 'a:\uffff'); let saveT, kept = new Map();
function autosave() {
  clearTimeout(saveT); saveT = setTimeout(async () => {
    try {
      const tx = (await idb()).transaction('s', 'readwrite'), st = tx.objectStore('s'); if (secret) { st.delete('last'); st.delete(PICS); kept = new Map(); return; }
      const { assets, ...rest } = doc, q = st.get('last');
      q.onsuccess = () => {
        if (q.result?.owner !== ME) { st.delete(PICS); kept = new Map(); } // another window saved last, so write everything
        for (const id of kept.keys()) if (!assets[id]) { st.delete('a:' + id); kept.delete(id); }
        for (const [id, a] of Object.entries(assets)) if (kept.get(id) !== a) { st.put({ id, ...a }, 'a:' + id); kept.set(id, a); }
        st.put({ ...rest, owner: ME, unsaved: dirty, path }, 'last');
      };
      tx.onabort = () => { kept = new Map(); };
    } catch { /* storage unavailable */ }
  }, 1200);
}
let restored = null;
async function recall() {
  try {
    const st = (await idb()).transaction('s').objectStore('s'), get = q => new Promise((y, n) => { q.onsuccess = () => y(q.result); q.onerror = () => n(q.error); });
    const [d, pics] = await Promise.all([get(st.get('last')), get(st.getAll(PICS))]); if (!d) return d; const { owner, unsaved, path: at, ...rest } = d; restored = { unsaved: unsaved !== false, path: at || '' };
    return d.assets ? rest : { ...rest, assets: Object.fromEntries(pics.map(({ id, ...a }) => [id, a])) };
  } catch { return null; }
}

// ---------- Canvas ----------
const cv = $('cv'), cx = cv.getContext('2d'); let view = { z: 6, x: 0, y: 0 }, guides = [], queued = false;
const css = n => getComputedStyle(document.body).getPropertyValue(n);
// Front and back side by side. The side being edited keeps the origin; the other is drawn beside it.
const GAP = 7, pair = () => both && doc.twoSided && !operator, otherX = () => (side ? -1 : 1) * (doc.card.w + GAP);
function flip(s) { if (s === side) return; if (pair()) view.x += otherX() * view.z; side = s; sel.clear(); }
const mmAt = e => { let q = mm(local(e)); if (pair()) { const x = q[0] - otherX(); if (x >= 0 && x <= doc.card.w && q[1] >= 0 && q[1] <= doc.card.h) { flip(side ^ 1); refreshTop(); q = mm(local(e)); } } return q; };
function fit() { const r = cv.getBoundingClientRect(), wide = pair() ? doc.card.w * 2 + GAP : doc.card.w; view.z = Math.max(1, Math.min((r.width - 70) / wide, (r.height - 90) / doc.card.h, 16)); view.x = (r.width - wide * view.z) / 2 + (pair() && side ? (doc.card.w + GAP) * view.z : 0); view.y = (r.height - doc.card.h * view.z) / 2 - 8; draw(); }
function zoomBy(f, px, py) { const r = cv.getBoundingClientRect(); px ??= r.width / 2; py ??= r.height / 2; const z = Math.max(1, Math.min(60, view.z * f)); view.x = px - (px - view.x) * z / view.z; view.y = py - (py - view.y) * z / view.z; view.z = z; draw(); }
function draw() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
const corners = o => { const a = o.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), mx = o.x + o.w / 2, my = o.y + o.h / 2; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [mx + i * o.w / 2 * c - j * o.h / 2 * s, my + i * o.w / 2 * s + j * o.h / 2 * c]); };
const bbox = o => { const c = corners(o), xs = c.map(p => p[0]), ys = c.map(p => p[1]); return { x: Math.min(...xs), y: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) }; };
const scr = ([x, y]) => [x * view.z + view.x, y * view.z + view.y];
function paint() {
  queued = false; const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height);
  const k = view.z * d, W = doc.card.w * k, H = doc.card.h * k; cx.translate(view.x * d, view.y * d);
  cx.save(); cx.shadowColor = '#0005'; cx.shadowBlur = 16 * d; cx.shadowOffsetY = 4 * d; cx.fillStyle = '#fff'; cx.beginPath(); cx.roundRect(0, 0, W, H, doc.card.r * k); cx.fill(); cx.restore();
  cx.save(); cx.beginPath(); cx.roundRect(0, 0, W, H, doc.card.r * k); cx.clip();
  drawSide(cx, { doc, row: row(), index: Math.max(0, rec), k, editing: true, redraw: draw, layout: cur() }, side); cx.restore();
  zones(cx, k, side, d);
  if (pair()) { cx.save(); cx.translate(otherX() * k, 0); zones(cx, k, side ^ 1, d); cx.restore(); }
  if (pair()) {
    cx.save(); cx.translate(otherX() * k, 0); cx.save(); cx.shadowColor = '#0004'; cx.shadowBlur = 10 * d; cx.fillStyle = '#fff'; cx.beginPath(); cx.roundRect(0, 0, W, H, doc.card.r * k); cx.fill(); cx.restore();
    cx.beginPath(); cx.roundRect(0, 0, W, H, doc.card.r * k); cx.clip(); drawSide(cx, { doc, row: row(), index: Math.max(0, rec), k, editing: true, redraw: draw, layout: cur() }, side ^ 1); cx.restore();
    cx.save(); cx.setTransform(d, 0, 0, d, 0, 0); cx.font = '12px system-ui, sans-serif'; cx.textAlign = 'center'; cx.fillStyle = '#6b7078'; for (const i of [0, 1]) cx.fillText(i ? 'Back' : 'Front', view.x + ((i === side ? 0 : otherX()) + doc.card.w / 2) * view.z, view.y + doc.card.h * view.z + 20); cx.restore();
  }
  if (grid) { cx.save(); cx.setTransform(d, 0, 0, d, 0, 0); cx.fillStyle = '#7a808c'; const st = view.z < 5 ? 5 : 2.5; for (let x = st; x < doc.card.w; x += st) for (let y = st; y < doc.card.h; y += st) { const q = scr([x, y]); cx.fillRect(q[0] - 0.5, q[1] - 0.5, 1, 1); } cx.restore(); }
  cx.setTransform(d, 0, 0, d, 0, 0); cx.strokeStyle = cx.fillStyle = '#e0007a'; cx.lineWidth = 1;
  for (const g of guides) { cx.beginPath(); if (g.v !== undefined) { const x = scr([g.v, 0])[0]; cx.moveTo(x, 0); cx.lineTo(x, r.height); } else { const y = scr([0, g.h])[1]; cx.moveTo(0, y); cx.lineTo(r.width, y); } cx.stroke(); }
  for (const o of picked()) {
    const c = corners(o).map(scr); cx.lineWidth = 1.5; cx.beginPath(); c.forEach((p, i) => (i ? cx.lineTo(...p) : cx.moveTo(...p))); cx.closePath(); cx.stroke();
    if (sel.size === 1 && !o.locked) { for (const q of handles(o)) { cx.beginPath(); if (q.k === 'rot') cx.arc(...q.p, 5, 0, 7); else cx.rect(q.p[0] - 4.5, q.p[1] - 4.5, 9, 9); cx.fillStyle = '#fff'; cx.fill(); cx.stroke(); } }
  }
  rulers(r); placeQuick();
  if (drag?.type === 'band') { const { a, b } = drag; cx.setLineDash([4, 3]); cx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); cx.setLineDash([]); }
}
// Where a magnetic stripe or chip sits on the blank card, at the standard positions. Shown while designing only.
function zones(c, k, s, d) {
  const t = doc.cardType, land = doc.card.w >= doc.card.h, W = doc.card.w, H = doc.card.h, mark = (x, y, w, hh, l) => { c.save(); c.fillStyle = '#5c606855'; c.strokeStyle = '#3d4047'; c.setLineDash([4 * d, 3 * d]); c.lineWidth = d; c.beginPath(); c.roundRect(x * k, y * k, w * k, hh * k, k); c.fill(); c.stroke(); c.fillStyle = '#1d1f22'; c.font = `${Math.max(9 * d, 1.9 * k)}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l, (x + w / 2) * k, (y + hh / 2) * k); c.restore(); };
  if ((t === 'mag' || t === 'both') && s === 1) land ? mark(0, 4.200, W, 12.700, 'Magnetic stripe: keep clear') : mark(W - 16.900, 0, 12.700, H, 'Stripe');
  if ((t === 'chip' || t === 'both') && s === 0) land ? mark(9.500, 18.200, 13, 11.500, 'Chip') : mark(W - 29.700, 9.500, 11.500, 13, 'Chip');
}
// Millimetre rulers along the top and left, with the selection marked on them.
function rulers(r) {
  if (r.width < 620) return; const S = 18, z = view.z, st = z > 14 ? 1 : z > 5 ? 5 : 10, dark = matchMedia('(prefers-color-scheme: dark)').matches, b = picked().map(bbox); cx.save(); cx.lineWidth = 1; cx.font = '9px system-ui, sans-serif'; cx.fillStyle = dark ? '#1d1f22' : '#eceef0'; cx.fillRect(0, 0, r.width, S); cx.fillRect(0, 0, S, r.height);
  if (b.length) { const x = Math.min(...b.map(q => q.x)) * z + view.x, y = Math.min(...b.map(q => q.y)) * z + view.y, X = Math.max(...b.map(q => q.r)) * z + view.x, Y = Math.max(...b.map(q => q.b)) * z + view.y; cx.fillStyle = dark ? '#6b1f49' : '#f7c6df'; cx.fillRect(Math.max(S, x), 0, X - Math.max(S, x), S); cx.fillRect(0, Math.max(S, y), S, Y - Math.max(S, y)); }
  cx.strokeStyle = dark ? '#5a5f67' : '#a4a9b1'; cx.fillStyle = dark ? '#a2a6ae' : '#5c6068'; cx.beginPath();
  for (let m = Math.ceil((S - view.x) / z / st) * st; m * z + view.x < r.width; m += st) { const x = Math.round(m * z + view.x) + 0.5, big = m % 10 === 0; cx.moveTo(x, S); cx.lineTo(x, big ? 4 : S - 4); if (big) cx.fillText(m, x + 2, 9); }
  for (let m = Math.ceil((S - view.y) / z / st) * st; m * z + view.y < r.height; m += st) { const y = Math.round(m * z + view.y) + 0.5, big = m % 10 === 0; cx.moveTo(S, y); cx.lineTo(big ? 4 : S - 4, y); if (big) { cx.save(); cx.translate(9, y - 2); cx.rotate(-Math.PI / 2); cx.fillText(m, 0, 0); cx.restore(); } }
  cx.stroke(); cx.fillStyle = dark ? '#1d1f22' : '#eceef0'; cx.fillRect(0, 0, S, S); cx.fillStyle = dark ? '#a2a6ae' : '#5c6068'; cx.fillText('mm', 3, 12); cx.restore();
}
// A small action bar that stays beside the selection.
function placeQuick() {
  const q = $('quick'), p = picked(); q.hidden = !p.length || !!drag || !!document.querySelector('.inline'); if (q.hidden) return;
  const bs = p.map(bbox), S = $('stage'), x = scr([(Math.min(...bs.map(b => b.x)) + Math.max(...bs.map(b => b.r))) / 2, 0])[0], low = scr([0, Math.max(...bs.map(b => b.b))])[1], top = scr([0, Math.min(...bs.map(b => b.y))])[1];
  const y = low + 12 + q.offsetHeight < S.clientHeight - 6 ? low + 12 : Math.max(6, top - q.offsetHeight - 40);
  q.style.left = `${Math.max(6, Math.min(S.clientWidth - q.offsetWidth - 6, x - q.offsetWidth / 2))}px`; q.style.top = `${y}px`;
}
function fillQuick() {
  const p = picked(), o = p[0], one = p.length === 1, cols = allFields(), B = (l, f) => h('button', { onclick: f }, l); if (!o) return $('quick').replaceChildren();
  $('quick').replaceChildren(...[one && /text|barcode/.test(o.type) && B('Edit', () => openObject(o)), one && o.type === 'image' && B(linked(o) && row() ? 'Choose photo' : o.asset ? 'Replace' : 'Choose image', () => openObject(o)),
    one && cols.length && /text|barcode|image/.test(o.type) && B('Link to field', e => menu(e.currentTarget, cols.map(c => [c, () => { o[o.type === 'image' ? 'src' : 'text'] = `{${c}}`; commit(); refreshPanel(); }]))),
    p.length > 1 && B('Line up', e => menu(e.currentTarget, [['Left edges', 'l'], ['Centres', 'c'], ['Right edges', 'r'], ['Tops', 't'], ['Middles', 'm'], ['Bottoms', 'b']].map(([l, k]) => [l, () => align(k)]))), B('Duplicate', () => paste(picked())), B('Delete', remove)].filter(Boolean));
}
function handles(o) {
  const c = corners(o).map(scr), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a = o.rot * Math.PI / 180, t = mid(c[0], c[1]);
  const all = [['nw', c[0]], ['ne', c[1]], ['se', c[2]], ['sw', c[3]], ['n', t], ['e', mid(c[1], c[2])], ['s', mid(c[2], c[3])], ['w', mid(c[3], c[0])], ['rot', [t[0] + Math.sin(a) * 24, t[1] - Math.cos(a) * 24]]].map(([k, p]) => ({ k, p }));
  return o.type === 'line' ? all.filter(q => 'ew rot'.includes(q.k) && q.k !== 'n') : all;
}
const inside = (o, x, y, m = 0) => { const a = -o.rot * Math.PI / 180, dx = x - o.x - o.w / 2, dy = y - o.y - o.h / 2, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); return Math.abs(u) <= o.w / 2 + m && Math.abs(v) <= o.h / 2 + m; };
const local = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const mm = p => [(p[0] - view.x) / view.z, (p[1] - view.y) / view.z];
const mates = id => { const o = objs().find(q => q.id === id); return o?.group ? objs().filter(q => q.group === o.group).map(q => q.id) : [id]; };
const hit = (x, y) => [...objs()].reverse().find(o => !o.hidden && !o.locked && inside(o, x, y, 4 / view.z));

let drag = null, space = false; const touches = new Map();
cv.addEventListener('pointerdown', e => {
  if (operator) return;
  cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId); touches.set(e.pointerId, local(e)); const p = local(e); let m = mm(p);
  if (touches.size === 2) { const [a, b] = [...touches.values()]; drag = { type: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; return; }
  if (e.button === 1 || space) { drag = { type: 'pan', p, x: view.x, y: view.y }; return; }
  if (e.button) return;
  const one = sel.size === 1 && picked()[0], reach = e.pointerType === 'touch' ? 20 : 9;
  if (one && !one.locked) { const q = handles(one).find(q => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < reach); if (q) { drag = { type: q.k === 'rot' ? 'rot' : 'size', k: q.k, o: one, s: { ...one }, m }; return; } }
  m = mmAt(e); const o = hit(...m);
  if (o) { if (e.shiftKey) { const off = sel.has(o.id); mates(o.id).forEach(i => (off ? sel.delete(i) : sel.add(i))); } else if (!sel.has(o.id)) sel = new Set(mates(o.id)); tab = 'object'; drag = { type: 'move', m, s: picked().map(q => ({ o: q, x: q.x, y: q.y })) }; }
  else { if (!e.shiftKey) sel.clear(); drag = { type: 'band', a: p, b: p }; }
  refreshPanel(); draw();
});
function snapLines(skip) {
  const v = [0, doc.card.w / 2, doc.card.w], q = [0, doc.card.h / 2, doc.card.h];
  for (const o of objs()) if (!skip.has(o.id) && !o.hidden) { const b = bbox(o); v.push(b.x, (b.x + b.r) / 2, b.r); q.push(b.y, (b.y + b.b) / 2, b.b); }
  return { v, q };
}
const nearest = (vals, lines) => { let best = null; const t = 5 / view.z; for (const a of vals) for (const l of lines) if (Math.abs(l - a) < t && (!best || Math.abs(l - a) < Math.abs(best.d))) best = { d: l - a, l }; return best; };
cv.addEventListener('pointermove', e => {
  const p = local(e); if (touches.has(e.pointerId)) touches.set(e.pointerId, p);
  if (!drag) { cv.style.cursor = space ? 'grab' : hit(...mm(p)) ? 'move' : 'default'; return; }
  const m = mm(p); guides = [];
  if (drag.type === 'pinch') { const [a, b] = [...touches.values()]; if (b) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoomBy(d / drag.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); drag.d = d; } return; }
  if (drag.type === 'pan') { view.x = drag.x + p[0] - drag.p[0]; view.y = drag.y + p[1] - drag.p[1]; }
  else if (drag.type === 'band') { drag.b = p; }
  else if (drag.type === 'move') {
    let dx = m[0] - drag.m[0], dy = m[1] - drag.m[1]; if (!drag.moved && Math.hypot(dx, dy) * view.z < 3) return; drag.moved = true;
    if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
    for (const s of drag.s) { s.o.x = s.x + dx; s.o.y = s.y + dy; }
    if (!e.altKey) {
      const bs = drag.s.map(s => bbox(s.o)), b = { x: Math.min(...bs.map(q => q.x)), r: Math.max(...bs.map(q => q.r)), y: Math.min(...bs.map(q => q.y)), b: Math.max(...bs.map(q => q.b)) }, L = snapLines(sel);
      const a = nearest([b.x, (b.x + b.r) / 2, b.r], L.v), c = nearest([b.y, (b.y + b.b) / 2, b.b], L.q);
      if (a) { guides.push({ v: a.l }); drag.s.forEach(s => (s.o.x += a.d)); } if (c) { guides.push({ h: c.l }); drag.s.forEach(s => (s.o.y += c.d)); }
      if (grid) { const g = 2.5, f = drag.s[0].o; if (!a) { const q = Math.round(f.x / g) * g - f.x; drag.s.forEach(s => (s.o.x += q)); } if (!c) { const q = Math.round(f.y / g) * g - f.y; drag.s.forEach(s => (s.o.y += q)); } }
    }
  } else if (drag.type === 'rot') {
    const { o } = drag; let a = Math.atan2(m[0] - o.x - o.w / 2, -(m[1] - o.y - o.h / 2)) * 180 / Math.PI; const st = e.altKey ? 1 : 15, n = Math.round(a / st) * st; if (e.altKey || Math.abs(a - n) < 4) a = n; o.rot = Math.round(((a % 360) + 360) % 360 * 10) / 10; drag.moved = true;
  } else if (drag.type === 'size') {
    const { o, s, k } = drag; drag.moved = true; let q = m;
    if (!s.rot && !e.altKey) { const L = snapLines(sel), a = /[ew]/.test(k) && nearest([m[0]], L.v), c = /[ns]/.test(k) && nearest([m[1]], L.q); q = [m[0] + (a ? a.d : 0), m[1] + (c ? c.d : 0)]; if (a) guides.push({ v: a.l }); if (c) guides.push({ h: c.l }); }
    // Work in the object's own axes and keep the opposite edge where it was.
    const a = s.rot * Math.PI / 180, C = Math.cos(a), S = Math.sin(a), dx = q[0] - s.x - s.w / 2, dy = q[1] - s.y - s.h / 2, u = dx * C + dy * S, v = -dx * S + dy * C;
    const sx = k.includes('e') ? 1 : k.includes('w') ? -1 : 0, sy = k.includes('s') ? 1 : k.includes('n') ? -1 : 0;
    let w = sx ? Math.max(1, u * sx + s.w / 2) : s.w, hh = sy ? Math.max(0.5, v * sy + s.h / 2) : s.h;
    if (sx && sy && (e.shiftKey !== (o.type === 'image'))) { const f = Math.max(w / s.w, hh / s.h); w = s.w * f; hh = s.h * f; }
    const cu = sx * (w - s.w) / 2, cv2 = sy * (hh - s.h) / 2, mx = s.x + s.w / 2 + cu * C - cv2 * S, my = s.y + s.h / 2 + cu * S + cv2 * C;
    Object.assign(o, { w, h: hh, x: mx - w / 2, y: my - hh / 2 });
  }
  draw();
});
const tidy = o => { for (const k of ['x', 'y', 'w', 'h']) o[k] = Math.round(o[k] * 100) / 100; };
function endDrag(e) {
  touches.delete(e.pointerId); if (!drag) return; const d = drag; drag = null; guides = [];
  if (d.type === 'band') { const a = mm([Math.min(d.a[0], d.b[0]), Math.min(d.a[1], d.b[1])]), b = mm([Math.max(d.a[0], d.b[0]), Math.max(d.a[1], d.b[1])]); if ((b[0] - a[0]) * view.z > 4) for (const o of objs()) { const q = bbox(o); if (!o.locked && !o.hidden && q.x < b[0] && q.r > a[0] && q.y < b[1] && q.b > a[1]) sel.add(o.id); } }
  if (d.moved) { picked().forEach(tidy); commit(); } refreshPanel(); draw();
}
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('dblclick', e => { if (operator) return; const o = hit(...mm(local(e))); if (o) openObject(o); });
const linked = o => /^\{([^{}|]+)\}$/.exec(o?.src || '')?.[1];
// Double-click: type straight onto the card, or pick the picture.
function openObject(o) {
  if (o.type === 'image') { const c = linked(o); return c && row() ? choosePhoto(c) : chooseImage(o); }
  if (o.type !== 'text' && o.type !== 'barcode') return;
  const own = row() && /^\{([^{}|]+)\}$/.exec(o.text)?.[1], mine = own && doc.data.columns.includes(own) ? own : ''; if (mine && isPhoto(mine)) return choosePhoto(mine);
  document.querySelector('.inline')?.blur(); const [x, y] = scr([o.x, o.y]), px = o.type === 'text' ? Math.max(12, o.size * PT * view.z) : 14;
  const t = h('textarea', { className: 'inline', value: mine ? String(row()[mine] ?? '') : o.text, spellcheck: false, ariaLabel: `Text of ${o.name}`, oninput: () => { if (mine) { setCell(rec, mine, t.value); patchCell(rec, mine, t.value); } else { o.text = t.value; commit('type' + o.id); } }, onblur: () => { t.remove(); $('hint').textContent = ''; refreshPanel(); }, onkeydown: e => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { t.blur(); cv.focus(); } } });
  t.style.cssText = `left:${x}px;top:${y}px;width:${Math.max(150, o.w * view.z)}px;height:${Math.max(px * 1.5 + 6, o.h * view.z)}px;font:${o.italic ? 'italic ' : ''}${o.bold ? 700 : 400} ${px}px "${(o.font || 'Arial').replace(/["\\]/g, '')}",Arial,sans-serif;text-align:${o.align || 'left'}`;
  $('stage').append(t); t.focus(); t.select(); $('hint').textContent = mine ? `Changing ${mine} for record ${rec + 1} only. Press Esc when done.` : 'Type the text, or a field such as {Surname}. Press Esc when done.'; $('quick').hidden = true;
}
cv.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey || e.metaKey || !e.shiftKey && Math.abs(e.deltaX) < 1) zoomBy(Math.exp(-e.deltaY * 0.0015), ...local(e)); else { view.x -= e.deltaX || e.deltaY; draw(); } }, { passive: false });
new ResizeObserver(() => fit()).observe($('stage'));

// ---------- Dragging from the panels ----------
// Pointer-based, so it works the same with a mouse, pen or finger. A press without movement stays a click.
let ate = false; addEventListener('click', e => { if (ate) { ate = false; e.preventDefault(); e.stopPropagation(); } }, true);
function draggable(el, label, { over, drop }) {
  el.addEventListener('pointerdown', e => {
    if (e.button) return; const x = e.clientX, y = e.clientY; let ghost = null; ate = false;
    const move = v => { if (!ghost) { if (Math.hypot(v.clientX - x, v.clientY - y) < 6) return; ghost = h('div', { className: 'ghost' }, label); document.body.append(ghost); document.body.classList.add('dragging'); } ghost.style.translate = `${v.clientX + 12}px ${v.clientY + 10}px`; ghost.classList.toggle('ok', !!over(v)); };
    const end = v => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('keydown', esc, true); if (!ghost) return; ghost.remove(); document.body.classList.remove('dragging'); over(null); ate = true; setTimeout(() => (ate = false)); if (v.type === 'pointerup' && over(v)) drop(v); over(null); };
    const esc = k => { if (k.key === 'Escape') { k.stopPropagation(); end(k); } };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('keydown', esc, true);
  });
}
const onCard = e => e && !operator && document.elementFromPoint(e.clientX, e.clientY) === cv;
const centred = (o, e) => { if (e) { const [x, y] = mm(local(e)); o.x = Math.round((x - o.w / 2) * 100) / 100; o.y = Math.round((y - o.h / 2) * 100) / 100; commit('place'); refreshPanel(); } return o; };
const isPhoto = c => /photo|image|picture|portrait|signature/i.test(c) || doc.data.rows.slice(0, 20).some(r => /^data:image\/|^asset:|\.(jpe?g|png|bmp|gif|webp)$/i.test(String(r[c] ?? '')));
// Put a database field on the card. Dropping it on an existing picture or barcode links that instead.
function addField_(c, as, e) {
  const t = `{${c}}`, target = !as && e && hit(...mmAt(e));
  if (target && (target.type === 'barcode' || (target.type === 'image' && isPhoto(c)))) { target[target.type === 'image' ? 'src' : 'text'] = t; sel = new Set([target.id]); tab = 'object'; commit(); refreshPanel(); return toast(`${target.name} now uses ${c}.`); }
  as ||= isPhoto(c) ? 'image' : 'text';
  centred(as === 'image' ? add('image', { name: c, src: t, fit: /signature/i.test(c) ? 'contain' : 'cover' }) : as === 'text' ? add('text', { name: c, text: t }) : as === 'qr' ? add('barcode', { bcid: 'qrcode', w: 18, h: 18, name: c, text: t }) : add('barcode', { name: c, text: t }), e);
}
cv.addEventListener('contextmenu', e => {
  e.preventDefault(); if (operator) return; drag = null; const o = hit(...mmAt(e)), at = { x: e.clientX, y: e.clientY };
  if (o && !sel.has(o.id)) { sel = new Set([o.id]); tab = 'object'; refreshPanel(); draw(); } if (!o) { sel.clear(); refreshPanel(); draw(); }
  const under = !o && [...objs()].reverse().find(q => q.locked && !q.hidden && inside(q, ...mm(local(e))));
  const pasteIt = clip.length ? ['Paste', () => paste(clip), 'Ctrl+V'] : null;
  menu(at, (o ? [['Cut', () => { clip = structuredClone(picked()); remove(); }, 'Ctrl+X'], ['Copy', () => (clip = structuredClone(picked())), 'Ctrl+C'], pasteIt, ['Duplicate', () => paste(picked()), 'Ctrl+D'], ['Copy style', () => { style = structuredClone(o); toast('Style copied. Right-click another object and choose Paste style.'); }], style && style.type === o.type && ['Paste style', pasteStyle], 0, ['Bring to front', () => order('top')], ['Send to back', () => order('bottom')], sel.size === 1 && ['Fit to card', () => { Object.assign(o, { x: 0, y: 0, w: doc.card.w, h: doc.card.h, rot: 0 }); commit(); refreshPanel(); }], sel.size === 1 && o.type === 'image' && ['Use as card background', () => { Object.assign(o, { x: 0, y: 0, w: doc.card.w, h: doc.card.h, rot: 0, fit: 'cover', name: 'Background', locked: true }); order('bottom'); sel.clear(); refreshPanel(); toast('Set as the background and locked. Right-click it to unlock.'); }], ...(sel.size > 1 ? [picked().every(q => q.group && q.group === picked()[0].group) ? ['Ungroup', () => group(false), 'Ctrl+Shift+G'] : ['Group', () => group(true), 'Ctrl+G']] : []), ['Lock', () => { picked().forEach(q => (q.locked = true)); commit(); refreshPanel(); }], 0, ['Delete', remove, 'Del']]
    : [under && [`Unlock ${under.name}`, () => { under.locked = false; sel = new Set([under.id]); commit(); refreshPanel(); }], pasteIt, ...['Text', 'Photo', 'Barcode', 'QR code', 'Box'].map(l => [`Add ${l === 'QR code' ? l : l.toLowerCase()}`, () => { TOOLS.find(t => t[1] === l)[2](); centred(picked()[0], e); }])]).filter(i => i !== null && i !== undefined && i !== false).map(i => i || null));
});
const STYLE = ['font', 'size', 'bold', 'italic', 'underline', 'color', 'color2', 'spacing', 'lineHeight', 'align', 'valign', 'fit', 'bg', 'pad', 'fill', 'fill2', 'gradAngle', 'stroke', 'strokeW', 'radius', 'shape', 'form', 'gray', 'opacity', 'panel', 'showText'];
function pasteStyle() { for (const o of picked()) if (o.type === style.type) for (const k of STYLE) if (k in style) o[k] = style[k]; commit(); refreshPanel(); }

// ---------- Editing ----------
function add(type, props) { const o = newObject(type, props), like = type === 'text' && !props?.font && objs().findLast(q => q.type === 'text'); if (like) o.font = like.font; if (!props || props.x === undefined) { o.x = Math.round((doc.card.w - o.w) * 50) / 100; o.y = Math.round((doc.card.h - o.h) * 50) / 100; } objs().push(o); sel = new Set([o.id]); tab = 'object'; commit(); refreshPanel(); return o; }
function remove() { const k = picked().filter(o => !o.locked).map(o => o.id); if (!k.length) return; cur().sides[side].objects = objs().filter(o => !k.includes(o.id)); sel.clear(); commit(); refreshPanel(); }
function group(on) { const g = on ? uid() : undefined; picked().forEach(o => { if (g) o.group = g; else delete o.group; }); commit(); refreshPanel(); }
function paste(list, off = 3) { const gs = {}, n = list.map(o => ({ ...structuredClone(o), id: uid(), ...(o.group ? { group: (gs[o.group] ??= uid()) } : {}), x: o.x + off, y: o.y + off })); objs().push(...n); sel = new Set(n.map(o => o.id)); commit(); refreshPanel(); }
function order(to) { const p = picked(), rest = objs().filter(o => !sel.has(o.id)); if (to === 'top') cur().sides[side].objects = [...rest, ...p]; else if (to === 'bottom') cur().sides[side].objects = [...p, ...rest]; commit(); refreshPanel(); }
function shift(o, d) { const a = objs(), i = a.indexOf(o), j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; commit(); refreshPanel(); }
function align(how) {
  const p = picked().filter(o => !o.locked), bs = p.map(bbox), one = p.length === 1;
  const a = one ? { x: 0, y: 0, r: doc.card.w, b: doc.card.h } : { x: Math.min(...bs.map(b => b.x)), y: Math.min(...bs.map(b => b.y)), r: Math.max(...bs.map(b => b.r)), b: Math.max(...bs.map(b => b.b)) };
  p.forEach((o, i) => { const b = bs[i]; if (how === 'l') o.x += a.x - b.x; if (how === 'r') o.x += a.r - b.r; if (how === 'c') o.x += (a.x + a.r - b.x - b.r) / 2; if (how === 't') o.y += a.y - b.y; if (how === 'b') o.y += a.b - b.b; if (how === 'm') o.y += (a.y + a.b - b.y - b.b) / 2; tidy(o); }); commit(); refreshPanel();
}
function spread() { const p = picked().map(o => [o, bbox(o)]).sort((a, b) => a[1].x - b[1].x); const gap = (p.at(-1)[1].r - p[0][1].x - p.reduce((s, q) => s + q[1].r - q[1].x, 0)) / (p.length - 1); let x = p[0][1].x; for (const [o, b] of p) { o.x += x - b.x; x += b.r - b.x + gap; tidy(o); } commit(); refreshPanel(); }
addEventListener('keydown', e => {
  if ($('dlg').open) return; const t = e.target, typing = t.matches('textarea,select,input:not([type=checkbox]):not([type=range]):not([type=color])'), c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), go = f => { e.preventDefault(); f(); };
  if (c && k === 's') return go(() => save(e.shiftKey)); if (c && k === 'o') return go(openAny); if (c && k === 'p') return go(() => printDialog());
  if (e.key === 'F1') return go(help);
  if (typing || operator) return;
  if (c && k === 'z') return go(() => (e.shiftKey ? travel(redo, undo) : travel(undo, redo))); if (c && k === 'y') return go(() => travel(redo, undo));
  if (c && k === 'a') return go(() => { sel = new Set(objs().filter(o => !o.locked && !o.hidden).map(o => o.id)); refreshPanel(); draw(); });
  if (c && k === 'd') return go(() => paste(picked()));
  if (c && sel.size && ['home', 'end', 'pageup', 'pagedown'].includes(k)) return go(() => (k === 'home' ? order('top') : k === 'end' ? order('bottom') : picked().length === 1 && shift(picked()[0], k === 'pageup' ? 1 : -1))); if (c && k === 'g') return go(() => group(!e.shiftKey));
  if (k === ' ' && t === cv) { e.preventDefault(); space = true; return; }
  if (k === 'delete' || k === 'backspace') return go(remove); if (k === 'escape') { sel.clear(); refreshPanel(); draw(); return; }
  if (k.startsWith('arrow') && t === cv && sel.size) go(() => { const d = e.shiftKey ? 5 : e.altKey ? 0.1 : 0.5; for (const o of picked()) if (!o.locked) { if (k === 'arrowleft') o.x -= d; if (k === 'arrowright') o.x += d; if (k === 'arrowup') o.y -= d; if (k === 'arrowdown') o.y += d; tidy(o); } commit('nudge'); refreshPanel(); });
});
// Copy, cut and paste through the system clipboard, so pictures, text and spreadsheet rows can be pasted too.
const MARK = 'application/x-cardwright', busy = t => $('dlg').open || operator || t.matches?.('textarea,select,input:not([type=checkbox]):not([type=range]):not([type=color])');
for (const k of ['copy', 'cut']) addEventListener(k, e => { if (busy(e.target) || !sel.size || getSelection().toString()) return; e.preventDefault(); clip = structuredClone(picked()); e.clipboardData.setData(MARK, '1'); e.clipboardData.setData('text/plain', clip.map(o => o.text).filter(Boolean).join('\n')); if (k === 'cut') remove(); });
addEventListener('paste', async e => {
  const d = e.clipboardData, text = d.getData('text/plain'), table = /\t|\n./.test(text.replace(/\r/g, '').trimEnd()), cell = e.target.closest?.('#grid td');
  if (cell && !operator && table) { e.preventDefault(); return pasteRows(text, +cell.parentNode.dataset.i, cell.cellIndex - 1); }
  if (busy(e.target)) return;
  if (d.types.includes(MARK) && clip.length) { e.preventDefault(); return paste(clip); }
  const f = [...d.files].filter(x => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); return dropPicture(f[0], null); }
  if (/\t/.test(text) && table) { e.preventDefault(); return pasteTable(text); }
  if (text.trim()) { e.preventDefault(); add('text', { text: text.trim().slice(0, 2000), fit: table ? 'wrapshrink' : 'shrink', h: Math.min(30, 7 * text.trim().split('\n').length) }); }
});
const cellsOf = t => parseCsv(t.replace(/\r\n?/g, '\n').trimEnd());
function pasteRows(text, at, col) {
  const { columns } = doc.data, rows = [...doc.data.rows], cells = cellsOf(text); cells.forEach((line, i) => { const r = { ...(rows[at + i] || Object.fromEntries(columns.map(c => [c, '']))) }; line.forEach((v, j) => { if (columns[col + j]) r[columns[col + j]] = v; }); rows[at + i] = r; });
  setRows(rows); commit(); refresh(); toast(`Pasted ${cells.length} row${cells.length === 1 ? '' : 's'}. Undo if that was not what you wanted.`);
}
async function pasteTable(text) {
  const cells = cellsOf(text), first = cells[0], cols = doc.data.columns, match = first.filter(c => cols.some(x => x.toLowerCase() === c.trim().toLowerCase())).length;
  const q = await ask(`Paste ${cells.length} rows as records?`, [['head', 'First row', '', 'select', match || !cols.length ? { yes: 'Contains the field names', no: 'Is a record' } : { no: 'Is a record', yes: 'Contains the field names' }], ...(doc.data.rows.length ? [['how', 'Existing records', '', 'select', { add: 'Keep, and add these after', swap: 'Replace with these' }]] : [])]); if (!q) return;
  const names = (q.head === 'yes' ? first.map((c, i) => cols.find(x => x.toLowerCase() === c.trim().toLowerCase()) || c.trim().replace(/[{}|]/g, '') || `Column ${i + 1}`) : first.map((_, i) => cols[i] || `Column ${i + 1}`)), body = q.head === 'yes' ? cells.slice(1) : cells;
  const all = q.how === 'add' || !doc.data.rows.length ? [...new Set([...cols, ...names])] : names, made = body.map(l => Object.fromEntries(all.map(c => [c, l[names.indexOf(c)] ?? '']))), keep = q.how === 'add' ? doc.data.rows.map(x => ({ ...Object.fromEntries(all.map(c => [c, ''])), ...x })) : [];
  doc.data = { columns: all, rows: [...keep, ...made] }; rec = keep.length < doc.data.rows.length ? keep.length : -1; recOpen = true; commit(); refresh(); toast(`Added ${made.length} records.`);
}
async function dropPicture(f, e) {
  const ids = await addAssets([f]); if (!ids.length) return; const over = e && onCard(e) && hit(...mm(local(e))); if (over?.type === 'image' && !over.src) { over.asset = ids[0]; sel = new Set([over.id]); commit(); refreshPanel(); return; }
  const im = await getImage(doc.assets[ids[0]].url).promise, q = im.img.naturalWidth / im.img.naturalHeight || 1, w = Math.min(40, doc.card.h * 0.6 * q); centred(add('image', { asset: ids[0], name: (f.name || 'Pasted picture').slice(0, 40), fit: 'contain', w, h: w / q, x: (doc.card.w - w) / 2, y: (doc.card.h - w / q) / 2 }), e && onCard(e) ? e : null);
}
addEventListener('keyup', e => { if (e.key === ' ') space = false; });

// ---------- Properties ----------
const FONTS = ['Arial', 'Arial Black', 'Arial Rounded MT Bold', 'Arial Narrow', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas', 'Courier New', 'DejaVu Sans', 'Franklin Gothic Medium', 'Georgia', 'Impact', 'Liberation Sans', 'Noto Sans', 'OCR A Extended', 'Open Sans', 'Roboto', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Ubuntu', 'Verdana'];
let fontList; async function fonts() { if (fontList) return fontList; try { fontList = [...new Set((await window.queryLocalFonts()).map(f => f.family))]; } catch { fontList = FONTS; } return fontList; }
// For text that is one field: choose how its value prints, without typing the code for it.
const SHOW = { '': 'As it is', upper: 'CAPITALS', title: 'Capital At The Start Of Each Word', 'num:0': 'Whole number, 1,234', 'num:2': 'Two decimal places, 1,234.50', 'pad:6': 'Six digits, 001234', 'date:DD/MM/YYYY': 'Date, 31/12/2026', 'date:D MMMM YYYY': 'Date, 31 December 2026' };
function showAs(o, set) { const m = /^\{([^{}|]+)(?:\|([^{}]*))?\}$/.exec(o.text); if (!m || !(m[2] === undefined || m[2] in SHOW)) return null; return field('Show as', h('select', { onchange: e => { set('text', `{${m[1]}${e.target.value ? `|${e.target.value}` : ''}}`); refreshPanel(); } }, Object.entries(SHOW).map(([v, l]) => h('option', { value: v, selected: v === (m[2] || '') }, l)))); }
const IB = (label, inner, f, on) => h('button', { title: label, ariaLabel: label, ariaPressed: on === undefined ? null : String(!!on), onclick: f }, inner);
const field = (label, ...c) => h('label', { className: 'f' }, h('span', {}, label), c.length > 1 ? h('span', { className: 'row' }, c) : c[0]);
function props(p, after) {
  const set = (k, v, key = k) => { for (const o of p) if (!o.locked || k === 'locked' || k === 'hidden') o[k] = v; commit(key + p.map(o => o.id)); after?.(); }, o = p[0];
  const N = (k, { step = 0.5, min, max } = {}) => h('input', { type: 'number', step, min, max, value: o[k], ariaLabel: k, oninput: e => { const v = parseFloat(e.target.value); if (Number.isFinite(v) && (min === undefined || v >= min) && (max === undefined || v <= max)) set(k, v); } });
  const S = (k, opts) => h('select', { onchange: e => { set(k, e.target.value); refreshPanel(); } }, Object.entries(opts).map(([v, l]) => h('option', { value: v, selected: v === o[k] }, l)));
  const C = (k, clear) => [h('input', { type: 'color', list: 'swatches', value: o[k] || '#ffffff', oninput: e => { set(k, e.target.value); if (e.target.nextSibling?.type === 'text') e.target.nextSibling.value = e.target.value; } }), h('input', { type: 'text', value: o[k], placeholder: 'none', spellcheck: false, onchange: e => { const v = e.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(v) || (clear && !v)) set(k, v); refreshPanel(); } }), clear && o[k] && h('button', { onclick: () => { set(k, ''); refreshPanel(); } }, 'None')];
  const K = (k, l) => h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: o[k], onchange: e => { set(k, e.target.checked); refreshPanel(); } }), l);
  const R = (k, min, max, step) => h('input', { type: 'range', min, max, step, value: o[k], oninput: e => set(k, +e.target.value) });
  const T = k => h('textarea', { value: o[k], spellcheck: false, oninput: e => set(k, e.target.value) });
  return { set, N, S, C, K, R, T, o };
}
const scripted = () => (doc.script && row() ? Object.keys(fullRow(doc, row(), Math.max(0, rec))).filter(c => !doc.data.columns.includes(c)) : []), allFields = () => [...doc.data.columns, ...scripted()];
const openSections = new Set(['pos']), more = (key, title, items, force) => { const d = h('details', { className: 'sec', open: openSections.has(key) || !!force }, h('summary', { onclick: () => (d.open ? openSections.delete(key) : openSections.add(key)) }, title), items.flat(3).filter(Boolean)); return d; };
const fieldPicker = (cur, done, none) => h('select', { onchange: e => { done(e.target.value); refreshPanel(); } }, h('option', { value: '' }, none), allFields().map(c => h('option', { value: c, selected: c === cur }, c)));
function objectPanel() {
  const p = picked();
  if (!p.length) return [h('p', { className: 'dim' }, 'Select something on the card to edit it, or drag an object from the left onto the card.'), h('p', { className: 'dim' }, 'Open Records and drag a column heading onto the card to add that field. You can also right-click the card or a heading.'), h('p', { className: 'dim' }, 'Mix fields and words in text by writing its name in braces, such as {Surname}. Add |upper, |title or |date:DD/MM/YYYY to change how it prints. {#|pad:6} is the record number.')];
  const { set, N, S, C, K, R, T, o } = props(p), same = p.every(q => q.type === o.type), out = [];
  const insert = k => { const s = fieldPicker('', v => v && set(k, (o[k] === 'Text' || o[k] === '12345678' ? '' : o[k]) + `{${v}}`), 'Choose…'); s.append(h('optgroup', { label: 'Worked out when printing' }, [['today|date:DD/MM/YYYY', 'Today’s date'], ['time', 'Time now'], ['counter|pad:6', 'Counter that carries on between print runs'], ['#|pad:4', 'Record number']].map(([v, l]) => h('option', { value: v }, l)))); return field('Insert', s); };
  if (p.length > 1) out.push(h('h3', {}, `${p.length} objects`)); else out.push(field('Name', h('input', { value: o.name, onchange: e => set('name', e.target.value) })));
  if (same) {
    if (o.type === 'text') {
      const f = h('select', { onchange: e => set('font', e.target.value) }, h('option', {}, o.font)); fonts().then(l => f.replaceChildren(...[...new Set([o.font, ...l])].sort().map(n => h('option', { selected: n === o.font }, n))));
      out.push(p.length === 1 && h('div', {}, T('text'), insert('text')), p.length === 1 && /^\{[^{}]+\}$/.test(o.text) && h('div', { className: 'btns' }, [['Show as barcode', 'code128', 45, 12], ['Show as QR code', 'qrcode', 18, 18]].map(([l, bcid, w, hh]) => h('button', { onclick: () => { const a = objs(), i = a.indexOf(o); a[i] = newObject('barcode', { id: o.id, name: o.name, x: o.x, y: o.y, w, h: hh, bcid, text: o.text, cond: o.cond }); commit(); refreshPanel(); } }, l))), showAs(o, set), field('Font', f), field('Size', N('size', { min: 1, max: 300 }), h('span', { className: 'dim' }, 'pt')), fontMissing(o.font) && h('p', { className: 'err' }, `${o.font} is not on this computer, so another font is shown.`), field('Colour', ...C('color')), h('div', { className: 'icons' }, h('div', { className: 'seg' }, [['bold', 'B', 'Bold'], ['italic', 'I', 'Italic'], ['underline', 'U', 'Underline']].map(([k, l, t]) => IB(t, h('b', { className: k }, l), () => { set(k, !o[k]); refreshPanel(); }, o[k]))),
          h('div', { className: 'seg' }, [['left', 'tl', 'Text to the left'], ['center', 'tc', 'Text in the centre'], ['right', 'tr', 'Text to the right']].map(([v, i, t]) => IB(t, icon(i), () => { set('align', v); refreshPanel(); }, o.align === v))), h('div', { className: 'seg' }, [['top', 'vt', 'Text at the top'], ['middle', 'vm', 'Text in the middle'], ['bottom', 'vb', 'Text at the bottom']].map(([v, i, t]) => IB(t, icon(i), () => { set('valign', v); refreshPanel(); }, o.valign === v)))),
        field('Text size', S('fit', { shrink: 'Shrink to fit', fill: 'Grow to fill the box', wrap: 'Wrap lines', wrapshrink: 'Wrap, then shrink', none: 'Let it overflow' })), more('text', 'More text options', [field('Fade to', ...C('color2', true)), field('Letter gap', N('spacing', { step: 1, min: -20, max: 100 }), h('span', { className: 'dim' }, '%')), field('Curve', R('curve', -350, 350, 5)), o.curve ? h('div', { className: 'btns' }, h('button', { onclick: () => { set('curve', 0); refreshPanel(); } }, 'Straighten')) : null, field('Line height', N('lineHeight', { step: 0.05, min: 0.6, max: 3 })), field('Background', ...C('bg', true)), field('Box border', ...C('stroke')), field('Box border width', N('strokeW', { step: 0.1, min: 0 }), h('span', { className: 'dim' }, 'mm')), field('Inside gap', N('pad', { step: 0.5, min: 0, max: 20 }), h('span', { className: 'dim' }, 'mm'))]));
    } else if (o.type === 'image') {
      const mine = linked(o);
      out.push(h('div', { className: 'btns' }, h('button', { onclick: () => chooseImage(o) }, o.asset ? 'Replace image' : 'Choose image'), p.length === 1 && resolveImage(doc, o, row(), rec) && h('button', { onclick: () => editPicture(o) }, 'Edit picture')), field('Per record', fieldPicker(mine, v => set('src', v ? `{${v}}` : ''), 'Same on every card')),
        mine && h('p', { className: 'dim' }, 'The field can hold a picture, or a file name matching photos you have added in Records.'),
        field('Fit', S('fit', { cover: 'Fill the frame', contain: 'Show whole image', stretch: 'Stretch' })), field('Shape', S('shape', { rect: 'Rectangle', ellipse: 'Oval or circle', hexagon: 'Hexagon', octagon: 'Octagon', diamond: 'Diamond', shield: 'Shield', heart: 'Heart', star: 'Star' })), o.shape === 'rect' && field('Corners', N('radius', { min: 0 }), h('span', { className: 'dim' }, 'mm')),
        o.fit !== 'stretch' && [field('Zoom', R('zoom', 1, 4, 0.01)), field('Across', R('fx', 0, 1, 0.01)), field('Down', R('fy', 0, 1, 0.01))], K('gray', 'Greyscale'), field('Border', ...C('stroke')), field('Border width', N('strokeW', { step: 0.1, min: 0 }), h('span', { className: 'dim' }, 'mm')));
    } else if (o.type === 'barcode') {
      const v = merge(o.text, fullRow(doc, row(), Math.max(0, rec)), Math.max(0, rec)), issues = []; if (p.length === 1) drawObject(document.createElement('canvas').getContext('2d'), o, { doc, row: fullRow(doc, row(), Math.max(0, rec)), index: Math.max(0, rec), k: 1, issues });
      out.push(field('Type', S('bcid', BARCODES)), p.length === 1 && h('div', {}, T('text'), insert('text')), issues.length ? h('p', { className: 'err' }, issues[0].message) : row() && h('p', { className: 'dim' }, `This record encodes ${v}`), !is2D(o.bcid) && K('showText', 'Print the number underneath'), field('Bars', ...C('color')), field('Background', ...C('bg', true)));
    } else if (o.type === 'line') out.push(field('Colour', ...C('stroke')), field('Width', N('strokeW', { step: 0.1, min: 0.05 }), h('span', { className: 'dim' }, 'mm')));
    else out.push(o.type === 'rect' && field('Shape', S('form', FORMS)), field('Fill', ...C('fill', true)), field('Fade to', ...C('fill2', true)), o.fill2 && field('Fade angle', N('gradAngle', { step: 15 })), field('Border', ...C('stroke')), field('Border width', N('strokeW', { step: 0.1, min: 0 }), h('span', { className: 'dim' }, 'mm')), o.type === 'rect' && (o.form || 'rect') === 'rect' && field('Corners', N('radius', { min: 0 }), h('span', { className: 'dim' }, 'mm')));
  }
  out.push(h('div', { className: 'btns' }, h('button', { onclick: () => paste(p) }, 'Duplicate'), h('button', { onclick: remove }, 'Delete'), h('div', { className: 'seg' }, IB('Bring to front', icon('top'), () => order('top')), p.length === 1 && IB('Move forward one', icon('up'), () => shift(o, 1)), p.length === 1 && IB('Move back one', icon('down'), () => shift(o, -1)), IB('Send to back', icon('low'), () => order('bottom')))));
  out.push(more('pos', 'Position and size', [p.length === 1 && h('div', { className: 'pair' }, [['X', 'x'], ['Y', 'y'], ['W', 'w'], ['H', 'h']].map(([l, k]) => h('label', {}, h('span', {}, l), N(k, k === 'w' || k === 'h' ? { min: 0.3 } : {})))), p.length === 1 && field('Rotate', N('rot', { step: 1 }), h('span', { className: 'dim' }, '°'), h('div', { className: 'seg' }, IB('Turn left', icon('rl'), () => { set('rot', (o.rot + 270) % 360); refreshPanel(); }), IB('Turn right', icon('rr'), () => { set('rot', (o.rot + 90) % 360); refreshPanel(); }))),
    h('div', { className: 'btns' }, h('div', { className: 'seg' }, [['l', 'Line up left'], ['c', 'Line up centres'], ['r', 'Line up right'], ['t', 'Line up tops'], ['m', 'Line up middles'], ['b', 'Line up bottoms']].map(([k, l]) => IB(l, icon(`a${k}`), () => align(k)))), p.length > 2 && h('button', { onclick: spread }, 'Space evenly')), h('p', { className: 'dim' }, p.length > 1 ? 'Lines these objects up with each other.' : 'Lines up with the card. Sizes are in millimetres.'), h('div', { className: 'row' }, K('locked', 'Locked'), K('hidden', 'Hidden'))]));
  out.push(more('print', 'Printing and effects', [field('Opacity', R('opacity', 0, 1, 0.01)), K('guide', 'Show on screen only, never print'), o.guide && h('p', { className: 'dim' }, 'Handy for tracing: scan an old card, add it, make it see-through and lock it.'), field('Ribbon panel', S('panel', PANELS)), o.panel === 'black' && h('p', { className: 'dim' }, 'Printed in solid black, best for barcodes and small text.'), (o.panel === 'uv' || o.panel === 'overlay') && h('p', { className: 'dim' }, 'Shown tinted here and left off the colour print. Save PNG gives you the panel artwork as a separate file.'),
    field('Print when', fieldPicker(o.cond.field, v => set('cond', { ...o.cond, field: v }), 'Always')), o.cond.field && field('Test', h('select', { onchange: e => { set('cond', { ...o.cond, op: e.target.value }); refreshPanel(); } }, Object.entries({ eq: 'equals', ne: 'does not equal', has: 'contains', set: 'is filled in', unset: 'is empty' }).map(([v, l]) => h('option', { value: v, selected: v === o.cond.op }, l)))), o.cond.field && !/set/.test(o.cond.op) && field('Value', h('input', { value: o.cond.value, oninput: e => set('cond', { ...o.cond, value: e.target.value }) }))], o.guide || o.cond.field || o.panel !== 'colour'));
  return out;
}
function layersPanel() {
  if (!objs().length) return [h('p', { className: 'dim' }, 'This side is empty.')];
  return [...objs()].reverse().map(o => layerRow(o, h('div', { className: 'layer' + (sel.has(o.id) ? ' on' : '') }, h('button', { className: 'nm', onclick: e => { if (e.shiftKey || e.ctrlKey) sel.has(o.id) ? sel.delete(o.id) : sel.add(o.id); else sel = new Set([o.id]); refreshPanel(); draw(); }, ondblclick: () => { tab = 'object'; refreshPanel(); } }, o.name === LABELS[o.type] && o.text ? `${o.name}: ${o.text}` : o.name),
    [['up', 'Move up', () => shift(o, 1)], ['down', 'Move down', () => shift(o, -1)], [o.locked ? 'lock' : 'open', o.locked ? 'Unlock' : 'Lock', () => { o.locked = !o.locked; commit(); refreshPanel(); }], [o.hidden ? 'off' : 'eye', o.hidden ? 'Show' : 'Hide', () => { o.hidden = !o.hidden; commit(); refreshPanel(); }]].map(([i, l, f]) => h('button', { title: l, ariaLabel: `${l} ${o.name}`, onclick: f }, icon(i))))));
}
function layerRow(o, el) {
  const box = () => el.closest('#panel,#dock') || $('panel'), rows = () => [...box().querySelectorAll('.layer')], slot = e => { const a = rows(); let i = a.findIndex(q => { const b = q.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; }); return i < 0 ? a.length : i; };
  draggable(el.firstChild, o.name, {
    over: e => { rows().forEach(q => q.classList.remove('before', 'after')); if (!e) return false; const p = box().getBoundingClientRect(); if (e.clientX < p.left || e.clientX > p.right || e.clientY < p.top || e.clientY > p.bottom) return false; const a = rows(), i = slot(e); i < a.length ? a[i].classList.add('before') : a.at(-1).classList.add('after'); return true; },
    drop: e => { const list = [...objs()].reverse(), from = list.indexOf(o); let to = slot(e); if (to > from) to--; if (to === from) return; list.splice(from, 1); list.splice(to, 0, o); cur().sides[side].objects = list.reverse(); commit(); refreshPanel(); },
  });
  return el;
}
function cardPanel() {
  const n = (k, l, min, max) => field(l, h('input', { type: 'number', step: 0.1, min, max, value: doc.card[k], onchange: e => { const v = +e.target.value; if (v >= min && v <= max) { doc.card = { ...doc.card, [k]: v }; commit(); fit(); } refreshPanel(); } }), h('span', { className: 'dim' }, 'mm'));
  const s = cur().sides[side], now = Object.entries(FORMATS).find(([, f]) => [doc.card.w, doc.card.h].sort().join() === [f[0], f[1]].sort().join())?.[0];
  const bg = props([s]);
  return [field('Size', h('select', { onchange: e => { const f = FORMATS[e.target.value]; if (!f) return; const port = doc.card.h > doc.card.w && f[0] > f[1]; doc.card = { w: port ? f[1] : f[0], h: port ? f[0] : f[1], r: f[2] }; commit(); fit(); refreshPanel(); } }, h('option', { value: '' }, 'Custom'), Object.keys(FORMATS).map(k => h('option', { selected: k === now }, k)))), n('w', 'Width', 20, 300), n('h', 'Height', 15, 300), n('r', 'Corners', 0, 20),
    h('div', { className: 'btns' }, h('button', { onclick: () => { doc.card = { ...doc.card, w: doc.card.h, h: doc.card.w }; commit(); fit(); refreshPanel(); } }, 'Turn portrait / landscape')),
    h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: doc.twoSided, onchange: e => { doc.twoSided = e.target.checked; if (!doc.twoSided) side = 0; commit(); fit(); refresh(); } }), 'Two-sided'), field(side ? 'Back colour' : 'Front colour', ...bg.C('bg')), doc.twoSided && h('div', { className: 'btns' }, h('button', { onclick: () => { const [a, b] = [cur().sides[side], cur().sides[1 - side]]; b.objects.push(...a.objects.map(o => ({ ...structuredClone(o), id: uid() }))); commit(); toast(`Copied to the ${side ? 'front' : 'back'}.`); } }, side ? 'Copy back to front' : 'Copy front to back')),
    field('Blank card', h('select', { onchange: e => { doc.cardType = e.target.value; commit(); refreshPanel(); } }, Object.entries({ plain: 'Plain', mag: 'Magnetic stripe', chip: 'Chip', both: 'Chip and stripe' }).map(([v, l]) => h('option', { value: v, selected: v === (doc.cardType || 'plain') }, l)))), doc.cardType && doc.cardType !== 'plain' && h('p', { className: 'dim' }, `The ${doc.cardType === 'mag' ? 'stripe is marked on the back' : doc.cardType === 'chip' ? 'chip is marked on the front' : 'chip is marked on the front and the stripe on the back'}. Keep printing away from it. The mark itself never prints.`),
    h('h3', {}, 'Print counter'), field('Next number', h('input', { type: 'number', min: 0, step: 1, value: doc.counter || 1, onchange: e => { doc.counter = Math.max(0, Math.floor(+e.target.value || 0)); commit(); refreshPanel(); } })), h('p', { className: 'dim' }, 'Put it on the card from a text object: Insert, Counter that carries on. It moves on each time cards are printed.'),
    h('h3', {}, 'Layouts'), field('Editing', h('select', { onchange: e => { lay = +e.target.value; sel.clear(); refresh(); } }, doc.layouts.map((l, i) => h('option', { value: i, selected: i === lay }, l.name)))), field('Name', h('input', { value: cur().name, onchange: e => { cur().name = e.target.value || 'Layout'; commit(); refreshPanel(); } })),
    doc.layouts.length > 1 && [field('Choose by', fieldPicker(doc.layoutField, v => { doc.layoutField = v; commit(); }, 'Print this layout only')), doc.layoutField && field('Used when', h('input', { value: cur().match, placeholder: 'e.g. Staff, Manager', onchange: e => { cur().match = e.target.value; commit(); refreshPanel(); } })), doc.layoutField && h('p', { className: 'dim' }, `Used when ${doc.layoutField} is one of these values, separated by commas. Records that match nothing use ${doc.layouts[0].name}.`)],
    h('div', { className: 'btns' }, h('button', { onclick: () => { doc.layouts.push(newLayout(`Layout ${doc.layouts.length + 1}`)); lay = doc.layouts.length - 1; sel.clear(); commit(); refresh(); } }, 'Add layout'), h('button', { onclick: () => { doc.layouts.push({ ...structuredClone(cur()), id: uid(), name: `${cur().name} copy`, match: '' }); lay = doc.layouts.length - 1; sel.clear(); commit(); refresh(); } }, 'Copy layout'), doc.layouts.length > 1 && h('button', { onclick: () => { doc.layouts.splice(lay, 1); lay = 0; sel.clear(); commit(); refresh(); } }, 'Delete layout')),
    h('h3', {}, 'Magnetic stripe data'), TRACKS.map((t, i) => { const v = merge(doc.mag[i], fullRow(doc, row(), Math.max(0, rec)), Math.max(0, rec)), bad = doc.mag[i] && (row() || !/\{/.test(doc.mag[i])) && checkTrack(i, v); return h('div', {}, field(`Track ${i + 1}`, h('input', { value: doc.mag[i], title: t.note, placeholder: 'e.g. {ID}', onchange: e => { doc.mag = doc.mag.with(i, e.target.value); commit(); refreshPanel(); } })), bad && h('p', { className: 'err' }, `Track ${i + 1} ${bad}.`)); }),
    h('p', { className: 'dim' }, 'Write these with Tools, Encode cards, or export them as CSV from the print window.')];
}

// One person at a time: fill in the details, take the photo, print the card.
function recordPanel() {
  const { columns, rows } = doc.data, one = row();
  if (!one) return [h('p', { className: 'dim' }, 'There are no records yet. Add one here, or load a spreadsheet or database from Records.'), h('div', { className: 'btns' }, h('button', { onclick: addRecord }, 'Add a record'), h('button', { onclick: loadData }, 'Load file'))];
  const used = JSON.stringify(cur().sides.map(s => s.objects.map(o => [o.text, o.src, o.cond.field]))), on = c => used.includes(`{${c}}`) || used.includes(`{${c}|`) || used.includes(`"${c}"`);
  const F = c => {
    const v = String(one[c] ?? ''); if (!isPhoto(c)) return h('label', { className: 'f wide' }, h('span', {}, c), h('input', { value: v, oninput: e => { setCell(rec, c, e.target.value); patchCell(rec, c, e.target.value); } }));
    const o = cur().sides.flatMap(s => s.objects).find(x => linked(x) === c), url = resolveImage(doc, { src: `{${c}}` }, one, rec), choose = () => { sel = new Set(o ? [o.id] : []); };
    return h('div', { className: 'f wide' }, h('span', {}, c), url ? h('img', { className: 'face', src: url, alt: c }) : h('p', { className: 'dim', style: 'margin:0' }, 'No picture yet.'), h('div', { className: 'btns' }, h('button', { onclick: () => choosePhoto(c) }, 'Choose'), o && (/signature/i.test(c) ? h('button', { onclick: () => { choose(); takeSignature(); } }, 'Sign') : h('button', { onclick: () => { choose(); takePhoto(); } }, 'Camera')), url && o && h('button', { onclick: () => editPicture(o) }, 'Edit'), url && h('button', { onclick: () => { setCell(rec, c, ''); refresh(); } }, 'Remove')));
  };
  const a = columns.filter(on), b = columns.filter(c => !on(c));
  return [h('h3', {}, `Record ${rec + 1} of ${rows.length}`), h('div', { className: 'btns' }, h('button', { disabled: rec <= 0, onclick: () => go(rec - 1) }, 'Previous'), h('button', { disabled: rec >= rows.length - 1, onclick: () => go(rec + 1) }, 'Next'), h('button', { onclick: addRecord }, 'New'), h('button', { onclick: () => { const x = { ...one }; delete x.Printed; delete x.Encoded; const a = [...rows]; a.splice(rec + 1, 0, { ...Object.fromEntries(columns.map(c => [c, ''])), ...x }); setRows(a); rec++; commit(); refresh(); } }, 'Copy'), h('button', { onclick: () => { setRows(rows.filter((_, n) => n !== rec)); rec = Math.min(rec, doc.data.rows.length - 1); commit(); refresh(); toast('Record deleted. Undo brings it back.', 6000); } }, 'Delete')), h('button', { className: 'go full', onclick: () => printDialog('one') }, 'Print this card'), a.map(F), b.length ? h('details', {}, h('summary', {}, 'Not on this card'), b.map(F)) : null];
}
function addRecord() { const { columns, rows } = doc.data, c = columns.length ? columns : ['Name']; doc.data = { columns: c, rows: [...rows, Object.fromEntries(c.map(x => [x, '']))] }; rec = rows.length; tab = 'record'; commit(); refresh(); $('grid').scrollTop = 1e9; $('panel').querySelector('input')?.focus(); }
async function choosePhoto(c) { const [f] = await pickFiles('image/*'); if (!f) return; const [id] = await addAssets([f]); if (id) { setCell(rec, c, 'asset:' + id); refresh(); } }

// ---------- Records ----------
let recOpen = innerWidth > 820 && innerHeight > 700, find = '', findT;
// Show one changed value in the table without rebuilding it.
function patchCell(i, c, v) { const tr = $('grid').querySelector(`tr[data-i="${i}"]`), e = tr?.cells[doc.data.columns.indexOf(c) + 1]?.querySelector('input'); if (e && e.value !== v) e.value = v; }
const words = new WeakMap(), wordsOf = r => { let w = words.get(r); if (w === undefined) { w = Object.values(r).map(v => String(v ?? '')).filter(v => !v.startsWith('data:')).join('\n').toLowerCase(); words.set(r, w); } return w; };
function setCell(i, c, v) { const rows = [...doc.data.rows]; rows[i] = { ...rows[i], [c]: v }; setRows(rows); commit(`cell${i}${c}`); }
const PAGE = 200;
const fieldMenu = (c, at) => menu(at.clientX ? { x: at.clientX, y: at.clientY } : at, [['Text', 'text'], ['Barcode', 'barcode'], ['QR code', 'qr'], ['Photo', 'image']].map(([l, k]) => [`Add to card as ${l === 'QR code' ? l : l.toLowerCase()}`, () => addField_(c, k)]).concat([null, ['Sort A to Z', () => sortBy(c, 1)], ['Sort Z to A', () => sortBy(c, -1)], ['Rename field…', () => renameField(c)], ['Remove field', () => { doc.data = { columns: doc.data.columns.filter(x => x !== c), rows: doc.data.rows.map(({ [c]: _, ...r }) => r) }; commit(); refresh(); toast(`Removed ${c}. Undo brings it back.`, 6000); }]]));
function sortBy(c, d) { ticked.clear(); const me = row(), k = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' }), v = r => String(r[c] ?? '').trim(); setRows([...doc.data.rows].sort((a, b) => (!v(a) - !v(b)) || d * k.compare(v(a), v(b)))); rec = Math.max(0, doc.data.rows.indexOf(me)); commit(); refresh(); }
async function renameField(c) {
  const q = await ask(`Rename ${c}`, [['n', 'New name', c]]), n = q?.n.trim().replace(/[{}|]/g, ''); if (!n || n === c) return; if (doc.data.columns.includes(n)) return toast('There is already a field with that name.');
  const fix = t => (typeof t === 'string' ? t.replaceAll(`{${c}}`, `{${n}}`).replaceAll(`{${c}|`, `{${n}|`) : t); for (const l of doc.layouts) for (const x of l.sides) for (const o of x.objects) { if (o.text) o.text = fix(o.text); if (o.src) o.src = fix(o.src); if (o.cond?.field === c) o.cond = { ...o.cond, field: n }; }
  doc.mag = doc.mag.map(fix); doc.encode = { ...doc.encode, value: fix(doc.encode?.value) }; if (doc.layoutField === c) doc.layoutField = n; doc.data = { columns: doc.data.columns.map(x => (x === c ? n : x)), rows: doc.data.rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k === c ? n : k, v]))) }; commit(); refresh(); toast(doc.script?.includes(c) ? 'Renamed. Your script also mentions this field, so check it.' : 'Renamed everywhere it is used on the card.');
}
// Fetch the records again, keeping anything added here (photos, printed dates) for people who are still there.
async function refreshSource() {
  let t; try { toast('Fetching the latest records…'); t = await source(); } catch (e) { return alertBox('Could not refresh', String(e.message || e)); }
  const old = doc.data.rows, extra = doc.data.columns.filter(c => !t.columns.includes(c)), once = (a, c) => new Set(a.map(r => String(r[c]))).size === a.length, key = t.columns.find(c => doc.data.columns.includes(c) && once(t.rows, c) && once(old, c) && t.rows.some(r => old.some(o => String(o[c]) === String(r[c])))), by = new Map(key ? old.map(r => [String(r[key]), r]) : []);
  doc.data = { columns: [...t.columns, ...extra], rows: t.rows.map(r => ({ ...r, ...Object.fromEntries(extra.map(c => [c, by.get(String(r[key]))?.[c] ?? ''])) })) }; rec = Math.min(Math.max(rec, 0), doc.data.rows.length - 1); commit(); refresh(); toast(`${doc.data.rows.length} records, matched by ${key || 'nothing, so added details were cleared'}.`, 5000);
}
function colChip(c) { const b = h('button', { className: 'col', title: `Drag ${c} onto the card, or click for options`, onclick: e => fieldMenu(c, e.currentTarget) }, c); draggable(b, c, { over: onCard, drop: e => addField_(c, '', e) }); return b; }
// Records ticked for printing, by position. Cleared when the list is reordered or changes length.
const ticked = new Set(); let tickN = 0;
function refreshRecords(keepBar) {
  if (doc.data.rows.length !== tickN) { ticked.clear(); tickN = doc.data.rows.length; }
  const { columns, rows } = doc.data; $('bRecords').textContent = `Records (${rows.length})`; $('bRecords').setAttribute('aria-expanded', recOpen); $('grid').hidden = !recOpen;
  const B = (l, f) => h('button', { className: 'box', onclick: f }, l);
  if (!keepBar) $('recTools').replaceChildren(...(recOpen ? [rows.length ? h('input', { id: 'find', type: 'search', placeholder: 'Find records', ariaLabel: 'Find records', value: find, oninput: e => { find = e.target.value; clearTimeout(findT); findT = setTimeout(() => refreshRecords(true), 90); } }) : '', B('Load file', loadData), B('Connect', connect), source && B('Refresh', refreshSource), B('Add photos', addPhotos), rows.length && B('Crop faces', cropAllFaces), B('Add record', addRecord), B('Add field', addField), rows.length && B('Export CSV', () => download(toCsv(columns, rows.map(r => Object.fromEntries(columns.map(c => [c, /^data:/.test(r[c]) ? '(picture)' : r[c]])))), `${fileName()} records.csv`, 'text/csv'))].filter(Boolean) : []));
  if (!recOpen) return;
  if (!columns.length) return $('grid').replaceChildren(h('p', { className: 'empty' }, 'Load an Excel, CSV, SQLite or Access file to print one card per record, paste rows copied from a spreadsheet, or add records by hand. Files are read on this computer and never changed.'), !operator && h('p', { className: 'empty', style: 'padding-top:0' }, h('button', { className: 'box', onclick: () => { doc.data = structuredClone(sample().data); rec = 0; commit(); refresh(); toast('Three made-up people added. Drag a column heading onto the card.'); } }, 'Try it with sample records')));
  const q = find.trim().toLowerCase(), list = rows.map((_, i) => i).filter(i => !q || wordsOf(rows[i]).includes(q));
  const from = q ? 0 : Math.max(0, Math.floor(Math.max(rec, 0) / PAGE) * PAGE);
  $('grid').replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, h('input', { type: 'checkbox', title: 'Tick all, to choose which cards to print', ariaLabel: 'Tick all records', checked: list.length > 0 && list.every(i => ticked.has(i)), onchange: e => { for (const i of list) e.target.checked ? ticked.add(i) : ticked.delete(i); refreshRecords(true); } })), columns.map(c => h('th', { oncontextmenu: e => { e.preventDefault(); fieldMenu(c, e); } }, colChip(c))), h('th', {}, ''))),
    h('tbody', {}, list.slice(from, from + PAGE).map(i => { const r = rows[i]; return h('tr', { 'data-i': i, className: i === rec ? 'on' : '' }, h('td', { className: 'n', onclick: () => go(i) }, h('input', { type: 'checkbox', ariaLabel: `Tick record ${i + 1} for printing`, checked: ticked.has(i), onclick: e => e.stopPropagation(), onchange: e => { e.target.checked ? ticked.add(i) : ticked.delete(i); refreshRecords(true); } }), i + 1), columns.map(c => { const v = String(r[c] ?? ''), pic = /^data:image\/|^asset:/.test(v); return h('td', {}, pic ? h('img', { alt: c, src: v.startsWith('asset:') ? doc.assets[v.slice(6)]?.url || '' : v }) : h('input', { value: v, ariaLabel: `${c}, record ${i + 1}`, onfocus: () => { if (rec !== i) go(i, true); }, oninput: e => { setCell(i, c, e.target.value); } })); }), h('td', {}, h('button', { ariaLabel: `Delete record ${i + 1}`, onclick: () => { setRows(doc.data.rows.filter((_, n) => n !== i)); rec = Math.min(rec, doc.data.rows.length - 1); commit(); refresh(); } }, 'Delete'))); }))),
    q && !list.length ? h('p', { className: 'empty' }, 'No records contain that.') : list.length > PAGE ? h('p', { className: 'dim', style: 'padding:0 10px' }, `Showing ${from + 1} to ${Math.min(list.length, from + PAGE)} of ${list.length}. Use the record arrows at the top to move on.`) : '');
}
function go(i, quiet) { const old = Math.floor(rec / PAGE); rec = Math.max(0, Math.min(doc.data.rows.length - 1, i)); const li = layoutIndex(doc, row(), rec); if (doc.layoutField && Math.max(0, li) !== lay) { lay = Math.max(0, li); sel.clear(); } refreshTop(); refreshPanel(); draw(); if (recOpen && (find || old === Math.floor(rec / PAGE)) && $('grid').querySelector('tbody')) { $('grid').querySelector('tr.on')?.classList.remove('on'); const t = $('grid').querySelector(`tr[data-i="${rec}"]`); t?.classList.add('on'); if (!quiet) t?.scrollIntoView({ block: 'nearest' }); } else refreshRecords(); }
async function addField() { const v = await ask('Add a field', [['name', 'Field name', '']]); const n = v?.name.trim().replace(/[{}|]/g, ''); if (!n) return; if (doc.data.columns.includes(n)) return toast('There is already a field with that name.'); doc.data = { columns: [...doc.data.columns, n], rows: doc.data.rows.map(r => ({ ...r, [n]: '' })) }; commit(); refresh(); }
async function loadData() {
  const [f] = await pickFiles('.csv,.tsv,.txt,.xls,.xlsx,.xlsm,.db,.sqlite,.sqlite3,.mdb,.accdb'); if (!f) return; const b = new Uint8Array(await f.arrayBuffer()); let t;
  try { t = await readTables(b, f.name); } catch (e) { if (/password/i.test(e.message)) { const p = await ask('This database needs its password', [['pw', 'Password', '', 'password']]); if (!p) return; try { t = await readTables(b, f.name, p.pw); } catch (x) { return alertBox('Could not open the records', x.message); } } else return alertBox('Could not open the records', e.message); }
  if (!t.length) return alertBox('Nothing to load', 'That file has no tables.');
  let i = 0; if (t.length > 1) { const v = await ask('Which table holds the records?', [['t', 'Table', '0', 'select', Object.fromEntries(t.map((x, n) => [n, `${x.name} (${x.rows.length} records)`]))]]); if (!v) return; i = +v.t; }
  doc.data = { columns: t[i].columns, rows: t[i].rows }; rec = t[i].rows.length ? 0 : -1; commit(); refresh(); toast(`Loaded ${t[i].rows.length} records from ${f.name}.`);
}
async function addAssets(files) { const ids = []; const a = { ...doc.assets }; for (const f of files) { const b = new Uint8Array(await f.arrayBuffer()), m = MIME[sniff(b)]; if (!m) { toast(`${f.name} is not a supported picture.`); continue; } const id = uid(); a[id] = { name: f.name, url: toDataUrl(b, m) }; ids.push(id); } doc.assets = a; return ids; }
// Phone photos are often 12 megapixels. A card frame needs far less even at 600 dpi, so keep 1600 pixels on the long side.
async function slim(ids) {
  let n = 0; const a = { ...doc.assets };
  for (const id of ids) { const im = new Image(); im.src = a[id].url; try { await im.decode(); } catch { continue; } if (Math.max(im.naturalWidth, im.naturalHeight) <= 1600) continue; const u = canvasOf(im, 1600).toDataURL(/^data:image\/jpeg/.test(a[id].url) ? 'image/jpeg' : 'image/png', 0.93); if (u.length < a[id].url.length) { a[id] = { ...a[id], url: u }; n++; } }
  doc.assets = a; return n;
}
async function addPhotos() {
  const f = await pickFiles('image/*', true); if (!f.length) return; if (f.length > 20) toast(`Adding ${f.length} photos…`, 60000); const ids = await addAssets(f), less = await slim(ids); commit(); refresh();
  const names = new Set(ids.map(i => doc.assets[i].name.replace(/\.[^.]+$/, '').toLowerCase())), best = doc.data.columns.map(c => [c, doc.data.rows.filter(r => names.has(String(r[c] ?? '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '').toLowerCase())).length]).sort((a, b) => b[1] - a[1])[0];
  toast(best?.[1] ? `Added ${ids.length} photos${less ? `, ${less} reduced to card size` : ''}. ${best[1]} records match by file name on ${best[0]}.` : `Added ${ids.length} photos. No field matches their file names yet.`, 6000);
}
async function chooseImage(o) { const [f] = await pickFiles('image/*'); if (!f) return; const [id] = await addAssets([f]); if (id) { o.asset = id; if (o.name === 'Image') o.name = f.name.slice(0, 40); commit(); refreshPanel(); } }

// Webcam or file, then crop to the shape of the photo frame on the card.
async function takePhoto() {
  const frame = picked().find(o => o.type === 'image') || cur().sides.flatMap(s => s.objects).find(o => o.type === 'image' && o.src), ratio = frame ? frame.w / frame.h : 0.8, col = /^\{([^{}|]+)\}$/.exec(frame?.src || '')?.[1];
  if (!navigator.mediaDevices?.getUserMedia) return alertBox('No camera access', 'The browser only allows cameras on https pages, on localhost and in the desktop app. You can add photos from files instead.');
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } }); } catch (e) { return alertBox('Camera unavailable', e.name === 'NotAllowedError' ? 'Permission to use the camera was refused.' : 'No camera could be opened.'); }
  const video = h('video', { autoplay: true, muted: true, playsInline: true }), c = h('canvas', { className: 'crop', hidden: true }), z = h('input', { type: 'range', min: 1, max: 4, step: 0.01, value: 1 }); video.srcObject = stream; let shot, px = 0.5, py = 0.4;
  const out = document.createElement('canvas'); out.width = 900; out.height = Math.round(900 / ratio); c.width = out.width; c.height = out.height; c.style.cssText = 'width:auto;max-width:100%;margin:auto;touch-action:none';
  const paintCrop = () => { const s = Math.max(c.width / shot.width, c.height / shot.height) * z.value, w = shot.width * s, q = shot.height * s; c.getContext('2d').drawImage(shot, (c.width - w) * px, (c.height - q) * py, w, q); };
  z.oninput = paintCrop; c.onpointermove = e => { if (!e.buttons) return; const s = Math.max(c.width / shot.width, c.height / shot.height) * z.value, f = c.width / c.clientWidth; px = Math.max(0, Math.min(1, px + e.movementX * f / ((c.width - shot.width * s) || -1e9))); py = Math.max(0, Math.min(1, py + e.movementY * f / ((c.height - shot.height * s) || -1e9))); paintCrop(); };
  const take = h('button', { className: 'go', onclick: () => { shot = document.createElement('canvas'); shot.width = video.videoWidth; shot.height = video.videoHeight; shot.getContext('2d').drawImage(video, 0, 0); video.hidden = take.hidden = true; c.hidden = use.hidden = again.hidden = zl.hidden = false; const f = faceCrop(shot, ratio); if (f) { z.value = Math.min(4, c.width / f.w / Math.max(c.width / shot.width, c.height / shot.height)); px = shot.width - f.w > 1 ? Math.max(0, Math.min(1, f.x / (shot.width - f.w))) : 0.5; py = shot.height - f.h > 1 ? Math.max(0, Math.min(1, f.y / (shot.height - f.h))) : 0.5; } paintCrop(); } }, 'Take photo');
  const again = h('button', { hidden: true, className: 'box', onclick: () => { video.hidden = take.hidden = false; c.hidden = use.hidden = again.hidden = zl.hidden = true; } }, 'Retake'), zl = field('Zoom', z); zl.hidden = true;
  const use = h('button', { hidden: true, className: 'go', onclick: () => { const id = uid(); doc.assets = { ...doc.assets, [id]: { name: `photo-${id}.jpg`, url: c.toDataURL('image/jpeg', 0.92) } }; if (col && row()) { const rows = [...doc.data.rows]; rows[rec] = { ...rows[rec], [col]: 'asset:' + id }; setRows(rows); } else if (frame) frame.asset = id; else { objs().push(newObject('image', { asset: id, name: 'Photo' })); } commit(); $('dlg').close(); refresh(); } }, 'Use photo');
  await dialog('Take a photo', [h('p', { className: 'dim' }, col && row() ? `For record ${rec + 1}.` : 'Drag the picture to position it after you take it.'), video, c, zl], [again, take, use]); stream.getTracks().forEach(t => t.stop());
}

// Store a finished picture against the record's field when there is one, otherwise on the object itself.
function storePicture(o, url, name) {
  const id = uid(), col = /^\{([^{}|]+)\}$/.exec(o.src || '')?.[1]; doc.assets = { ...doc.assets, [id]: { name, url } };
  if (col && row()) { const rows = [...doc.data.rows]; rows[rec] = { ...rows[rec], [col]: 'asset:' + id }; setRows(rows); } else o.asset = id;
  commit(); refresh();
}
async function editPicture(o) {
  const e = await getImage(resolveImage(doc, o, row(), rec)).promise; if (e.failed) return; let src = canvasOf(e.img), t; const st = { turn: 0, flipX: false, flipY: false, brightness: 1, contrast: 1, saturation: 1, bg: 0 }, view = h('div', { className: 'prev checker' }); let out;
  const redo_ = () => { clearTimeout(t); t = setTimeout(() => { out = adjust(src, st); if (st.bg > 0) out = removeBackground(out, st.bg); view.replaceChildren(out); }, 40); };
  const rng = (k, l, a, b, c) => field(l, h('input', { type: 'range', min: a, max: b, step: c, value: st[k], oninput: x => { st[k] = +x.target.value; redo_(); } })), B = (l, f) => h('button', { onclick: f }, l); redo_();
  await dialog('Edit picture', [view, h('div', { className: 'btns' }, B('Turn left', () => { st.turn = (st.turn + 270) % 360; redo_(); }), B('Turn right', () => { st.turn = (st.turn + 90) % 360; redo_(); }), B('Mirror', () => { st.flipX = !st.flipX; redo_(); }), B('Flip', () => { st.flipY = !st.flipY; redo_(); }), B('Crop to face', () => { const c = adjust(src, { turn: st.turn, flipX: st.flipX, flipY: st.flipY }), f = faceCrop(c, o.w / o.h); if (!f) return toast('No face was found in this picture.'); src = crop(c, f); st.turn = 0; st.flipX = st.flipY = false; redo_(); })),
    rng('bg', 'Remove backdrop', 0, 40, 1), rng('brightness', 'Brightness', 0.4, 1.8, 0.02), rng('contrast', 'Contrast', 0.4, 1.8, 0.02), rng('saturation', 'Colour', 0, 2, 0.02), h('p', { className: 'dim' }, 'Backdrop removal works best on a plain, evenly lit background.')],
  [h('button', { className: 'go', onclick: () => { clearTimeout(t); out = adjust(src, st); if (st.bg > 0) out = removeBackground(out, st.bg); $('dlg').close(); storePicture(o, out.toDataURL('image/png'), `edited-${uid()}.png`); } }, 'Apply')]);
}
async function cropAllFaces() {
  const o = picked().find(x => x.type === 'image' && x.src) || cur().sides[side].objects.find(x => x.type === 'image' && x.src), col = /^\{([^{}|]+)\}$/.exec(o?.src || '')?.[1]; if (!col) return toast('Add a photo linked to a field first.');
  const rows = [...doc.data.rows], assets = { ...doc.assets }; let done = 0, none = 0;
  for (let i = 0; i < rows.length; i++) { const u = resolveImage(doc, o, rows[i], i); if (!u) continue; const e = await getImage(u).promise; if (e.failed) continue; const c = canvasOf(e.img), f = faceCrop(c, o.w / o.h); if (!f) { none++; continue; } const id = uid(); assets[id] = { name: `face-${id}.jpg`, url: crop(c, f).toDataURL('image/jpeg', 0.92) }; rows[i] = { ...rows[i], [col]: 'asset:' + id }; done++; toast(`Cropped ${done} photos…`); await new Promise(r => setTimeout(r)); }
  if (done) { doc.assets = assets; setRows(rows); commit(); refresh(); } toast(`Cropped ${done} photos to the face.${none ? ` No face was found in ${none}.` : ''}`, 6000);
}
async function takeSignature() {
  const c = h('canvas', { width: 1000, height: 360, style: 'width:100%;background:#fff;border:1px solid var(--line);border-radius:5px;touch-action:none' }), x = c.getContext('2d'); x.lineWidth = 6; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#10131a'; let p = null, b = null;
  const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); p = at(e); }; c.onpointerup = () => (p = null);
  c.onpointermove = e => { if (!p) return; for (const v of e.getCoalescedEvents?.() || [e]) { const q = at(v); x.lineWidth = v.pointerType === 'pen' ? 3 + v.pressure * 7 : 6; x.beginPath(); x.moveTo(...p); x.lineTo(...q); x.stroke(); p = q; b ??= [q[0], q[1], q[0], q[1]]; b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])]; } };
  await dialog('Signature', [h('p', { className: 'dim' }, row() ? `For record ${rec + 1}. Sign with a pen, finger or mouse.` : 'Sign with a pen, finger or mouse.'), c], [h('button', { className: 'box', onclick: () => { x.clearRect(0, 0, c.width, c.height); b = null; } }, 'Clear'), h('button', { className: 'go', onclick: () => {
    if (!b) return; $('dlg').close(); let o = picked().find(q => q.type === 'image') || cur().sides.flatMap(s => s.objects).find(q => q.type === 'image' && /signature/i.test(q.name));
    if (!o) { if (row() && !doc.data.columns.includes('Signature')) doc.data = { columns: [...doc.data.columns, 'Signature'], rows: doc.data.rows.map(r => ({ ...r, Signature: '' })) }; o = newObject('image', { name: 'Signature', src: row() ? '{Signature}' : '', fit: 'contain', w: 35, h: 11, x: doc.card.w / 2 - 17.5, y: doc.card.h - 14 }); objs().push(o); sel = new Set([o.id]); }
    storePicture(o, crop(c, { x: Math.max(0, b[0] - 12), y: Math.max(0, b[1] - 12), w: Math.min(c.width, b[2] - b[0] + 24), h: Math.min(c.height, b[3] - b[1] + 24) }).toDataURL('image/png'), `signature-${uid()}.png`);
  } }, 'Use signature')]);
}
// Small line drawings for phone, email, address and the like, in any colour.
async function clipArt() {
  let colour = objs().findLast(o => o.type === 'text' && !/^#f[0-9a-f]f[0-9a-f]f[0-9a-f]$/i.test(o.color))?.color || '#16181d'; const grid_ = h('div', { className: 'prev arts' });
  const use = n => { $('dlg').close(); const id = uid(); doc.assets = { ...doc.assets, [id]: { name: `${n}.svg`, url: clipart(n, colour) } }; add('image', { name: n, asset: id, fit: 'contain', w: 8, h: 8, x: Math.round(doc.card.w / 2 - 4), y: Math.round(doc.card.h / 2 - 4) }); };
  const show = () => grid_.replaceChildren(...Object.keys(CLIPART).map(n => h('button', { className: 'tpl', title: n, onclick: () => use(n) }, h('img', { alt: '', src: clipart(n, colour) }), n))); show();
  await dialog('Clip art', [field('Colour', h('input', { type: 'color', list: 'swatches', value: colour, oninput: e => { colour = e.target.value; show(); } })), grid_, h('p', { className: 'dim' }, 'Choose one to put it on the card, then drag and resize it. For your own artwork use the Image tool.')]);
}
async function chooseBackground() {
  let a = '#12324a', b = '#1b6a7d', kind = Object.keys(BACKGROUNDS)[0]; const prev = h('div', { className: 'prev' });
  const show = () => prev.replaceChildren(h('img', { alt: kind, src: BACKGROUNDS[kind](doc.card.w, doc.card.h, a, b), style: 'width:100%;background:#fff;border:1px solid var(--line);border-radius:6px' })); show();
  await dialog('Backdrop', [prev, field('Pattern', h('select', { onchange: e => { kind = e.target.value; show(); } }, Object.keys(BACKGROUNDS).map(k => h('option', { selected: k === kind }, k)))), field('Colours', h('input', { type: 'color', value: a, oninput: e => { a = e.target.value; show(); } }), h('input', { type: 'color', value: b, oninput: e => { b = e.target.value; show(); } })), h('p', { className: 'dim' }, 'Fine-line patterns and microtext make a card harder to copy. They need a 300 dpi printer or better.')],
    [h('button', { className: 'box', onclick: () => { $('dlg').close(); add('text', { name: 'Microtext', text: microtext(doc.name), size: 2.2, w: doc.card.w - 8, h: 1.2, x: 4, y: doc.card.h - 5, fit: 'none', color: a }); } }, 'Add microtext line'), h('button', { className: 'go', onclick: () => { $('dlg').close(); const id = uid(); doc.assets = { ...doc.assets, [id]: { name: `${kind}.svg`, url: BACKGROUNDS[kind](doc.card.w, doc.card.h, a, b) } }; objs().unshift(newObject('image', { name: kind, asset: id, x: 0, y: 0, w: doc.card.w, h: doc.card.h, locked: true })); commit(); refreshPanel(); } }, 'Add to card')]);
}
// Start screen: blank card, a template, or an existing file.
async function start(first) {
  const list = h('div', { className: 'prev' }), pick = async make => { $('dlg').close(); if (await sure()) load(make()); };
  const blank = (w, hh, l) => h('button', { className: 'tpl', onclick: () => pick(() => { const d = newDoc(); d.card = { ...d.card, w, h: hh }; return d; }) }, h('span', { className: 'blank', style: `width:${w * 1.5}px;height:${hh * 1.5}px` }), l);
  list.append(blank(85.6, 53.98, 'Blank card'), blank(53.98, 85.6, 'Blank card, portrait')); Object.entries(TEMPLATES).forEach(([n, f]) => { const b = h('button', { className: 'tpl', onclick: () => pick(f) }, n), d = f(); list.append(b); renderSide(d, 0, d.data.rows[0], 0, 110).then(c => b.prepend(c)); });
  const old = operator ? [] : await window.desktop?.recents?.().catch(() => []) || [], recent = old.length ? h('div', { className: 'recent' }, h('h3', {}, 'Recent designs'), old.slice(0, 6).map(f => h('button', { title: f.path, onclick: () => { $('dlg').close(); openRecent(f.path); } }, h('b', {}, f.name), h('span', { className: 'dim' }, `${f.folder.split(/[\\/]/).pop()}, ${new Date(f.time).toLocaleDateString('en-GB')}`)))) : null;
  await dialog(first ? 'What would you like to make?' : 'New card', [recent, recent && h('h3', {}, 'Start something new'), list], [window.desktop?.templates && h('button', { className: 'box', onclick: () => { $('dlg').close(); templates(); } }, 'More templates'), h('button', { className: 'box', onclick: () => { $('dlg').close(); openAny(); } }, 'Open or import a file')].filter(Boolean), first ? 'Look around the sample' : 'Cancel');
}
// Live sources. Sheets need only a link; database servers need the desktop app, since browsers cannot open those connections.
async function connect() {
  const kinds = { sheet: 'Google Sheets or CSV link', ...(window.desktop ? { postgres: 'PostgreSQL', mysql: 'MySQL or MariaDB', mssql: 'Microsoft SQL Server', odbc: 'ODBC (Oracle, DB2, others)', ldap: 'Active Directory (LDAP)' } : {}) };
  const v = await ask('Connect to records', [['kind', 'Source', '', 'select', kinds]], window.desktop ? '' : 'PostgreSQL, MySQL, SQL Server, ODBC and Active Directory are available in the Windows and Linux desktop app.'); if (!v) return; let t, again;
  try {
    if (v.kind === 'sheet') {
      const q = await ask('Google Sheets or CSV link', [['url', 'Link', '', 'url']], 'The sheet must be shared so that anyone with the link can view it.'); if (!q?.url) return;
      const m = /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(q.url), gid = /[#&?]gid=(\d+)/.exec(q.url)?.[1] || '0', url = m && !/\/pub/.test(q.url) ? `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv&gid=${gid}` : q.url;
      if (!/^https?:/i.test(url)) throw new Error('That is not a web address.');
      again = async () => { const b = window.desktop ? new Uint8Array(await window.desktop.fetch(url)) : new Uint8Array(await (await fetch(url)).arrayBuffer());
      if (sniff(b) === 'xml' || /^\s*<(!doctype|html)/i.test(new TextDecoder().decode(b.subarray(0, 200)))) throw new Error('The link returned a web page, not data. Check that the sheet is shared with anyone who has the link.'); return (await readTables(b, 'Sheet.csv'))[0]; }; t = await again();
    } else {
      const ld = v.kind === 'ldap', q = await ask(kinds[v.kind], ld ? [['host', 'Server', 'ldaps://dc.example.local'], ['user', 'User', 'user@example.local'], ['password', 'Password', '', 'password'], ['base', 'Search in', 'DC=example,DC=local'], ['filter', 'Filter', '(&(objectCategory=person)(objectClass=user))'], ['attrs', 'Fields', 'givenName,sn,title,department,employeeID,mail,thumbnailPhoto']] : v.kind === 'odbc' ? [['host', 'Data source name or connection string', ''], ['user', 'User', ''], ['password', 'Password', '', 'password'], ['sql', 'Query', 'select * from people', 'textarea']] : [['host', 'Server', 'localhost'], ['port', 'Port', { postgres: '5432', mysql: '3306', mssql: '1433' }[v.kind]], ['database', 'Database', ''], ['user', 'User', ''], ['password', 'Password', '', 'password'], ['tls', 'Encryption', '', 'select', { verify: 'On', trust: 'On, accept any certificate', off: 'Off' }], ['sql', 'Query', 'select * from people', 'textarea']], 'Use an account that can only read. Connection details and passwords are not saved.');
      if (!q) return; again = async () => { const r = await window.desktop.query({ kind: v.kind, ...q }); return { columns: r.columns, rows: r.rows.map(x => Object.fromEntries(r.columns.map(c => [c, cell(x[c])]))) }; }; t = await again();
    }
  } catch (e) { return alertBox('Could not connect', String(e.message || e).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')); }
  doc.data = { columns: t.columns, rows: t.rows }; source = again; T.log('Loaded records', `${t.rows.length} from ${kinds[v.kind]}`); rec = t.rows.length ? 0 : -1; find = ''; commit(); refresh(); toast(`Loaded ${t.rows.length} records.`);
}

// ---------- Dialogs and files ----------
function dialog(title, body, buttons = [], cancel = 'Cancel') { const d = $('dlg'); d.replaceChildren(h('h2', {}, title), ...body.filter(Boolean), h('div', { className: 'end' }, cancel && h('button', { className: 'box', onclick: () => d.close() }, cancel), buttons)); if (!d.open) d.showModal(); return new Promise(r => d.addEventListener('close', () => r(d.returnValue), { once: true })); }
const alertBox = (t, m) => dialog(t, [h('p', {}, m)], [], 'Close');
async function ask(title, fields, note) {
  let ok = null; const t = x => x.target.tagName !== 'TEXTAREA'; const els = fields.map(([k, l, v, t, opts]) => [k, l, t === 'select' ? h('select', {}, Object.entries(opts).map(([a, b]) => h('option', { value: a }, b))) : t === 'textarea' ? h('textarea', { value: v, spellcheck: false }) : h('input', { type: t || 'text', value: v, autocomplete: 'off' })]);
  const yes = () => { ok = Object.fromEntries(els.map(([k, , e]) => [k, e.value])); $('dlg').close(); }; els.forEach(([, , e]) => e.addEventListener('keydown', x => x.key === 'Enter' && t(x) && yes()));
  await dialog(title, [...els.map(([, l, e]) => field(l, e)), note && h('p', { className: 'dim' }, note)], [h('button', { className: 'go', onclick: yes }, 'OK')]); return ok;
}
async function sure(title = 'Save your changes first?') {
  if (!dirty) return true; let ok = false; const close = () => $('dlg').close();
  await dialog(title, [h('p', {}, `“${doc.name}” has changes that have not been saved.`)], [h('button', { className: 'box', onclick: () => { ok = 'drop'; close(); } }, 'Don’t save'), h('button', { className: 'go', onclick: () => { ok = 'save'; close(); } }, 'Save')]);
  return ok === 'save' ? !!await save() : !!ok;
}
window.desktop?.onClose?.(async () => { if (navigator.webdriver && !window.askOnClose) return true; const was = dirty, ok = await sure('Save before closing?'); if (ok && was && dirty) { try { const st = (await idb()).transaction('s', 'readwrite').objectStore('s'); st.delete('last'); st.delete(PICS); await new Promise(r => { st.transaction.oncomplete = st.transaction.onabort = r; }); } catch { /* nothing stored */ } } return ok; });
function pickFiles(accept, multiple = false) { return new Promise(r => { const f = $('file'); f.accept = accept; f.multiple = multiple; f.value = ''; f.onchange = () => r([...f.files]); f.oncancel = () => r([]); f.click(); }); }
function download(data, name, mime) { const u = URL.createObjectURL(new Blob([data], { type: mime })), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); }
const fileName = () => doc.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'card';
async function save(as) {
  let b = saveDoc(doc); if (secret) { toast('Locking with your password…'); b = await lock(b, secret); } T.log('Saved design');
  if (window.desktop?.saveFile) { let at; try { at = await window.desktop.saveFile(as ? '' : path, `${fileName()}.cardw`, b); } catch (e) { return void alertBox('Could not save', plain(e)); } if (!at) return; path = at; dirty = false; autosave(); toast('Saved.'); return true; }
  if (window.showSaveFilePicker && window.isSecureContext) try { if (!handle || as) handle = await showSaveFilePicker({ suggestedName: `${fileName()}.cardw`, types: [{ description: 'Cardwright design', accept: { 'application/zip': ['.cardw'] } }] }); const w = await handle.createWritable(); await w.write(b); await w.close(); dirty = false; autosave(); toast('Saved.'); return true; } catch (e) { if (e.name === 'AbortError') return; handle = null; }
  download(b, `${fileName()}.cardw`, 'application/zip'); dirty = false; autosave(); toast('Saved to your downloads.'); return true;
}
async function setPassword() {
  if (!globalThis.crypto?.subtle) return alertBox('Password', 'Password protection needs the desktop app or an https page.');
  const q = await ask(secret ? 'Change or remove the password' : 'Protect this design with a password', [['a', 'Password', '', 'password'], ['b', 'Again', '', 'password']], 'Leave both empty for no password. A forgotten password cannot be recovered. Save the design afterwards.'); if (!q) return;
  if (q.a !== q.b) return alertBox('Password', 'The two passwords are not the same.'); secret = q.a; dirty = true; autosave(); toast(secret ? 'The design will be locked when you save it.' : 'The design will be saved without a password.');
}
async function openAny() {
  if (window.desktop?.openDialog) { const f = await window.desktop.openDialog(); if (f) openFile(f.name, new Uint8Array(f.bytes), f.path); return; }
  if (window.showOpenFilePicker && !navigator.webdriver) try { const [x] = await showOpenFilePicker({ types: [{ description: 'Card designs', accept: { 'application/zip': ['.cardw', '.card', '.cardmodel', '.cardBackup', '.cardTemplate'] } }] }), f = await x.getFile(); return openFile(f.name, new Uint8Array(await f.arrayBuffer()), '', x); } catch (e) { if (e.name === 'AbortError') return; }
  const [f] = await pickFiles('.cardw,.card,.cardmodel,.cardBackup,.cardTemplate'); if (f) openFile(f.name, new Uint8Array(await f.arrayBuffer()));
}
// The user's own templates, with a preview of each, sorted by the first word of the name.
async function templates() {
  const W = window.desktop, grid_ = h('div', { className: 'prev gallery' }), chips = h('div', { className: 'btns' }), words = h('input', { type: 'search', placeholder: 'Find a template', ariaLabel: 'Find a template' }); let list = await W.templates('list'), group = '';
  const thumb = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { thumb.unobserve(e.target); fill(e.target).catch(() => e.target.append(h('span', { className: 'dim' }, 'No preview'))); } }, { root: null, rootMargin: '200px' });
  const read = async f => { const b = new Uint8Array(await W.templates('open', f.path)); return b; }, make = (f, b) => (isIdAll(b) ? importIdAll(b, `${f.name}.x`) : { doc: loadDoc(b), notes: [] });
  const fill = async el => { const b = await read(el.file), u = isIdAll(b) && previews(b)[0]; el.querySelector('.shot').replaceChildren(u ? h('img', { src: u, alt: '' }) : isLocked(b) ? h('span', { className: 'dim' }, 'Has a password') : await (async d => renderSide(d, 0, d.data.rows[0] || null, 0, 110))(loadDoc(b))); };
  const use = async f => { try { const b = await read(f); if (isLocked(b)) return openFile(`${f.name}.cardw`, b); const r = make(f, b); $('dlg').close(); if (!await sure()) return; load(r.doc, true); opened = true; if (r.notes.length) alertBox(`Started from ${f.name}`, r.notes.join(' ')); } catch (e) { alertBox('Could not open that template', plain(e)); } };
  const kind = f => (f.mine ? 'My own' : (/^([A-Za-z]{3,})[-_ ]?\d/.exec(f.name)?.[1] || 'Other').replace(/([a-z])([A-Z])/g, '$1 $2'));
  const show = () => {
    const kinds = [...new Set(list.files.map(kind))].sort((a, b) => (a === 'My own' ? -1 : b === 'My own' ? 1 : a.localeCompare(b))), q = words.value.trim().toLowerCase(); if (!kinds.includes(group)) group = ''; thumb.disconnect();
    chips.replaceChildren(...(kinds.length > 1 ? ['', ...kinds].map(k => h('button', { ariaPressed: String(group === k), onclick: () => { group = k; show(); } }, k || 'All')) : []));
    const fs = list.files.filter(f => (!group || kind(f) === group) && (!q || f.name.toLowerCase().includes(q)));
    grid_.replaceChildren(...fs.map(f => { const b = h('button', { className: 'tpl', title: f.name, onclick: () => use(f) }, h('span', { className: 'shot' }), h('span', {}, f.name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' '))); b.file = f; thumb.observe(b); return b; }));
    if (!fs.length) grid_.append(h('p', { className: 'dim' }, list.files.length ? 'No templates match.' : 'No templates yet. Save one of your designs with File, Save as template, or choose a folder that holds some.'));
  };
  words.oninput = show; show(); const done = dialog('Templates', [list.offer && h('p', {}, 'ID-ALL is on this computer. Choose its folder below to use its templates here too.'), words, chips, grid_], [list.folder && h('button', { className: 'box', onclick: async () => { list = await W.templates('forget'); show(); } }, 'Remove other folder'), h('button', { className: 'box', onclick: async () => { list = await W.templates('folder'); show(); } }, 'Choose a folder…')].filter(Boolean)); $('dlg').classList.add('wide'); await done; $('dlg').classList.remove('wide'); thumb.disconnect();
}
const plain = e => String(e.message || e).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '');
async function saveTemplate() { const v = await ask('Save as template', [['n', 'Template name', doc.name]], 'Records are left out, so the template holds the design only.'); if (!v?.n.trim()) return; try { if (await window.desktop.templates('save', v.n, saveDoc({ ...doc, name: v.n.trim(), data: { columns: doc.data.columns, rows: [] } }))) toast('Template saved. Find it under File, Templates.'); } catch (e) { alertBox('Could not save the template', plain(e)); } }

// ---------- Updates (desktop app) ----------
let upd = null;
function showUpdate(i) { upd = i; const b = $('bUpdate'); b.hidden = operator || !['ready', 'available'].includes(i.state); b.textContent = i.state === 'ready' ? 'Update ready' : 'Update available'; b.title = `Version ${i.next}`; $('dlg').querySelector('#upd')?.replaceChildren(...updateBody()); }
function updateBody() {
  const i = upd, W = window.desktop, B = (l, f, go) => h('button', { className: go ? 'go' : 'box', onclick: f }, l), act = async (w, a) => { try { showUpdate(await W.update(w, a)); } catch (e) { toast(plain(e), 7000); } };
  const say = { idle: `You have version ${i.version}.`, checking: 'Checking…', none: `You have version ${i.version}, which is the latest.`, downloading: `Downloading version ${i.next}… ${i.done}%`, ready: `Version ${i.next} is ready to install. You have ${i.version}.`, available: `Version ${i.next} is out. You have ${i.version}.`, failed: `You have version ${i.version}. ${i.error}` }[i.state];
  return [h('p', { role: 'status' }, say), i.next && i.notes && h('div', { className: 'notes' }, i.notes), h('div', { className: 'btns' }, i.state === 'ready' && B(i.how === 'deb' ? 'Install and restart' : 'Restart and update', () => act('install'), true), i.state === 'available' && B('Open the download page', () => act('site'), true), ['idle', 'none', 'failed'].includes(i.state) && B('Check now', () => act('check'))),
    i.state === 'ready' && h('p', { className: 'dim' }, i.how === 'deb' ? 'Your system will ask for your password.' : i.auto ? 'Or just carry on. It installs by itself next time you close Cardwright.' : 'You will be asked to save first.'),
    h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: i.auto, onchange: e => act('auto', e.target.checked) }), i.how === 'link' ? 'Check for updates automatically' : 'Update automatically'), h('p', { className: 'dim' }, 'Checking contacts github.com. Nothing about you or your cards is sent.')].filter(Boolean);
}
async function updates() { upd = await window.desktop.update('info'); await dialog('Updates', [h('div', { id: 'upd' }, updateBody())], [], 'Close'); }
$('bUpdate').onclick = updates; window.desktop?.onUpdate?.(showUpdate);
async function openRecent(p) { try { const f = await window.desktop.openRecent(p); openFile(f.name, new Uint8Array(f.bytes), f.path); } catch (e) { toast('That file could not be opened. It may have been moved.'); } }
let opened = false;
async function openFile(name, b, at = '', from = null) {
  $('dlg').close(); opened = true;
  if (!await sure()) return;
  if (/\.cardw$/i.test(name)) { let pw = ''; if (isLocked(b)) { for (let why = ''; ;) { const q = await ask('This design is password protected', [['pw', 'Password', '', 'password']], why); if (!q) return; try { b = await unlock(b, q.pw); pw = q.pw; break; } catch (e) { why = e.message; } } }
    try { load(loadDoc(b)); secret = pw; path = at; handle = from; autosave(); toast(`Opened ${name}.`); T.log('Opened design'); } catch (e) { alertBox('Could not open that file', e.message); } return; }
  if (isIdAll(b)) { let d; try { d = importIdAll(b, name); } catch (e) { return alertBox('Could not read that file', e.message); } load(d.doc, true); if (d.notes.length) alertBox(`Opened ${name}`, d.notes.join(' ')); else toast(`Opened ${name}. Saving makes a Cardwright copy.`); return; }
  toast('Reading the cardPresso file…'); let r; try { r = await importCard(b, name); } catch (e) { return alertBox('Could not read that file', e.message); }
  if (r.container.encrypted) {
    const d = await previewDoc(b, name).catch(() => null); let go = false;
    await dialog('This design is locked', [h('p', {}, 'cardPresso locks the .card files it saves, so the objects inside cannot be read.'), d && h('p', {}, 'Its preview picture can be. Cardwright can place that on a new card, faint and never printed, so you can build the design again on top of it.'), h('p', {}, 'If you still have ID-ALL, try opening the card there and saving it as a template. Cardwright can open templates in full.')], d ? [h('button', { className: 'go', onclick: () => { go = true; $('dlg').close(); } }, 'Trace over the preview')] : [], d ? 'Cancel' : 'Close');
    if (go) load(d, true); return;
  }
  const { report: q, container: c } = r, imgs = Object.keys(r.doc.assets).length, usable = q.mapped || imgs;
  const summary = q.mapped ? `Found ${q.mapped} design object${q.mapped === 1 ? '' : 's'} and ${imgs} picture${imgs === 1 ? '' : 's'}. Positions, fonts and colours are a best guess, so compare the result with the original before printing.` : imgs ? `No design objects were recognised, but ${imgs} pictures were recovered and will be placed on the card.` : 'Nothing in this file could be recognised yet.';
  const notes = [...q.guesses.filter(x => !x.startsWith('No design objects')), ...c.notes, ...q.skipped.slice(0, 8), q.skipped.length > 8 && `and ${q.skipped.length - 8} more items skipped`].filter(Boolean); let yes = false;
  await dialog('Import from cardPresso (experimental)', [h('p', {}, summary), notes.length ? h('ul', {}, notes.map(n => h('li', {}, n))) : null, h('details', { open: !q.mapped }, h('summary', {}, 'Structure report'), h('p', { className: 'dim' }, 'Describes how the file is built so support can be improved. Text and names are replaced by their lengths, but read it before sharing.'), h('pre', { id: 'diag' }, r.diagnostics), h('div', { className: 'btns' }, h('button', { onclick: () => navigator.clipboard.writeText(r.diagnostics).then(() => toast('Copied.'), () => toast('Copying was blocked. Use Save instead.')) }, 'Copy'), h('button', { onclick: () => download(r.diagnostics, 'card-structure.txt', 'text/plain') }, 'Save')))],
    usable ? [h('button', { className: 'go', onclick: () => { yes = true; $('dlg').close(); } }, 'Import')] : [], usable ? 'Cancel' : 'Close');
  if (!yes) return; if (!q.mapped) Object.entries(r.doc.assets).slice(0, 12).forEach(([id, a], i) => r.doc.layouts[0].sides[0].objects.push(newObject('image', { asset: id, name: a.name.slice(0, 40), fit: 'contain', x: 3 + (i % 4) * 20, y: 3 + Math.floor(i / 4) * 16, w: 18, h: 14 })));
  load(r.doc, true);
}

// ---------- Print and export ----------
// Turns Windows' printer flags into words. Silence from the driver is not proof that all is well, so it says who is speaking.
function printerSays(s) {
  if (!s) return ['Windows cannot tell whether this printer is ready.']; const w = [[0x8, 'a card is jammed'], [0x10, 'it is out of cards'], [0x40, 'there is a problem with the cards'], [0x40000, 'the ribbon has run out'], [0x20000, 'the ribbon is running low'], [0x400000, 'the cover is open'], [0x100000, 'it needs attention'], [0x1, 'it is paused']].filter(([b]) => s.flags & b).map(x => x[1]), off = s.offline || s.flags & 0x80, q = s.jobs ? ` ${s.jobs} job${s.jobs === 1 ? ' is' : 's are'} waiting.` : '';
  if (off) return [h('span', { className: 'err' }, `Windows says this printer is offline. Check it is switched on and plugged in.${q}`)]; if (w.length || s.flags & 0x2) return [h('span', { className: 'err' }, `Windows says ${w.join(', and ') || 'the printer has an error'}.${q}`)];
  return [`Windows says this printer is ready.${q}`];
}
const labelOf = i => doc.data.columns.map(c => String(doc.data.rows[i]?.[c] ?? '')).filter(v => v && !/^data:|^asset:/.test(v)).slice(0, 2).join(' ') || `record ${i + 1}`;
async function printDialog(which) {
  const printers = window.desktop ? await window.desktop.printers().catch(() => []) : [];
  const chosen = doc.layoutField && doc.data.rows.length ? doc : { ...doc, layouts: [cur()] };
  const n = doc.data.rows.length, todo = () => doc.data.rows.map((_, i) => i).filter(i => !String(doc.data.rows[i].Printed ?? '').trim()), tracked = n > 0 && doc.data.columns.includes('Printed');
  const st = { mark: tracked, which: ticked.size && which !== 'one' ? 'ticked' : which === 'one' || !n ? 'one' : tracked ? 'todo' : 'all', range: `1-${n}`, copies: 1, layout: 'card', dpi: 300, rotateBack: false, device: (printers.find(p => p.name === lastPrinter()) || printers.find(p => isMagicard(p.name)))?.name || '', silent: false, faces: 'both' };
  // Each card in the run takes the next counter number.
  const counts = JSON.stringify(doc.layouts).includes('{counter'), number = js => (counts ? js.map((j, i) => ({ ...j, row: { ...j.row, counter: (doc.counter || 1) + i } })) : js);
  const jobs = () => {
    if (!n) return number(Array.from({ length: Math.max(1, +st.copies || 1) }, (_, i) => ({ row: null, index: i })));
    let ix = st.which === 'all' ? doc.data.rows.map((_, i) => i) : st.which === 'todo' ? todo() : st.which === 'ticked' ? [...ticked].filter(i => i < n).sort((a, b) => a - b) : st.which === 'found' ? doc.data.rows.map((_, i) => i).filter(i => wordsOf(doc.data.rows[i]).includes(find.trim().toLowerCase())) : st.which === 'one' ? [Math.max(0, rec)] : st.range.split(',').flatMap(s => { const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(s); if (!m) return []; const a = +m[1], b = Math.min(n, +(m[2] || a)); return a > b ? [] : Array.from({ length: b - a + 1 }, (_, i) => a + i - 1); }).filter(i => i >= 0 && i < n);
    ix = [...new Set(ix)]; if (st.reverse) ix.reverse(); return number(ix.flatMap(i => Array.from({ length: Math.max(1, +st.copies || 1) }, () => ({ row: doc.data.rows[i], index: i }))));
  };
  const sides = () => (!doc.twoSided || st.faces === 'front' ? [0] : st.faces === 'back' ? [1] : [0, 1]), info = h('div', {}), prev = h('div', { className: 'prev' }), buttons = [];
  let tick = 0;
  const check = async () => {
    const t = ++tick, js = jobs(), seen = new Map(), uniq = [...new Map(js.map(j => [j.index, j])).values()]; info.textContent = `Checking ${js.length} cards…`;
    if (js[0]) prev.replaceChildren(...await Promise.all(sides().map(s => renderSide(chosen, s, js[0].row, js[0].index, 150)))); else prev.replaceChildren();
    let last = performance.now(); const add = (k, n_) => { const a = seen.get(k); a ? a.push(n_) : seen.set(k, [n_]); };
    for (let x = 0; x < uniq.length; x++) {
      const j = uniq[x]; for (const s of sides()) for (const i of await checkSide(chosen, s, j.row, j.index, +st.dpi)) add(`${i.name}: ${i.message}`, j.index + 1);
      if (doc.mag.some(Boolean)) { const full = fullRow(doc, j.row, j.index); doc.mag.forEach((m, i) => { const bad = m && checkTrack(i, merge(m, full, j.index)); if (bad) add(`Track ${i + 1} ${bad}`, j.index + 1); }); }
      if (performance.now() - last > 40) { info.textContent = `Checking ${x + 1} of ${uniq.length} cards…`; await new Promise(r => setTimeout(r)); last = performance.now(); }
      if (t !== tick || !$('dlg').open) return;
    }
    if (scriptError) seen.set(`Script: ${scriptError}`, [1]);
    info.replaceChildren(h('p', {}, `${js.length} card${js.length === 1 ? '' : 's'}, ${sides().length === 2 ? 'both sides' : sides()[0] ? 'back only' : 'front only'}.`), seen.size ? h('ul', { className: 'err' }, [...seen].slice(0, 8).map(([k, v]) => h('li', {}, k, n ? ` (record ${v.slice(0, 6).join(', ')}${v.length > 6 ? ` and ${v.length - 6} more` : ''})` : ''))) : h('p', { className: 'dim' }, 'No problems found.')); buttons.forEach(b => (b.disabled = !js.length));
  };
  const sel_ = (k, o) => h('select', { onchange: e => { st[k] = e.target.value; rg.hidden = st.which !== 'range'; fillPrinter(); check(); } }, Object.entries(o).map(([v, l]) => h('option', { value: v, selected: String(st[k]) === v }, l)));
  // Card printer options, shown when printing straight to a chosen printer.
  const dpiBox = field('Resolution', sel_('dpi', { 300: '300 dpi', 600: '600 dpi' }));
  let ps = printerSettings(st.device); const pbox = h('div', {}), W = window.desktop, tick_ = (k, l) => h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: ps[k], onchange: e => { ps[k] = e.target.checked; fillPrinter(); } }), l);
  const said = h('p', { className: 'dim' }), ask_ = async () => { const d = st.device; said.textContent = ''; const s = await W.gdi('status', { device: d }).catch(() => null); if (d === st.device) said.replaceChildren(...printerSays(s)); };
  const fillPrinter = () => {
    if (pbox.dataset.for !== st.device && W?.direct && st.device) ask_();
    if (pbox.dataset.for !== st.device) { ps = printerSettings(st.device); pbox.dataset.for = st.device; } pbox.hidden = !W?.direct || !st.device || st.layout !== 'card'; dpiBox.hidden = !pbox.hidden; if (pbox.hidden) return pbox.replaceChildren();
    pbox.replaceChildren(...[said, h('div', { className: 'btns' }, h('button', { onclick: () => run(async () => { savePrinter(st.device, ps); await printCards(testCard(newDoc, newObject, st.device), [{ row: null, index: 0 }], { layout: 'card', sides: [0], dpi: 300, device: st.device, silent: true, settings: { ...ps, resin: true, mag: false } }); toast('Test card sent.'); }) }, 'Print a test card'), h('button', { onclick: () => W.printerSettings(st.device).catch(e => toast(e.message)) }, 'Printer settings')),
      tick_('resin', 'Print black text and barcodes with black resin'), doc.mag.some(Boolean) && tick_('mag', 'Encode the magnetic stripe in the printer'), doc.mag.some(Boolean) && ps.mag && [h('p', { className: 'dim' }, 'Only for a printer with a stripe encoder. Without one, the data may be printed on the card. Put it on a spare card first.'), field('Stripe format', h('select', { onchange: e => { ps.magStyle = e.target.value; } }, [['plain', '~1%DATA? (Enduro+)'], ['comma', '~1,%DATA? (some other models)']].map(([v, l]) => h('option', { value: v, selected: v === ps.magStyle }, l))))],
      h('details', {}, h('summary', {}, 'Print is slightly off centre'), [['dx', 'Move right'], ['dy', 'Move down']].map(([k, l]) => field(l, h('input', { type: 'number', step: 0.1, min: -5, max: 5, value: ps[k] || 0, onchange: e => { ps[k] = Math.max(-5, Math.min(5, +e.target.value || 0)); } }), h('span', { className: 'dim' }, 'mm'))), h('p', { className: 'dim' }, 'Use minus numbers to move left or up.')),
      doc.twoSided && [tick_('flipBack', 'Turn the back upside down'), h('p', { className: 'dim' }, 'If your printer only prints one side, print Fronts only, put the cards back in, then print Backs only.')]].flat(2).filter(Boolean));
  };
  const rg = field('Records', h('input', { value: st.range, placeholder: '1-20, 25', onchange: e => { st.range = e.target.value; check(); } })); rg.hidden = true;
  const run = async f => { buttons.forEach(b => (b.disabled = true)); const js = jobs(), total = js.length * sides().length; try { await f(js, { ...st, dpi: +st.dpi, sides: sides(), progress: i => { info.textContent = `Preparing ${i} of ${total}…`; return 0; } }); } catch (e) { console.error(e); toast(`That did not work: ${e.message}`); } check(); };
  buttons.push(doc.mag.some(Boolean) && h('button', { className: 'box', onclick: () => download(toCsv(['Card', 'Track 1', 'Track 2', 'Track 3'], trackRows(doc, jobs())), `${fileName()} tracks.csv`, 'text/csv') }, 'Track data'),
    h('button', { className: 'box', onclick: () => run(async (j, o) => { const r = await makePngs(chosen, j, o); download(r.bytes, `${fileName()} ${r.name}`, r.mime); }) }, 'Save PNG'), h('button', { className: 'box', onclick: () => run(async (j, o) => { download(await makePdfBlob(chosen, j, o), `${fileName()}.pdf`, 'application/pdf'); T.log('Saved PDF', `${j.length} cards`); }) }, 'Save PDF'), h('button', { className: 'go', onclick: () => run(async (j, o) => {
      if (st.device) savePrinter(st.device, ps); await printCards(chosen, j, { ...o, silent: !!st.device, settings: ps }); T.log('Printed', n ? j.map(x => labelOf(x.index)).join('; ') : doc.name); if (counts) { doc.counter = (doc.counter || 1) + j.length; commit(); refresh(); toast(`The counter moved on to ${doc.counter}. Undo if the cards did not come out.`, 6000); } if (!st.mark || !n) return;
      const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, rows = [...doc.data.rows]; for (const x of j) rows[x.index] = { ...rows[x.index], Printed: day };
      doc.data = { columns: doc.data.columns.includes('Printed') ? doc.data.columns : [...doc.data.columns, 'Printed'], rows }; commit(); refresh(); toast('Marked as printed. Undo if a card did not come out.', 6000);
    }) }, 'Print'));
  while (buttons.includes(false)) buttons.splice(buttons.indexOf(false), 1);
  const done = dialog('Print cards', [prev, n ? field('Cards', sel_('which', { all: `All records (${n})`, ...(ticked.size ? { ticked: `Ticked records (${ticked.size})` } : {}), ...(find.trim() ? { found: `Records found by “${find.trim()}”` } : {}), ...(tracked ? { todo: `Not printed yet (${todo().length})` } : {}), one: `Only record ${rec + 1}`, range: 'Choose by number' })) : null, rg, field('Copies', h('input', { type: 'number', min: 1, max: 500, value: 1, onchange: e => { st.copies = Math.min(500, Math.max(1, e.target.value | 0)); check(); } })), doc.twoSided && field('Sides', sel_('faces', { both: 'Both sides', front: 'Fronts only', back: 'Backs only' })), field('Layout', sel_('layout', { card: 'Card printer, one card per page', a4: 'A4 sheet with crop marks' })), dpiBox, printers.length && field('Printer', sel_('device', { '': 'Choose in the print window', ...Object.fromEntries(printers.map(p => [p.name, p.label])) })), pbox, n > 1 && h('label', { className: 'chk' }, h('input', { type: 'checkbox', onchange: e => { st.reverse = e.target.checked; check(); } }), 'Print the last card first'), n > 0 && h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: st.mark, onchange: e => (st.mark = e.target.checked) }), 'Mark these records as printed'), doc.twoSided && !window.desktop?.direct && h('label', { className: 'chk' }, h('input', { type: 'checkbox', onchange: e => (st.rotateBack = e.target.checked) }), 'Turn the back upside down when printing'), h('p', { className: 'dim' }, printers.length ? 'Choosing a printer here prints straight away. Otherwise pick it in the print window, with scale 100% and no margins.' : 'In the print window choose your card printer, scale 100% and no margins.'), info], buttons); fillPrinter(); check(); await done;
}

// ---------- Chrome ----------
function menu(at, items) { const m = $('menu'); m.replaceChildren(...items.map(i => (i ? h('button', { role: 'menuitem', onclick: () => { m.hidden = true; i[1](); } }, i[0], h('span', { className: 'dim' }, i[2] || '')) : h('hr')))); m.hidden = false; const r = at.getBoundingClientRect?.() || { left: at.x, bottom: at.y }; m.style.left = `${Math.max(4, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`; m.style.top = `${Math.max(4, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8))}px`; m.querySelector('button').focus(); }
addEventListener('pointerdown', e => { if (!$('menu').contains(e.target)) $('menu').hidden = true; }, true); $('menu').addEventListener('keydown', e => { const b = [...$('menu').querySelectorAll('button')], i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown') b[(i + 1) % b.length].focus(); if (e.key === 'ArrowUp') b.at(i - 1).focus(); if (e.key === 'Escape') { $('menu').hidden = true; $('mFile').focus(); } });
$('mFile').onclick = e => menu(e.currentTarget, operator ? [['Open…', openAny, 'Ctrl+O'], ['Save', () => save(), 'Ctrl+S'], ['Print or export…', () => printDialog(), 'Ctrl+P']] : [['New card…', () => start()], ['Open…', openAny, 'Ctrl+O'], window.desktop?.recents && ['Open recent…', () => start(true)], ['Import cardPresso or ID-ALL file…', openAny], window.desktop?.templates && ['Templates…', templates], null, ['Save', () => save(), 'Ctrl+S'], ['Save as…', () => save(true), 'Ctrl+Shift+S'], window.desktop?.templates && ['Save as template…', saveTemplate], ['Password…', setPassword], ['Print or export…', () => printDialog(), 'Ctrl+P'], null, window.desktop?.zoom && ['Text and button size…', uiSize], ['Help and shortcuts', help, 'F1'], window.desktop?.update && ['Updates…', updates], ['About Cardwright', about]].filter(i => i !== false && i !== undefined));
const T = installTools({ h, dialog, field, toast, alertBox, commit, refresh, download, ask, get doc() { return doc; }, get rec() { return Math.max(0, rec); }, get row() { return row(); }, get source() { return source; }, close: () => $('dlg').close(), sides: () => (doc.twoSided ? [0, 1] : [0]), printDoc: () => (doc.layoutField ? doc : { ...doc, layouts: [cur()] }), status: m => { $('hint').textContent = m; }, who: n => { $('who').textContent = n; $('who').hidden = !n; }, setOperator: on => { operator = on; sel.clear(); refresh(); } });
$('mTools').onclick = e => menu(e.currentTarget, T.items()); $('who').onclick = T.users;
const SIZES = { 1: 'Normal', 1.15: 'Larger', 1.3: 'Large', 1.5: 'Very large' };
async function uiSize() { const v = await ask('Text and button size', [['z', 'Size', '', 'select', SIZES]]); if (v) { window.desktop.zoom(v.z); try { localStorage.cardwrightZoom = v.z; } catch { /* not remembered */ } setTimeout(fit, 100); } }
try { if (localStorage.cardwrightZoom) window.desktop?.zoom?.(localStorage.cardwrightZoom); } catch { /* use the normal size */ }
const help = () => dialog('Help', [h('h3', {}, 'Make and print a card'), h('ol', {}, ['Choose File, New card and pick a blank card or a template.', 'Drag Text, Image, Photo or Barcode from the left onto the card. Double-click text to change it.', 'Open Records at the bottom. Load a spreadsheet, or paste rows copied from Excel.', 'Drag a column heading onto the card to show that field. Each record then gets its own card.', 'Press Print. Pick your card printer and print a test card first.'].map(t => h('li', {}, t))),
  h('h3', {}, 'One card for one person'), h('p', {}, 'Open the design, choose the Record tab, press New, fill in the details and press Print this card.'),
  h('h3', {}, 'Changing how a field prints'), h('p', {}, '{Surname|upper} prints capitals, {Joined|date:D MMMM YYYY} writes a date in full, and {#|pad:6} is the record number.'),
  window.desktop && h('h3', {}, 'Backups'), window.desktop && h('p', {}, 'Each time you save over a design, the version before is kept in Documents, Cardwright Backups. The newest ten of each design are kept.'), h('h3', {}, 'Shortcuts'), h('table', { className: 'keys' }, h('tbody', {}, [['Ctrl+Z, Ctrl+Y', 'Undo, redo'], ['Ctrl+C, X, V', 'Copy, cut, paste. Pictures, text and Excel rows paste too'], ['Ctrl+D', 'Duplicate'], ['Ctrl+G', 'Group. Add Shift to ungroup'], ['Ctrl+Home, End', 'Bring to front, send to back'], ['Ctrl+PgUp, PgDn', 'Move forward or back one'], ['Arrow keys', 'Nudge. Shift moves further, Alt moves less'], ['Alt while dragging', 'Ignore the snapping guides'], ['Shift while resizing', 'Keep the shape. Pictures do this already'], ['Mouse wheel', 'Zoom. Hold Space and drag to move around'], ['Ctrl+S, O, P', 'Save, open, print']].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))))], [], 'Close');
$('mHelp').onclick = help;
const about = () => dialog('Cardwright', [h('p', {}, 'Open source ID card designer, MIT licence. Everything stays on this computer: no accounts, and your cards never leave it. It only goes online for a sheet or database you connect to, and to check for updates.'), h('p', { className: 'dim' }, 'Built with bwip-js, fflate, sql.js, mdb-reader, pico.js, QuickJS and SheetJS CFB. Not connected with cardPresso, Lda. cardPresso and ID-ALL are their trademarks.')], [], 'Close');
$('docName').onchange = e => { doc.name = e.target.value || 'Untitled card'; commit(); };
$('bUndo').append(icon('undo')); $('bRedo').append(icon('redo')); $('bUndo').onclick = () => travel(undo, redo); $('bRedo').onclick = () => travel(redo, undo); $('bPrint').onclick = () => printDialog(); $('bRecords').onclick = () => { recOpen = !recOpen; refreshRecords(); };
const TOOLS = [['text', 'Text', () => add('text')], ['photo', 'Photo', () => { const c = doc.data.columns.find(x => /photo|image|picture/i.test(x)); add('image', { name: 'Photo', src: c ? `{${c}}` : '' }); }], ['image', 'Image', async () => { const [f] = await pickFiles('image/*'); if (!f) return; const [id] = await addAssets([f]); if (!id) return; const e = await getImage(doc.assets[id].url).promise, r = e.img.naturalWidth / e.img.naturalHeight || 1, w = Math.min(40, doc.card.h * 0.6 * r); add('image', { asset: id, name: f.name.slice(0, 40), fit: 'contain', w, h: w / r }); }], ['rect', 'Box', () => add('rect')], ['ellipse', 'Ellipse', () => add('ellipse')], ['line', 'Line', () => add('line')], ['barcode', 'Barcode', () => add('barcode')], ['qr', 'QR code', () => add('barcode', { bcid: 'qrcode', w: 18, h: 18, name: 'QR code', text: 'https://example.com' })], ['art', 'Clip art', clipArt], ['camera', 'Camera', takePhoto], ['sign', 'Signature', takeSignature], ['back', 'Backdrop', chooseBackground]];
$('tools').append(...TOOLS.map(([i, l, f]) => { const b = h('button', { onclick: f }, icon(i), l); if (!/Camera|Signature|Backdrop|Clip art/.test(l)) draggable(b, l, { over: onCard, drop: async e => { mmAt(e); const n = objs().length; await f(); if (objs().length > n) centred(picked()[0], e); } }); return b; }));
$('zoom').append(h('button', { id: 'bGrid', ariaPressed: 'false', title: 'Show a 2.5 mm grid and snap to it', onclick: e => { grid = !grid; e.currentTarget.setAttribute('aria-pressed', grid); draw(); } }, 'Grid'), h('button', { ariaLabel: 'Zoom out', onclick: () => zoomBy(0.8) }, '−'), h('button', { onclick: fit }, 'Fit'), h('button', { ariaLabel: 'Zoom in', onclick: () => zoomBy(1.25) }, '+'));
function refreshTop() {
  setCounter(doc.counter || 1);
  $('docName').value = doc.name; $('bUndo').disabled = !undo.length; $('bRedo').disabled = !redo.length; document.title = `${doc.name} - Cardwright`;
  $('sides').hidden = !doc.twoSided; $('sides').replaceChildren(...['Front', 'Back'].map((l, i) => h('button', { ariaPressed: String(!both && side === i), onclick: () => { both = false; side = i; sel.clear(); fit(); refresh(); } }, l)), !operator && h('button', { ariaPressed: String(both), title: 'Show front and back side by side', onclick: () => { both = !both; fit(); refresh(); } }, 'Both'));
  const n = doc.data.rows.length; $('nav').replaceChildren(...(n ? [h('button', { ariaLabel: 'Previous record', disabled: rec <= 0, onclick: () => go(rec - 1) }, icon('left')), `${rec + 1} of ${n}`, h('button', { ariaLabel: 'Next record', disabled: rec >= n - 1, onclick: () => go(rec + 1) }, icon('right'))] : []));
}
function swatches() { const c = new Set(['#000000', '#ffffff']); for (const l of doc.layouts) for (const x of l.sides) { c.add(x.bg); for (const o of x.objects) for (const k of ['color', 'color2', 'fill', 'fill2', 'stroke', 'bg']) if (/^#[0-9a-f]{6}$/i.test(o[k] || '')) c.add(o[k].toLowerCase()); } $('swatches').replaceChildren(...[...c].slice(0, 20).map(v => h('option', { value: v }))); }
function refreshPanel() { if (operator) tab = 'record'; else swatches(); $('tabs').replaceChildren(...[['object', 'Object'], ['layers', 'Layers'], ['record', 'Record'], ['card', 'Card']].filter(t => !operator || t[0] === 'record').map(([k, l]) => h('button', { role: 'tab', ariaSelected: String(tab === k), onclick: () => { tab = k; refreshPanel(); } }, l))); const p = $('panel'), y = p.scrollTop; p.replaceChildren(...({ object: objectPanel, layers: layersPanel, record: recordPanel, card: cardPanel }[tab]()).flat(3).filter(Boolean)); p.scrollTop = y; const dk = $('dock'), dy = dk.scrollTop; dk.hidden = operator || tab !== 'object' || innerHeight < 780 || innerWidth <= 820; dk.replaceChildren(...(dk.hidden ? [] : [h('h3', {}, 'Layers'), ...layersPanel()].flat(3).filter(Boolean))); dk.scrollTop = dy; fillQuick(); draw(); }
function refresh() { refreshTop(); refreshPanel(); refreshRecords(); draw(); }

const sample = () => TEMPLATES['Staff pass, two layouts']();

addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (!f.length) return; if (/\.(cardw|card|cardmodel|cardbackup|cardtemplate)$/i.test(f[0].name)) return openFile(f[0].name, new Uint8Array(await f[0].arrayBuffer())); if (f.length === 1) return dropPicture(f[0], e); const ids = await addAssets(f); if (ids.length) { commit(); toast(`Added ${ids.length} photos.`); } });
addEventListener('beforeunload', e => { if (dirty && !window.desktop) e.preventDefault(); });
window.cardwright = { start, help, templates, updates, printerSays: s => { const d = h('p'); d.append(...printerSays(s)); return d.textContent; }, get side() { return side; }, get view() { return { ...view, both }; }, pasteRows, pasteTable, openRecent, fontMissing, get dirty() { return dirty; }, get path() { return path; }, get doc() { return doc; }, load: d => load(normalise(d)), openFile, importCard, importIdAll, previews, readTables, makePdf, makePngs, renderSide, saveDoc, loadDoc, resolveImage, findFace, removeBackground, tools: T, lock, unlock, isLocked, setSource: f => (source = f), canvasOf, TEMPLATES, connect };
base = snap(); refresh();
Promise.resolve().then(T.gate).catch(e => alertBox('Cardwright could not start properly', String(e.message || e))).then(recall).then(d => { let ok; try { ok = d && normalise(d); } catch { /* ignore a damaged autosave */ } load(ok || sample()); if (!ok && !navigator.webdriver) setTimeout(() => { if (!$('dlg').open && !dirty && !opened) start(true); }, 250); if (ok) { dirty = restored?.unsaved ?? true; path = restored?.path || ''; $('hint').textContent = 'Restored your last session.'; setTimeout(() => ($('hint').textContent = ''), 5000); } window.ready = true;
  window.desktop?.onOpen((name, bytes, at) => openFile(name, new Uint8Array(bytes), at)); // after the restore, so it cannot overwrite the opened file
});
