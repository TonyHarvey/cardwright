import { unzipSync, unzlibSync, gunzipSync } from 'fflate';
export const ascii = (b, s, n) => { let r = ''; for (let i = s; i < s + n && i < b.length; i++) r += String.fromCharCode(b[i]); return r; };
export const hex = (b, n = 16) => [...b.subarray(0, n)].map(x => x.toString(16).padStart(2, '0')).join(' ');

export function sniff(b) {
  if (b.length < 4) return 'empty';
  const h = ascii(b, 0, 16);
  if (h.startsWith('PK\x03\x04') || h.startsWith('PK\x05\x06')) return 'zip';
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'ole';
  if (h.startsWith('SQLite format 3')) return 'sqlite';
  if (/^\0\x01\0\0Standard (J|A)/.test(h)) return 'access';
  if (h.startsWith('\x89PNG')) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (h.startsWith('GIF8')) return 'gif';
  if (h.startsWith('BM') && b.length > 54 && new DataView(b.buffer, b.byteOffset).getUint32(2, true) <= b.length + 4) return 'bmp';
  if (h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP') return 'webp';
  if (h.startsWith('7z\xbc\xaf')) return '7z';
  if (b[0] === 0x1f && b[1] === 0x8b) return 'gzip';
  const zl = i => b[i] === 0x78 && ((b[i] << 8) | b[i + 1]) % 31 === 0;
  if (zl(0)) return 'zlib';
  if (b.length > 6 && zl(4)) return 'qzlib'; // Qt qCompress: 4-byte length, then zlib
  const t = decodeText(b.subarray(0, 400)).trimStart();
  if (/^<svg[\s>]/i.test(t)) return 'svg';
  if (/^<(\?xml|!DOCTYPE|!--|[A-Za-z_])/.test(t)) return /<svg[\s>]/i.test(t) ? 'svg' : 'xml';
  if (/^[[{]\s*["[{]/.test(t)) return 'json';
  let odd = 0; const n = Math.min(b.length, 400); for (let i = 0; i < n; i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32)) odd++;
  return odd / n < 0.02 ? 'text' : 'binary';
}
export const MIME = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };

export function decodeText(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (b.length > 3 && b[0] === 0x3c && b[1] === 0 && b[3] === 0) return new TextDecoder('utf-16le').decode(b);
  const declared = /encoding=["']([\w-]+)/.exec(ascii(b, 0, 120))?.[1];
  try { return new TextDecoder(declared || 'utf-8', { fatal: !declared }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
export function toDataUrl(b, mime) {
  if (b.toBase64) return `data:${mime};base64,${b.toBase64()}`;
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}
export function fromDataUrl(u) { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(u.slice(u.indexOf(',') + 1)); const s = atob(u.slice(u.indexOf(',') + 1)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
export function fromBase64(s) { try { return fromDataUrl(',' + s.replace(/\s+/g, '')); } catch { return null; } }

const LIMIT = 300e6;
// List a zip's directory (including encryption flags) without unpacking it.
export function zipDirectory(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length); let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('damaged zip: no directory');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true), out = [];
  for (let i = 0; i < n && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50; i++) {
    const nl = v.getUint16(p + 28, true);
    out.push({ name: new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)), encrypted: !!(v.getUint16(p + 8, true) & 1), method: v.getUint16(p + 10, true), size: v.getUint32(p + 24, true) });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
export function unzip(b) {
  if (zipDirectory(b).reduce((s, e) => s + e.size, 0) > LIMIT) throw new Error('unpacks to more than 300 MB');
  return unzipSync(b);
}
export function inflate(b, kind) {
  if (kind === 'qzlib') { const n = new DataView(b.buffer, b.byteOffset).getUint32(0); if (n > LIMIT) throw new Error('unpacks to more than 300 MB'); return unzlibSync(b.subarray(4)); }
  return kind === 'gzip' ? gunzipSync(b) : unzlibSync(b);
}

// Find complete PNG and JPEG files buried inside other data.
export function carveImages(b, max = 60) {
  const out = [];
  for (let i = 0; i < b.length - 8 && out.length < max; i++) {
    if (b[i] === 0x89 && ascii(b, i, 8) === '\x89PNG\r\n\x1a\n') {
      const v = new DataView(b.buffer, b.byteOffset); let p = i + 8;
      while (p + 12 <= b.length) { const len = v.getUint32(p), t = ascii(b, p + 4, 4); p += 12 + len; if (t === 'IEND') { if (p <= b.length) { out.push({ kind: 'png', bytes: b.slice(i, p) }); i = p - 1; } break; } if (!/^[A-Za-z]{4}$/.test(t)) break; }
    } else if (b[i] === 0xff && b[i + 1] === 0xd8 && b[i + 2] === 0xff) {
      let p = i + 2, ok = false;
      while (p + 4 < b.length && b[p] === 0xff) {
        const m = b[p + 1]; if (m === 0xd9) { ok = true; p += 2; break; }
        p += 2 + ((b[p + 2] << 8) | b[p + 3]);
        if (m === 0xda) while (p + 1 < b.length && !(b[p] === 0xff && b[p + 1] !== 0 && !(b[p + 1] >= 0xd0 && b[p + 1] <= 0xd7))) p++;
      }
      if (ok && p - i > 200) { out.push({ kind: 'jpeg', bytes: b.slice(i, p) }); i = p - 1; }
    }
  }
  return out;
}
