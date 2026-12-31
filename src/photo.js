// Picture tools: adjustments, background removal and automatic face cropping. All run locally.
import pico from 'picojs';
import cascade from '../vendor/facefinder.bin';

export function canvasOf(img, max = 1600) {
  const w = img.naturalWidth || img.videoWidth || img.width, h = img.naturalHeight || img.videoHeight || img.height, s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
}

export function adjust(src, { turn = 0, flipX = false, flipY = false, brightness = 1, contrast = 1, saturation = 1 }) {
  const side = turn % 180 !== 0, c = document.createElement('canvas'); c.width = side ? src.height : src.width; c.height = side ? src.width : src.height;
  const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(turn * Math.PI / 180); x.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  x.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`; x.drawImage(src, -src.width / 2, -src.height / 2); return c;
}

// Clears the backdrop by spreading inwards from the picture's edges through similar colours,
// so matching colours inside the subject are left alone.
export function removeBackground(src, tolerance) {
  const w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0); const d = x.getImageData(0, 0, w, h), p = d.data;
  const gone = new Uint8Array(w * h), stack = [], T = (tolerance * 4.4) ** 2, near = (tolerance * 0.9 + 6) ** 2;
  const dist = (a, r, g, b) => (p[a] - r) ** 2 + (p[a + 1] - g) ** 2 + (p[a + 2] - b) ** 2;
  // Reference colours come from the top corners and top edge, where a portrait shows only backdrop.
  const refs = [[1, 1], [w >> 1, 1], [w - 2, 1], [1, h >> 2], [w - 2, h >> 2]].map(([i, j]) => { const a = (Math.min(j, h - 1) * w + Math.max(0, Math.min(i, w - 1))) * 4; return [p[a], p[a + 1], p[a + 2]]; });
  const matches = i => p[i * 4 + 3] === 0 || refs.some(r => dist(i * 4, ...r) < T), push = i => { if (!gone[i] && matches(i)) { gone[i] = 1; stack.push(i); } };
  for (let i = 0; i < w; i++) push(i); for (let j = 0; j < h; j++) { push(j * w); push(j * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), cx = i % w, a = i * 4;
    for (const n of [cx > 0 ? i - 1 : -1, cx < w - 1 ? i + 1 : -1, i - w, i + w]) if (n >= 0 && n < gone.length && !gone[n] && (matches(n) && dist(n * 4, p[a], p[a + 1], p[a + 2]) < near * 4)) { gone[n] = 1; stack.push(n); }
  }
  for (let i = 0; i < gone.length; i++) if (gone[i]) p[i * 4 + 3] = 0;
  // Soften the cut edge by one pixel.
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const n = j * w + i; if (!gone[n]) { const e = gone[n - 1] + gone[n + 1] + gone[n - w] + gone[n + w]; if (e) p[n * 4 + 3] = Math.round(p[n * 4 + 3] * (1 - e * 0.2)); } }
  x.putImageData(d, 0, 0); return c;
}

let classify;
export function findFace(src) {
  classify ??= pico.unpack_cascade(new Int8Array(cascade.buffer.slice(cascade.byteOffset, cascade.byteOffset + cascade.byteLength)));
  const s = Math.min(1, 480 / Math.max(src.width, src.height)), w = Math.round(src.width * s), h = Math.round(src.height * s), c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(src, 0, 0, w, h);
  const p = x.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (2 * p[i * 4] + 7 * p[i * 4 + 1] + p[i * 4 + 2]) / 10;
  let r = pico.run_cascade({ pixels: g, nrows: h, ncols: w, ldim: w }, classify, { shiftfactor: 0.1, minsize: Math.min(w, h) * 0.12, maxsize: Math.max(w, h), scalefactor: 1.1 });
  r = pico.cluster_detections(r, 0.2).filter(f => f[3] > 12).sort((a, b) => b[2] * b[3] - a[2] * a[3])[0];
  return r ? { x: r[1] / s, y: r[0] / s, size: r[2] / s } : null;
}
// A passport-style frame around the face: head centred, eyes a little above the middle.
export function faceCrop(src, ratio) {
  const f = findFace(src); if (!f) return null;
  let h = Math.min(f.size * 2.1, src.height), w = h * ratio; if (w > src.width) { w = src.width; h = w / ratio; }
  return { x: Math.max(0, Math.min(src.width - w, f.x - w / 2)), y: Math.max(0, Math.min(src.height - h, f.y - h * 0.47)), w, h };
}
export function crop(src, r) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(r.w)); c.height = Math.max(1, Math.round(r.h)); c.getContext('2d').drawImage(src, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height); return c; }
