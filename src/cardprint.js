// Direct card printing on Windows: works out the printer's own dot size, renders to exactly that, and
// separates black for the resin panel. The driver side is desktop/winprint.cjs.
import { renderSide } from './render.js';
import { merge, fullRow, checkTrack } from './model.js';

// Per-printer choices, remembered on this computer.
const KEY = 'cardwrightPrinters';
export const PRINTER = { resin: true, mag: false, magStyle: 'plain', flipBack: false, dx: 0, dy: 0 };
export function printerSettings(name) { try { return { ...PRINTER, ...JSON.parse(localStorage[KEY] || '{}')[name] }; } catch { return { ...PRINTER }; } }
export function savePrinter(name, v) { try { const a = JSON.parse(localStorage[KEY] || '{}'); a[name] = v; a.last = name; localStorage[KEY] = JSON.stringify(a); } catch { /* storage unavailable */ } }
export const lastPrinter = () => { try { return JSON.parse(localStorage[KEY] || '{}').last || ''; } catch { return ''; } };
export const isMagicard = n => /magi\s*card|enduro|rio\s*pro|pronto/i.test(n);

// Stripe data as tagged text. The Enduro+ manual uses "~1%DATA?"; some other Magicard drivers expect a comma.
export function stripeText(tracks, style) {
  const comma = style === 'comma' ? ',' : '';
  return tracks.map((t, i) => { const v = t.toUpperCase(); if (!v) return ''; const bad = checkTrack(i, v); if (bad) throw new Error(`Track ${i + 1} ${bad}.`); return `~${i + 1}${comma}${i ? ';' : '%'}${v}?`; }).filter(Boolean);
}

// Join runs of black dots into rectangles.
export function blackRects(canvas) {
  const w = canvas.width, h = canvas.height, p = canvas.getContext('2d').getImageData(0, 0, w, h).data, out = []; let open = new Map();
  for (let y = 0; y <= h; y++) {
    const now = new Map();
    if (y < h) for (let x = 0, i = y * w * 4 + 3; x < w; x++, i += 4) if (p[i] > 127) { const s = x; while (x < w && p[i] > 127) { x++; i += 4; } const k = s * 65536 + x; now.set(k, open.get(k) ?? y); }
    for (const [k, y0] of open) if (!now.has(k)) out.push(Math.floor(k / 65536), y0, k % 65536, y); open = now;
  }
  return Int32Array.from(out);
}
function bgr(canvas) {
  const w = canvas.width, h = canvas.height, p = canvas.getContext('2d').getImageData(0, 0, w, h).data, row = (w * 3 + 3) & ~3, o = new Uint8Array(row * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0, j = y * row; x < w; x++, i += 4) { o[j++] = p[i + 2]; o[j++] = p[i + 1]; o[j++] = p[i]; } return o;
}
function turn(c, deg) { const s = deg % 180 !== 0, o = document.createElement('canvas'); o.width = s ? c.height : c.width; o.height = s ? c.width : c.height; const x = o.getContext('2d', { willReadFrequently: true }); x.translate(o.width / 2, o.height / 2); x.rotate(deg * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2); return o; }

// How the design sits on what the driver offers. Card printers report a page the size of the card, so the design
// fills it to the last dot. On an ordinary printer the card is printed at its true size in the corner.
export function placeOn(info, card) {
  const wide = card.w >= card.h, rotate = wide !== info.w >= info.h && Math.abs(card.w - card.h) > 1, [cw, ch] = rotate ? [card.h, card.w] : [card.w, card.h], mmW = info.w / info.dpiX * 25.4, mmH = info.h / info.dpiY * 25.4;
  const fits = Math.abs(mmW - cw) / cw < 0.06 && Math.abs(mmH - ch) / ch < 0.06; if (!fits && (mmW < cw * 0.94 || mmH < ch * 0.94)) throw new Error(`The printer is set to a ${Math.round(mmW)} × ${Math.round(mmH)} mm page, which is smaller than this card. Check the card size in the printer's settings.`);
  const w = fits ? info.w : Math.round(cw / 25.4 * info.dpiX), h = fits ? info.h : Math.round(ch / 25.4 * info.dpiY); return { fits, rotate, w, h, px: rotate ? { w: h, h: w } : { w, h } };
}
export async function printDirect(doc, jobs, o, renderJob) {
  const D = window.desktop, set = o.settings || printerSettings(o.device), BATCH = 50; let sent = 0; const total = jobs.length;
  for (let i = 0; i < total; i += BATCH) {
    const part = jobs.slice(i, i + BATCH), info = await D.gdi('open', { device: o.device, landscape: doc.card.w >= doc.card.h, duplex: o.sides.length > 1, name: doc.name });
    try {
      const at = placeOn(info, doc.card), render = (it, canvas) => renderSide(doc, it.side, it.row, it.index, 300, { canvas, px: at.px, split: true, resin: set.resin });
      const pack = async (r, it) => { const deg = (at.rotate ? 90 : 0) + (it.side && set.flipBack ? 180 : 0), c = deg ? turn(r.canvas, deg) : r.canvas, k = deg ? turn(r.black, deg) : r.black; return { x: Math.round((set.dx || 0) / 25.4 * info.dpiX), y: Math.round((set.dy || 0) / 25.4 * info.dpiY), w: at.w, h: at.h, bits: bgr(c), rects: blackRects(k) }; };
      for await (const { page, packed } of renderJob(doc, part, { ...o, layout: 'card', render, progress: null }, pack)) {
        const it = page.items[0], row = fullRow(doc, it.row, it.index), text = set.mag && it.side === o.sides[0] ? stripeText(doc.mag.map(m => merge(m, row, it.index)), set.magStyle) : [];
        await D.gdi('page', { ...packed[0], text }); o.progress?.(++sent);
      }
      await D.gdi('close', {});
    } catch (e) { await D.gdi('close', { abort: true }).catch(() => {}); throw e; }
  }
}

// A card that shows whether black resin, size and position are right.
export function testCard(newDoc, newObject, device) {
  const d = newDoc(), O = (t, p) => d.layouts[0].sides[0].objects.push(newObject(t, p)), { w, h } = d.card; d.name = 'Printer test';
  const T = (text, x, y, W, size, p = {}) => O('text', { text, x, y, w: W, h: size * 0.45, size, color: '#000000', ...p });
  O('rect', { x: 0.5, y: 0.5, w: w - 1, h: h - 1, fill: '', strokeW: 0.25, stroke: '#d00000' }); O('rect', { x: 2, y: 2, w: w - 4, h: h - 4, fill: '', strokeW: 0.25, stroke: '#0050d0' });
  T('Cardwright printer test', 4, 3.5, 60, 11, { bold: true }); T(`${device} {today|date:D MMM YYYY}`, 4, 8.8, 76, 6.5);
  T('A  Black resin', 4, 13, 34, 8, { bold: true }); O('barcode', { x: 4, y: 17, w: 37, h: 11, text: 'RESIN-A', color: '#000000' });
  T('B  Colour black', 45, 13, 34, 8, { bold: true, noResin: true }); O('barcode', { x: 45, y: 17, w: 37, h: 11, text: 'COLOUR-B', color: '#000000', noResin: true });
  ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'].forEach((fill, i) => O('rect', { x: 4 + i * 7, y: 31, w: 6.5, h: 7, fill })); O('rect', { x: 47, y: 31, w: 35, h: 7, fill: '#000000', fill2: '#ffffff' });
  T('A should look sharper and blacker than B. Both frames should show on all four sides.', 4, 41, 78, 7); T('If A and B look the same, open the printer settings and check Black Options.', 4, 45.5, 78, 7); return d;
}
