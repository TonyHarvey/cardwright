// A small PDF writer for full-card pictures. Each distinct picture is stored once, without loss, and
// compressed by the browser's own zlib off the main thread.
const enc = new TextEncoder(), n2 = x => String(Math.round(x * 1000) / 1000), MM = 72 / 25.4;
export class PdfWriter {
  constructor(title) { this.at = [0, 0, 0]; this.size = 0; this.parts = []; this.blobs = []; this.kids = []; this.title = title; this.raw('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n'); }
  raw(x) { const b = typeof x === 'string' ? (/[^\x00-\x7f]/.test(x) ? Uint8Array.from(x, c => c.charCodeAt(0)) : enc.encode(x)) : x; this.parts.push(b); this.size += b.length; if (this.parts.length > 200) { this.blobs.push(new Blob(this.parts)); this.parts = []; } }
  reserve() { this.at.push(0); return this.at.length - 1; }
  object(id, head, data) { this.at[id] = this.size; this.raw(`${id} 0 obj\n${head}\n`); if (data) { this.raw('stream\n'); this.raw(data); this.raw('\nendstream\n'); } this.raw('endobj\n'); }
  image(id, { data, w, h }) { this.object(id, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors 3/Columns ${w}>>/Length ${data.length}>>`, data); }
  // items: [{ image, x, y, w, h }], lines: [[x1, y1, x2, y2]], all in millimetres from the top left.
  page(w, h, items, lines) {
    const H = h * MM, names = [...new Set(items.map(i => i.image))]; let s = items.map(i => `q ${n2(i.w * MM)} 0 0 ${n2(i.h * MM)} ${n2(i.x * MM)} ${n2(H - (i.y + i.h) * MM)} cm /I${i.image} Do Q\n`).join('');
    if (lines.length) s += `0.47 G 0.28 w\n${lines.map(([a, b, c, d]) => `${n2(a * MM)} ${n2(H - b * MM)} m ${n2(c * MM)} ${n2(H - d * MM)} l S`).join('\n')}\n`;
    const c = this.reserve(), p = this.reserve(), body = enc.encode(s); this.object(c, `<</Length ${body.length}>>`, body); this.object(p, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${n2(w * MM)} ${n2(H)}]/Resources<</XObject<<${names.map(n => `/I${n} ${n} 0 R`).join('')}>>>>/Contents ${c} 0 R>>`); this.kids.push(p);
  }
  finish() {
    const info = this.reserve(), hex = 'FEFF' + [...this.title].flatMap(c => [...Array(c.length).keys()].map(i => c.charCodeAt(i).toString(16).padStart(4, '0'))).join('');
    this.object(1, '<</Type/Catalog/Pages 2 0 R>>'); this.object(2, `<</Type/Pages/Count ${this.kids.length}/Kids[${this.kids.map(k => `${k} 0 R`).join(' ')}]>>`); this.object(info, `<</Title<${hex}>/Producer(Cardwright)>>`);
    const x = this.size, n = this.at.length; this.raw(`xref\n0 ${n}\n0000000000 65535 f \n${this.at.slice(1).map(a => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${n}/Root 1 0 R/Info ${info} 0 R>>\nstartxref\n${x}\n%%EOF\n`);
    return new Blob([...this.blobs, ...this.parts], { type: 'application/pdf' });
  }
}
// Drop the alpha channel and store each row as its difference from the row above, which packs flat artwork tightly.
export async function packImage(canvas) {
  const w = canvas.width, h = canvas.height, p = canvas.getContext('2d').getImageData(0, 0, w, h).data, o = new Uint8Array((w * 3 + 1) * h), up = w * 4;
  for (let y = 0, i = 0, j = 0; y < h; y++) { o[j++] = y ? 2 : 0; if (y) for (const e = i + up; i < e; i += 4) { o[j++] = p[i] - p[i - up]; o[j++] = p[i + 1] - p[i + 1 - up]; o[j++] = p[i + 2] - p[i + 2 - up]; } else for (const e = i + up; i < e; i += 4) { o[j++] = p[i]; o[j++] = p[i + 1]; o[j++] = p[i + 2]; } }
  return { w, h, data: new Uint8Array(await new Response(new Blob([o]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()) };
}
