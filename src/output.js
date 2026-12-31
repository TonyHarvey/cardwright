// Saving, PDF/PNG export and print layout.
import { zipSync, strToU8, strFromU8 } from 'fflate';
import { PdfWriter, packImage } from './pdf.js';
import { printDirect } from './cardprint.js';
import { initScripts } from './script.js';
import { unzip, fromDataUrl, toDataUrl } from './bytes.js';
import { normalise, merge, fullRow } from './model.js';
import { renderSide, sideKey, panelsUsed } from './render.js';

// .cardw files are ordinary zips: document.json plus the pictures, so they stay readable without this app.
export function saveDoc(doc) {
  const files = {}, assets = {};
  for (const [id, a] of Object.entries(doc.assets)) {
    const mime = /^data:([^;,]+)/.exec(a.url)[1], ext = mime.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg'), path = `assets/${id}.${ext}`;
    files[path] = [fromDataUrl(a.url), { level: 0 }]; assets[id] = { name: a.name, mime, path };
  }
  files['document.json'] = strToU8(JSON.stringify({ ...doc, assets }, null, 1));
  return zipSync(files);
}
// Password protection: AES-256-GCM with a PBKDF2-SHA-256 key. The header is the magic, 16 salt bytes and 12 IV bytes.
const MAGIC = 'CARDWENC1', ROUNDS = 600000;
async function keyFrom(password, salt) { if (!crypto.subtle) throw new Error('Password protection needs the desktop app or an https page.'); const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
export const isLocked = b => strFromU8(b.subarray(0, 9), true) === MAGIC;
export async function lock(bytes, password) { const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), d = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt), bytes)), o = new Uint8Array(37 + d.length); o.set(strToU8(MAGIC)); o.set(salt, 9); o.set(iv, 25); o.set(d, 37); return o; }
export async function unlock(b, password) { const k = await keyFrom(password, b.subarray(9, 25)); try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(25, 37) }, k, b.subarray(37))); } catch { throw new Error('That password is not right.'); } }
export function loadDoc(bytes) {
  const z = unzip(bytes);
  if (!z['document.json']) throw new Error('This is not a Cardwright document.');
  const d = JSON.parse(strFromU8(z['document.json'])), assets = {};
  for (const [id, a] of Object.entries(d.assets || {})) if (z[a.path] && /^image\//.test(a.mime)) assets[id] = { name: a.name, url: toDataUrl(z[a.path], a.mime) };
  return normalise({ ...d, assets });
}

// Turn a selection of records into pages. 'card' = one side per page (card printers);
// 'a4' = ten-up sheets with crop marks, backs mirrored for long-edge duplex.
export function* pages(doc, jobs, layout, sides) {
  const { w, h } = doc.card;
  if (layout === 'card') { for (const j of jobs) for (const s of sides) yield { w, h, items: [{ ...j, side: s, x: 0, y: 0 }], marks: false }; return; }
  const W = 210, H = 297, gap = 4, cols = Math.max(1, Math.floor((W - 16 + gap) / (w + gap))), rows = Math.max(1, Math.floor((H - 16 + gap) / (h + gap)));
  const mx = (W - cols * w - (cols - 1) * gap) / 2, my = (H - rows * h - (rows - 1) * gap) / 2, per = cols * rows;
  for (let i = 0; i < jobs.length; i += per) for (const s of sides) yield {
    w: W, h: H, marks: true, items: jobs.slice(i, i + per).map((j, n) => { const c = n % cols; return { ...j, side: s, x: mx + (s ? cols - 1 - c : c) * (w + gap), y: my + Math.floor(n / cols) * (h + gap) }; }),
  };
}
const markLines = (x, y, w, h) => [[x, y, -1, -1], [x + w, y, 1, -1], [x, y + h, -1, 1], [x + w, y + h, 1, 1]].flatMap(([a, b, sx, sy]) => [[a + sx * 0.4, b, a + sx * 1.8, b], [a, b + sy * 0.4, a, b + sy * 1.8]]);

// Render every side of a job in page order. Sides that come out the same (a shared back, extra copies) are
// drawn and packed once, and packing overlaps with drawing so all processor cores are used.
async function* renderJob(doc, jobs, { layout, sides, dpi, progress, render }, pack) {
  const seen = new Map(), wide = Math.max(2, Math.min(8, navigator.hardwareConcurrency || 4)), queue = [], active = new Set(), free = []; let n = 0, shown = performance.now();
  if (doc.script?.trim()) await initScripts();
  const start = async it => {
    const key = sideKey(doc, it.side, it.row, it.index); let hit = seen.get(key); if (hit) return hit;
    while (active.size >= wide) await Promise.race(active);
    const sheet = free.pop() || document.createElement('canvas'), c = render ? await render(it, sheet) : await renderSide(doc, it.side, it.row, it.index, dpi, { canvas: sheet }), p = pack(c, it).finally(() => { active.delete(p); free.push(sheet); }); p.catch(() => {}); active.add(p);
    hit = { key, value: p }; seen.set(key, hit); return hit;
  };
  for (const p of pages(doc, jobs, layout, sides)) {
    const hits = []; for (const it of p.items) hits.push(await start(it)); queue.push({ p, hits });
    if (performance.now() - shown > 60) { await new Promise(r => setTimeout(r)); shown = performance.now(); } // let the window repaint
    while (queue.length > wide) { const q = queue.shift(); n += q.hits.length; yield { page: q.p, packed: await Promise.all(q.hits.map(x => x.value)), hits: q.hits }; progress?.(n); }
  }
  for (const q of queue) { n += q.hits.length; yield { page: q.p, packed: await Promise.all(q.hits.map(x => x.value)), hits: q.hits }; progress?.(n); }
}

export async function makePdfBlob(doc, jobs, o) {
  const pdf = new PdfWriter(doc.name), { w, h } = doc.card;
  for await (const { page: p, packed, hits } of renderJob(doc, jobs, o, packImage)) {
    packed.forEach((im, i) => { if (!hits[i].id) { hits[i].id = pdf.reserve(); pdf.image(hits[i].id, im); hits[i].value = null; } });
    pdf.page(p.w, p.h, p.items.map((it, i) => ({ image: hits[i].id, x: it.x, y: it.y, w, h })), p.marks ? p.items.flatMap(it => markLines(it.x, it.y, w, h)) : []);
  }
  return pdf.finish();
}
export const makePdf = async (doc, jobs, o) => new Uint8Array(await (await makePdfBlob(doc, jobs, o)).arrayBuffer());

const blobOf = c => new Promise((y, n) => c.toBlob(b => (b ? y(b) : n(new Error('The browser ran out of memory for pictures.'))), 'image/png'));
export async function makePngs(doc, jobs, { sides, dpi, progress }) {
  const files = {}, used = new Map(sides.map(s => [s, panelsUsed(doc, [s])]));
  const pack = async (c, it) => [new Uint8Array(await (await blobOf(c)).arrayBuffer()), ...await Promise.all(used.get(it.side).map(async p => [p, new Uint8Array(await (await blobOf(await renderSide(doc, it.side, it.row, it.index, dpi, { panel: p }))).arrayBuffer())]))];
  for await (const { page: p, packed } of renderJob(doc, jobs, { layout: 'card', sides, dpi, progress }, pack)) {
    const it = p.items[0], [b, ...panels] = packed[0], base = `card-${String(it.index + 1).padStart(4, '0')}${it.side ? '-back' : sides.length > 1 ? '-front' : ''}`;
    files[`${base}.png`] = [b, { level: 0 }];
    // Overlay and UV artwork goes out as separate black-on-white images for the printer driver.
    for (const [n, x] of panels) files[`${base}-${n}.png`] = [x, { level: 0 }];
  }
  const names = Object.keys(files);
  return names.length === 1 ? { name: names[0], bytes: files[names[0]][0], mime: 'image/png' } : { name: 'cards.zip', bytes: zipSync(files), mime: 'application/zip' };
}

const BATCH = 100;
export async function printCards(doc, jobs, o) {
  if (window.desktop?.direct && o.silent && o.layout === 'card') return printDirect(doc, jobs, o, renderJob);
  // Long runs sent straight to a printer go in batches, so memory stays level and printing starts sooner.
  if (o.silent && window.desktop?.print && o.layout === 'card' && jobs.length > BATCH) {
    for (let i = 0; i < jobs.length; i += BATCH) await printCards(doc, jobs.slice(i, i + BATCH), { ...o, progress: n => o.progress?.(i * o.sides.length + n) });
    return;
  }
  const { layout, sides, rotateBack, device, silent } = o, area = document.getElementById('printArea'); area.replaceChildren(); let size; const urls = new Set(), ready = [];
  for await (const { page: p, packed } of renderJob(doc, jobs, o, async c => { const u = URL.createObjectURL(await blobOf(c)); urls.add(u); return u; })) {
    size = [p.w, p.h];
    const sheet = document.createElement('div'); sheet.className = 'sheet'; sheet.style.cssText = `width:${p.w}mm;height:${p.h - 0.05}mm`;
    p.items.forEach((it, i) => {
      const img = new Image(); img.style.cssText = `left:${it.x}mm;top:${it.y}mm;width:${doc.card.w}mm;height:${doc.card.h}mm${it.side && rotateBack ? ';transform:rotate(180deg)' : ''}`;
      ready.push(new Promise((y, n) => { img.onload = y; img.onerror = () => n(new Error('A card picture could not be prepared.')); })); img.src = packed[i]; sheet.append(img);
    });
    area.append(sheet);
  }
  const st = document.createElement('style'); st.textContent = `@page{size:${size[0]}mm ${size[1]}mm;margin:0}`; area.append(st);
  await Promise.all(ready);
  const done = () => { area.replaceChildren(); urls.forEach(u => URL.revokeObjectURL(u)); };
  if (window.desktop?.print) { try { return await window.desktop.print({ w: size[0], h: size[1], device, silent, duplex: layout === 'card' && sides.length > 1, rotated: rotateBack }); } finally { done(); } }
  window.addEventListener('afterprint', () => setTimeout(done, 1000), { once: true });
  window.print();
}

export const trackRows = (doc, jobs) => jobs.map(j => ({ ...j, row: fullRow(doc, j.row, j.index) })).map(j => ({ Card: j.index + 1, 'Track 1': merge(doc.mag[0], j.row, j.index), 'Track 2': merge(doc.mag[1], j.row, j.index), 'Track 3': merge(doc.mag[2], j.row, j.index) }));
