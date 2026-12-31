// One renderer for screen, print and PDF, so what you see is what is printed.
import bwipjs from 'bwip-js/browser';
import { initScripts } from './script.js';
import { merge, isShown, layoutFor, fullRow, PT } from './model.js';

export const BARCODES = {
  code128: 'Code 128', code39: 'Code 39', code93: 'Code 93', interleaved2of5: 'Interleaved 2 of 5', ean13: 'EAN-13', ean8: 'EAN-8',
  upca: 'UPC-A', rationalizedCodabar: 'Codabar', msi: 'MSI', itf14: 'ITF-14', 'gs1-128': 'GS1-128',
  qrcode: 'QR code', datamatrix: 'Data Matrix', pdf417: 'PDF417', azteccode: 'Aztec',
};
export const is2D = id => ['qrcode', 'datamatrix', 'pdf417', 'azteccode'].includes(id);

const images = new Map();
export function getImage(url, onload) {
  let e = images.get(url);
  if (!e) {
    e = { img: new Image(), ready: false, failed: false };
    e.promise = new Promise(res => {
      e.img.onload = () => { e.ready = true; res(e); };
      e.img.onerror = () => { e.failed = true; res(e); };
    });
    e.img.src = url;
    images.set(url, e);
    if (images.size > 400) images.delete(images.keys().next().value);
  }
  if (!e.ready && !e.failed && onload) e.promise.then(onload);
  return e;
}

const base = s => s.replace(/^.*[\\/]/, '').toLowerCase(), stem = s => base(s).replace(/\.[a-z0-9]+$/i, '');
// Photos are looked up by file name for every record, so index the names once per set of pictures.
const nameIndex = new WeakMap();
function byName(assets) {
  let m = nameIndex.get(assets); if (m) return m; m = { full: new Map(), stem: new Map() };
  for (const a of Object.values(assets)) { const n = a.name.toLowerCase(), t = stem(a.name); if (!m.full.has(n)) m.full.set(n, a); if (!m.stem.has(t)) m.stem.set(t, a); }
  nameIndex.set(assets, m); return m;
}
// A record's photo can be an asset reference, embedded image data, or a filename matching an added image.
export function resolveImage(doc, o, row, index) {
  if (o.src) {
    const v = merge(o.src, row, index).trim();
    if (!row || !v) return o.asset ? doc.assets[o.asset]?.url : null;
    if (v.startsWith('asset:')) return doc.assets[v.slice(6)]?.url || null;
    if (/^data:image\//.test(v)) return v;
    const m = byName(doc.assets); return (m.full.get(base(v)) || m.stem.get(stem(v)))?.url || null;
  }
  return o.asset ? doc.assets[o.asset]?.url || null : null;
}
// While designing, a very large photo is drawn from a reduced copy so dragging stays smooth. Output always uses the original.
function reduced(e, dw, dh) {
  const iw = e.img.naturalWidth, ih = e.img.naturalHeight; if (iw * ih < 1.5e6 || iw < dw * 2.5) return e.img;
  if (!e.small || e.small.width < dw || e.small.width > dw * 5) { const c = document.createElement('canvas'), s = Math.min(1, dw * 2 / iw); c.width = Math.ceil(iw * s); c.height = Math.ceil(ih * s); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(e.img, 0, 0, c.width, c.height); e.small = c; }
  return e.small;
}

const bars = new Map();
export function barcodeMatrix(bcid, text) {
  const key = bcid + '\0' + text;
  if (bars.has(key)) return bars.get(key);
  let r;
  try {
    // The encoder's own module pattern: bar and space widths for 1D codes, a grid for 2D codes.
    const m = bwipjs.raw({ bcid, text, ...(bcid === 'code93' ? { includecheck: true } : {}) })[0];
    if (m.sbs) { const line = []; m.sbs.forEach((w, i) => { const n = /^(interleaved2of5|itf14)$/.test(bcid) && w > 1 ? 3 : w; /* ITF-14 needs wide bars between 2.25 and 3 times narrow */ for (let k = 0; k < n; k++) line.push(i % 2 === 0); }); while (line.length && !line.at(-1)) line.pop(); r = { cols: line.length, rows: 1, cells: [line], aspect: 1 }; }
    else { const cols = m.pixx, rows = m.pixs.length / cols; r = { cols, rows, cells: Array.from({ length: rows }, (_, y) => Array.from(m.pixs.slice(y * cols, (y + 1) * cols), v => !!v)), aspect: m.pixy / rows }; }
  } catch (e) { r = { error: String(e.message || e).replace(/^.*?:\s*/, '') }; }
  if (bars.size > 2000) bars.clear();
  bars.set(key, r);
  return r;
}

const fontOf = (o, px) => `${o.italic ? 'italic ' : ''}${o.bold ? '700 ' : '400 '}${px}px "${o.font.replace(/["\\]/g, '')}",${/comic/i.test(o.font) ? ' "Comic Neue", "Comic Relief",' : /arial black/i.test(o.font) ? ' "Archivo Black",' : ''} Arial, "Liberation Sans", sans-serif`;
function wrapLines(ctx, text, w) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(?<=\s)/)) {
      if (line && ctx.measureText((line + word).trimEnd()).width > w) { out.push(line.trimEnd()); line = word; } else line += word;
    }
    out.push(line.trimEnd());
  }
  return out;
}
function layoutText(ctx, o, text, k) {
  const W = Math.max(1, (o.w - 2 * (o.pad || 0)) * k), H = Math.max(1, (o.h - 2 * (o.pad || 0)) * k);
  let px = o.size * PT * k;
  const lay = p => {
    ctx.font = fontOf(o, p); ctx.letterSpacing = `${(o.spacing || 0) * p / 100}px`;
    const lines = o.fit === 'wrap' || o.fit === 'wrapshrink' || o.fit === 'fill' ? wrapLines(ctx, text, W) : text.split('\n');
    return { px: p, lines, w: Math.max(0, ...lines.map(l => ctx.measureText(l).width)), h: lines.length * p * o.lineHeight };
  };
  // Grow to fill: the largest letters that fit the box, wrapping where that helps.
if (o.fit === 'fill') { let lo = 0.2 * PT * k, hi = H / o.lineHeight, best = lay(lo); for (let i = 0; i < 14; i++) { const q = lay((lo + hi) / 2); if (q.w <= W && q.h <= H * 1.02) { best = q; lo = q.px; } else hi = q.px; } lay(best.px); return best; }
  let r = lay(px);
  if (o.fit === 'shrink' || o.fit === 'wrapshrink') {
    const min = px * 0.3;
    while ((r.w > W + 0.5 || r.h > H * 1.08) && px > min) { px *= 0.96; r = lay(px); }
  }
  r.overflow = r.w > W * 1.01 || r.h > H * 1.2;
  return r;
}

// Text along an arc. A positive curve arches upwards like a rainbow; a negative one smiles.
function curved(ctx, o, l) {
  const t = l.lines[0], a = Math.max(-350, Math.min(350, o.curve)) * Math.PI / 180, up = a > 0 ? 1 : -1, r = l.w / Math.abs(a), sag = r * (1 - Math.cos(Math.min(Math.PI, Math.abs(a) / 2))), chars = [...new Intl.Segmenter().segment(t)].map(s => s.segment); let done = 0;
  const cy = up * (r - sag / 2); ctx.textAlign = 'center'; ctx.fillStyle = o.color;
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  for (let i = 0, s = ''; i < chars.length; i++) {
    s += chars[i]; const end = ctx.measureText(s).width, mid = (done + end) / 2; done = end; const q = up * (mid - l.w / 2) / r;
    ctx.save(); ctx.translate(up * r * Math.sin(q), cy - up * r * Math.cos(q)); ctx.rotate(q);
    if (o.color2) { const [A, B] = [rgb(o.color), rgb(o.color2)], f = mid / l.w; ctx.fillStyle = `rgb(${A.map((v, n) => Math.round(v + (B[n] - v) * f)).join()})`; }
    ctx.fillText(chars[i], 0, l.px * 0.35); ctx.restore();
  }
}
// A font counts as missing when text comes out the same width as the fallback, whatever the fallback is.
const fonts = new Map();
export function fontMissing(name) {
  if (fonts.has(name)) return fonts.get(name); const c = document.createElement('canvas').getContext('2d'), n = name.replace(/["\\]/g, ''), w = f => { c.font = `72px ${f}`; return c.measureText('mmMWli1Qgy@&').width; };
  const m = ['monospace', 'serif'].every(f => w(`"${n}", ${f}`) === w(f)); fonts.set(name, m); return m;
}

function shapePath(ctx, o, W, H, k) {
  ctx.beginPath();
  const x = W / 2, y = H / 2, poly = a => { a.forEach(([i, j], n) => (n ? ctx.lineTo(i * x, j * y) : ctx.moveTo(i * x, j * y))); ctx.closePath(); }, ring = (n, r2) => poly(Array.from({ length: r2 ? n * 2 : n }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / (r2 ? n * 2 : n), r = r2 && i % 2 ? r2 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; }));
  const F = { triangle: () => ring(3), peak: () => poly([[0, -1], [1, 1], [-1, 1]]), diamond: () => ring(4), pentagon: () => ring(5), hexagon: () => poly([[-0.5, -1], [0.5, -1], [1, 0], [0.5, 1], [-0.5, 1], [-1, 0]]), octagon: () => poly([[-0.41, -1], [0.41, -1], [1, -0.41], [1, 0.41], [0.41, 1], [-0.41, 1], [-1, 0.41], [-1, -0.41]]), star: () => ring(5, 0.4), arrow: () => poly([[-1, -0.4], [0.3, -0.4], [0.3, -1], [1, 0], [0.3, 1], [0.3, 0.4], [-1, 0.4]]), chevron: () => poly([[-1, -1], [0.4, -1], [1, 0], [0.4, 1], [-1, 1], [-0.4, 0]]), cross: () => poly([[-0.33, -1], [0.33, -1], [0.33, -0.33], [1, -0.33], [1, 0.33], [0.33, 0.33], [0.33, 1], [-0.33, 1], [-0.33, 0.33], [-1, 0.33], [-1, -0.33], [-0.33, -0.33]]),
    heart: () => { ctx.moveTo(0, y); ctx.bezierCurveTo(-x * 1.7, -y * 0.1, -x * 0.75, -y * 1.65, 0, -y * 0.5); ctx.bezierCurveTo(x * 0.75, -y * 1.65, x * 1.7, -y * 0.1, 0, y); ctx.closePath(); }, shield: () => { ctx.moveTo(-x, -y * 0.8); ctx.quadraticCurveTo(-x * 0.4, -y * 0.8, 0, -y); ctx.quadraticCurveTo(x * 0.4, -y * 0.8, x, -y * 0.8); ctx.bezierCurveTo(x, y * 0.3, x * 0.5, y * 0.75, 0, y); ctx.bezierCurveTo(-x * 0.5, y * 0.75, -x, y * 0.3, -x, -y * 0.8); ctx.closePath(); } };
  if (o.type === 'rect' && F[o.form]) F[o.form]();
  else if (o.type === 'image' && F[o.shape]) F[o.shape]();
  else if (o.type === 'ellipse' || o.shape === 'ellipse') ctx.ellipse(0, 0, W / 2, H / 2, 0, 0, Math.PI * 2);
  else ctx.roundRect(-W / 2, -H / 2, W, H, Math.min(Math.max(0, o.radius || 0) * k, W / 2, H / 2));
}
function placeholder(ctx, W, H, label, k, bad) {
  ctx.fillStyle = bad ? '#fdecec' : '#e4e6ea'; ctx.fillRect(-W / 2, -H / 2, W, H);
  ctx.strokeStyle = bad ? '#c62828' : '#9aa0ab'; ctx.lineWidth = Math.max(1, 0.15 * k); ctx.setLineDash([k, k]); ctx.strokeRect(-W / 2, -H / 2, W, H); ctx.setLineDash([]);
  ctx.fillStyle = bad ? '#a11d1d' : '#565c68'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let p = Math.min(2.6 * k, H * 0.4); ctx.font = `500 ${p}px Arial, sans-serif`;
  const w = ctx.measureText(label).width; if (w > W * 0.92) { p *= (W * 0.92) / w; ctx.font = `500 ${p}px Arial, sans-serif`; }
  ctx.fillText(label, 0, 0);
}

// env: { doc, row, index, k (pixels per mm), editing, dpi, redraw, issues }
export function drawObject(ctx, o, env) {
  const { doc, row, index = 0, k, editing, issues } = env, W = o.w * k, H = o.h * k;
  const note = m => issues?.push({ id: o.id, name: o.name, message: m });
  ctx.save();
  ctx.globalAlpha *= o.opacity;
  ctx.translate((o.x + o.w / 2) * k, (o.y + o.h / 2) * k);
  ctx.rotate(o.rot * Math.PI / 180);
  if (o.type === 'rect' || o.type === 'ellipse') {
    shapePath(ctx, o, W, H, k);
    if (o.fill) {
      if (o.fill2) {
        const a = (o.gradAngle || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), l = Math.abs(W * c) / 2 + Math.abs(H * s) / 2;
        const g = ctx.createLinearGradient(-c * l, -s * l, c * l, s * l);
        g.addColorStop(0, o.fill); g.addColorStop(1, o.fill2); ctx.fillStyle = g;
      } else ctx.fillStyle = o.fill;
      ctx.fill();
    }
    if (o.strokeW > 0) { ctx.lineWidth = o.strokeW * k; ctx.strokeStyle = o.stroke; ctx.stroke(); }
  } else if (o.type === 'line') {
    ctx.beginPath(); ctx.moveTo(-W / 2, 0); ctx.lineTo(W / 2, 0); ctx.lineWidth = o.strokeW * k; ctx.strokeStyle = o.stroke; ctx.stroke();
  } else if (o.type === 'text') {
    const missing = new Set(), text = merge(o.text, row, index, missing);
    if (row && missing.size) note(`no field called ${[...missing].join(', ')}`);
    const l = layoutText(ctx, o, text, k);
    if (l.overflow && text && o.fit !== 'none') note('text does not fit its box');
    if (o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(-W / 2, -H / 2, W, H); }
    if (o.strokeW > 0) { ctx.lineWidth = o.strokeW * k; ctx.strokeStyle = o.stroke; ctx.strokeRect(-W / 2, -H / 2, W, H); }
    const pd = (o.pad || 0) * k;
    ctx.fillStyle = o.color; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    const lh = l.px * o.lineHeight, top = o.valign === 'top' ? -H / 2 + pd : o.valign === 'bottom' ? H / 2 - l.h - pd : -l.h / 2;
    if (issues && text) {
      if (fontMissing(o.font)) note(`the font ${o.font} is not on this computer, so another is used`);
      if (!o.rot) { const w = Math.min(l.w, o.fit === 'none' ? Infinity : W) / k, x0 = o.x + (o.align === 'center' ? (o.w - w) / 2 : o.align === 'right' ? o.w - w : 0), y0 = o.y + (o.h - l.h / k) / 2; if (x0 < -0.1 || x0 + w > doc.card.w + 0.1 || y0 < -1 || y0 + l.h / k > doc.card.h + 1) note('text runs off the edge of the card'); }
    }
    if (o.curve && l.lines.length === 1 && l.w > 0) { curved(ctx, o, l); ctx.restore(); return; }
    l.lines.forEach((t, i) => {
      const w = ctx.measureText(t).width, x = o.align === 'center' ? -w / 2 : o.align === 'right' ? W / 2 - w - pd : -W / 2 + pd, y = top + lh * i + lh / 2 + l.px * 0.35;
      if (o.color2) { const g = ctx.createLinearGradient(x, 0, x + Math.max(1, w), 0); g.addColorStop(0, o.color); g.addColorStop(1, o.color2); ctx.fillStyle = g; }
      ctx.fillText(t, x, y);
      if (o.underline && t) ctx.fillRect(x, y + l.px * 0.12, w, Math.max(1, l.px * 0.06));
    });
  } else if (o.type === 'image') {
    const url = resolveImage(doc, o, row, index), e = url && getImage(url, env.redraw);
    if (e?.ready) {
      const iw = e.img.naturalWidth || 1, ih = e.img.naturalHeight || 1;
      ctx.save(); shapePath(ctx, o, W, H, k); ctx.clip();
      let dw = W, dh = H;
      if (o.fit !== 'stretch') { const s = (o.fit === 'cover' ? Math.max(W / iw, H / ih) : Math.min(W / iw, H / ih)) * (o.zoom || 1); dw = iw * s; dh = ih * s; }
      if (o.gray) ctx.filter = 'grayscale(1)';
      ctx.imageSmoothingQuality = 'high';
      if (issues && !/^data:image\/svg/.test(url)) { const q = iw / (dw / k) * 25.4; if (q < 130) note(`the picture is only ${Math.round(q)} dots per inch and will look soft`); }
      if (!env.check) ctx.drawImage(editing ? reduced(e, dw, dh) : e.img, -W / 2 + (W - dw) * o.fx, -H / 2 + (H - dh) * o.fy, dw, dh);
      ctx.restore();
    } else if (!url || e?.failed) {
      const what = o.src || 'No image chosen';
      if (row || !o.src) note(e?.failed ? 'the image cannot be read' : o.src ? 'no picture found for this record' : 'no image chosen');
      if (editing) { ctx.save(); shapePath(ctx, o, W, H, k); ctx.clip(); placeholder(ctx, W, H, what, k); ctx.restore(); }
    }
    if (o.strokeW > 0) { shapePath(ctx, o, W, H, k); ctx.lineWidth = o.strokeW * k; ctx.strokeStyle = o.stroke; ctx.stroke(); }
  } else if (o.type === 'barcode') {
    const text = merge(o.text, row, index);
    if (!row && /\{[^}]+\}/.test(o.text)) { if (editing) placeholder(ctx, W, H, `${BARCODES[o.bcid] || o.bcid}: ${o.text}`, k); ctx.restore(); return; }
    const m = text ? barcodeMatrix(o.bcid, text) : { error: 'nothing to encode' };
    if (m.error) { note(`barcode: ${m.error}`); if (editing) placeholder(ctx, W, H, m.error, k, true); ctx.restore(); return; }
    // Lay the bars out in whole printer dots, then scale that to the current view.
    const dots = (env.dpi || 300) / 25.4, f = k / dots, DW = Math.round(o.w * dots), DH = Math.round(o.h * dots), two = is2D(o.bcid);
    const label = o.showText && !two ? Math.min(DH * 0.35, 3.2 * dots) : 0;
    let mx, my;
    if (two) { mx = Math.floor(Math.min(DW / (m.cols + 2), DH / ((m.rows + 2) * m.aspect))); my = mx * m.aspect; }
    else { mx = Math.floor(DW / (m.cols + 4)); my = DH - label; }
    if (mx < 1) { note('barcode is too small to print; make it larger'); if (editing) placeholder(ctx, W, H, 'Too small', k, true); ctx.restore(); return; }
    if (mx < 2) note('barcode bars are one printer dot wide and may not scan; make it larger');
    ctx.scale(f, f);
    // Unless the code is at an angle, start it exactly on a printer dot so no bar edge is blurred.
    if (!editing && Math.abs(f - 1) < 1e-6 && o.rot % 90 === 0) { const t = ctx.getTransform(), px = t.a * -DW / 2 + t.c * -DH / 2 + t.e, py = t.b * -DW / 2 + t.d * -DH / 2 + t.f; ctx.setTransform(Math.round(t.a), Math.round(t.b), Math.round(t.c), Math.round(t.d), t.e + Math.round(px) - px, t.f + Math.round(py) - py); }
    if (o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(-DW / 2, -DH / 2, DW, DH); }
    const ox = Math.round((DW - m.cols * mx) / 2) - DW / 2, oy = two ? Math.round((DH - m.rows * my) / 2) - DH / 2 : -DH / 2;
    if (env.check) { ctx.restore(); return; }
    ctx.fillStyle = o.color;
    m.cells.forEach((line, y) => { for (let x = 0; x < m.cols; x++) if (line[x]) { let n = 1; while (line[x + n]) n++; ctx.fillRect(ox + x * mx, oy + y * my, n * mx, my); x += n; } });
    if (label) {
      let p = label * 0.86; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `400 ${p}px Arial, "Liberation Sans", sans-serif`;
      const w = ctx.measureText(text).width; if (w > DW * 0.96) ctx.font = `400 ${p * DW * 0.96 / w}px Arial, "Liberation Sans", sans-serif`;
      ctx.fillText(text, 0, DH / 2 - label * 0.14);
    }
  }
  ctx.restore();
}

// Resin black is one solid colour with hard edges, so printer drivers send it to the K panel.
// Only the part of the card the object covers is read back.
function solid(ctx, o, env, colour, alpha = 1) {
  const T = ctx.getTransform(), { k } = env, a = o.rot * Math.PI / 180, bw = Math.abs(o.w * Math.cos(a)) + Math.abs(o.h * Math.sin(a)), bh = Math.abs(o.w * Math.sin(a)) + Math.abs(o.h * Math.cos(a)), more = (o.type === 'text' ? o.size * PT * 1.5 + (o.fit === 'none' ? doc_(env) : 0) + (o.curve ? o.w : 0) : 0) + (o.strokeW || 0) + 0.3;
  const cx = (o.x + o.w / 2) * k * T.a + T.e, cy = (o.y + o.h / 2) * k * T.d + T.f, rx = (bw / 2 + more) * k * T.a, ry = (bh / 2 + more) * k * T.d;
  const x0 = Math.max(0, Math.floor(cx - rx)), y0 = Math.max(0, Math.floor(cy - ry)), w = Math.min(ctx.canvas.width, Math.ceil(cx + rx)) - x0, h = Math.min(ctx.canvas.height, Math.ceil(cy + ry)) - y0; if (w < 1 || h < 1) return;
  const t = document.createElement('canvas'); t.width = w; t.height = h;
  const c = t.getContext('2d', { willReadFrequently: true }); c.setTransform(T.a, T.b, T.c, T.d, T.e - x0, T.f - y0); drawObject(c, { ...o, opacity: 1 }, env);
  const d = c.getImageData(0, 0, w, h), p = d.data, [r, g, b] = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16));
  for (let i = 0; i < p.length; i += 4) { const on = p[i + 3] > 127 && p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11 < 170; p[i] = r; p[i + 1] = g; p[i + 2] = b; p[i + 3] = on ? 255 * alpha : 0; }
  c.putImageData(d, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(t, x0, y0); ctx.restore();
}
const doc_ = env => Math.max(env.doc.card.w, env.doc.card.h); // overflowing text can reach right across the card
// Black or nearly black text and barcodes go to the resin panel when printing straight to a card printer.
const autoBlack = o => (o.type === 'text' || o.type === 'barcode') && !o.noResin && !o.color2 && o.opacity === 1 && /^#[0-9a-f]{6}$/i.test(o.color) && [1, 3, 5].every(i => parseInt(o.color.slice(i, i + 2), 16) <= 0x24);
// panel: undefined draws the colour and black image (plus tinted special panels while editing);
// 'overlay' or 'uv' draws only that panel as black on white.
export function drawSide(ctx, env, side) {
  const { doc, k, editing, panel } = env, s = (env.layout || layoutFor(doc, env.row, env.index)).sides[side], row = fullRow(doc, env.row, env.index);
  env = { ...env, row };
  ctx.fillStyle = panel ? '#ffffff' : s.bg; ctx.fillRect(0, 0, doc.card.w * k, doc.card.h * k);
  for (const o of s.objects) {
    if (!isShown(o, row) || (o.guide && !editing)) continue;
    const special = o.panel === 'overlay' || o.panel === 'uv';
    if (panel) { if (o.panel === panel) solid(ctx, o, env, '#000000'); }
    else if (special) { if (editing) solid(ctx, o, env, o.panel === 'uv' ? '#7a3cff' : '#00a0b4', 0.45); }
    else if (!editing && (o.panel === 'black' || (env.resin && autoBlack(o)))) {
      if (o.bg && (o.type === 'barcode' || o.type === 'text')) drawObject(ctx, { ...o, type: 'rect', fill: o.bg, fill2: '', strokeW: 0, radius: 0, form: 'rect' }, env); // the backing stays in colour
      solid(env.blackCtx || ctx, o, env, '#000000');
    }
    else drawObject(ctx, o, env);
  }
}
export const panelsUsed = (doc, sides = [0, 1]) => ['overlay', 'uv'].filter(p => doc.layouts.some(l => sides.some(s => l.sides[s].objects.some(o => o.panel === p && !o.hidden))));

// Everything that decides how a side looks. Two records with the same key print the same picture.
export function sideKey(doc, side, raw, index) {
  const l = layoutFor(doc, raw, index), row = fullRow(doc, raw, index);
  return JSON.stringify([l.id, side, l.sides[side].objects.map(o => (!isShown(o, row) || o.guide ? 0 : o.type === 'text' || o.type === 'barcode' ? merge(o.text, row, index) : o.type === 'image' && o.src ? resolveImage(doc, o, row, index) : 1))]);
}
// Find problems on a side (missing fields, text that does not fit, unreadable barcodes) without drawing the picture.
let scratch;
export async function checkSide(doc, side, raw, index, dpi) {
  const l = layoutFor(doc, raw, index), row = fullRow(doc, raw, index), issues = [], wait = [];
  for (const o of l.sides[side].objects) if (o.type === 'image' && isShown(o, row)) { const u = resolveImage(doc, o, row, index); if (u) { const e = getImage(u); if (!e.ready && !e.failed) wait.push(e.promise); } }
  if (wait.length) await Promise.all(wait);
  if (!scratch) { const c = document.createElement('canvas'); c.width = c.height = 1; scratch = c.getContext('2d'); }
  for (const o of l.sides[side].objects) if (isShown(o, row) && !o.guide && !['rect', 'ellipse', 'line'].includes(o.type)) drawObject(scratch, o, { doc, row, index, k: 300 / 25.4, dpi, issues, check: true });
  return issues;
}
// Render one finished side at a given resolution, waiting for its pictures first.
export async function renderSide(doc, side, raw, index, dpi = 300, { issues, panel, layout, canvas, px, split, resin } = {}) {
  if (doc.script?.trim()) await initScripts();
  // px: fill exactly this many dots, trimming a fraction of a millimetre of bleed. split: keep black on its own canvas.
  if (px) dpi = Math.max(px.w / doc.card.w, px.h / doc.card.h) * 25.4;
  const k = dpi / 25.4, c = canvas || document.createElement('canvas'), l = layout || layoutFor(doc, raw, index), row = fullRow(doc, raw, index);
  c.width = px?.w || Math.round(doc.card.w * k); c.height = px?.h || Math.round(doc.card.h * k); const ox = px ? Math.round((px.w - doc.card.w * k) / 2) : 0, oy = px ? Math.round((px.h - doc.card.h * k) / 2) : 0;
  await Promise.all(l.sides[side].objects.filter(o => o.type === 'image' && isShown(o, row)).map(o => { const u = resolveImage(doc, o, row, index); return u && getImage(u).promise; }));
  await document.fonts?.ready;
  const ctx = c.getContext('2d', { willReadFrequently: true }); let blackCtx, black; ctx.setTransform(1, 0, 0, 1, ox, oy);
  if (split) { black = document.createElement('canvas'); black.width = c.width; black.height = c.height; blackCtx = black.getContext('2d', { willReadFrequently: true }); blackCtx.setTransform(1, 0, 0, 1, ox, oy); }
  drawSide(ctx, { doc, row: raw, index, k, dpi, issues, panel, layout: l, blackCtx, resin }, side);
  return split ? { canvas: c, black } : c;
}
