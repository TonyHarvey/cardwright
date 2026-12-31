// EXPERIMENTAL cardPresso .card importer.
//
// The .card format has no public specification, and this was written without a sample file.
// So nothing here assumes a particular layout. It works out what container the file is,
// unpacks it, and maps anything that *looks like* a design object by its names and geometry.
// Whatever cannot be mapped is listed in the report rather than silently dropped.
//
// Password-protected or encrypted content is reported and left alone.
import CFB from 'cfb';
import { sniff, unzip, zipDirectory, inflate, carveImages, decodeText, toDataUrl, fromBase64, ascii, hex, MIME } from './bytes.js';
import { readSqlite } from './data.js';
import { newDoc, newObject, uid } from './model.js';

const MAX_DEPTH = 5;

export async function openContainer(bytes, name) {
  const out = { entries: [], trees: [], images: [], tables: [], encrypted: false, notes: [] };
  const visit = async (b, path, depth) => {
    const kind = sniff(b), entry = { path, kind, size: b.length, head: hex(b) };
    out.entries.push(entry);
    if (depth > MAX_DEPTH || out.entries.length > 3000) return;
    try {
      if (kind === 'zip') {
        const dir = zipDirectory(b);
        if (dir.some(e => e.encrypted)) {
          out.encrypted = true; entry.encrypted = true;
          for (const e of dir) out.entries.push({ path: `${path}/${e.name}`, kind: e.encrypted ? 'encrypted' : 'not read', size: e.size, head: '' });
          return;
        }
        for (const [n, d] of Object.entries(unzip(b))) if (!n.endsWith('/')) await visit(d, `${path}/${n}`, depth + 1);
      } else if (kind === 'zlib' || kind === 'qzlib' || kind === 'gzip') await visit(inflate(b, kind), `${path}#unpacked`, depth + 1);
      else if (kind === 'ole') {
        const c = CFB.read(b, { type: 'array' });
        for (let i = 0; i < c.FileIndex.length; i++) { const f = c.FileIndex[i]; if (f.type === 2 && f.content?.length) await visit(Uint8Array.from(f.content), `${path}/${c.FullPaths[i]}`, depth + 1); }
      } else if (kind === 'sqlite') out.tables.push(...await readSqlite(b));
      else if (MIME[kind]) out.images.push({ path, kind, bytes: b });
      else if (kind === 'xml') { const t = xmlTree(decodeText(b)); if (t) out.trees.push({ path, root: t }); else { entry.note = 'XML could not be parsed'; carve(b, path); } }
      else if (kind === 'json') out.trees.push({ path, root: jsonTree(JSON.parse(decodeText(b)), 'root') });
      else if (kind === '7z') out.notes.push(`${path} is a 7-Zip archive, which this version cannot unpack.`);
      else if (kind === 'binary') carve(b, path);
    } catch (e) { entry.note = String(e.message || e); }
  };
  const carve = (b, path) => carveImages(b).forEach((c, i) => {
    out.images.push({ path: `${path}@${i + 1}.${c.kind}`, ...c });
    out.entries.push({ path: `${path}@${i + 1}`, kind: c.kind + ' (embedded)', size: c.bytes.length, head: '' });
  });
  await visit(bytes, name, 0);
  // Large values inside XML or JSON are often base64 pictures or another packed document.
  for (let i = 0; i < out.trees.length && i < 200; i++) {
    const found = [];
    walk(out.trees[i].root, n => {
      for (const [k, v] of Object.entries(n.props)) if (v.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(v.slice(0, 400))) { const b = fromBase64(v); if (b && sniff(b) !== 'binary' && sniff(b) !== 'text') found.push([n, k, b]); }
    });
    for (const [n, k, b] of found) { const p = `${out.trees[i].path}:${n.tag}.${k}.${uid()}`; n.props[k] = 'embedded:' + p; await visit(b, p, 2); }
  }
  return out;
}

// Both XML and JSON become { tag, props, kids }. Property names are lower-cased.
function xmlTree(text) {
  const d = new DOMParser().parseFromString(text, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) return null;
  const conv = (e, depth) => {
    const n = { tag: e.localName, props: {}, kids: [], text: '' };
    for (const a of e.attributes) if (!a.name.startsWith('xmlns')) n.props[a.localName.toLowerCase()] = a.value;
    for (const c of e.childNodes) if (c.nodeType === 3 || c.nodeType === 4) n.text += c.nodeValue;
    n.text = n.text.trim();
    if (depth < 60) for (const c of e.children) {
      const k = conv(c, depth + 1), key = (k.props.name || k.props.key || '').toLowerCase();
      if (!k.kids.length && k.text && !Object.keys(k.props).length) n.props[k.tag.toLowerCase()] ??= k.text;
      else if (!k.kids.length && /^(property|param|attribute|value|setting)$/i.test(k.tag) && key) n.props[key] ??= k.text || k.props.value || '';
      n.kids.push(k);
    }
    return n;
  };
  return conv(d.documentElement, 0);
}
function jsonTree(v, tag, depth = 0) {
  const n = { tag, props: {}, kids: [], text: '' };
  if (depth > 60) return n;
  if (Array.isArray(v)) v.forEach(x => (x && typeof x === 'object' ? n.kids.push(jsonTree(x, tag, depth + 1)) : (n.text += x + ' ')));
  else for (const [k, x] of Object.entries(v || {})) x && typeof x === 'object' ? n.kids.push(jsonTree(x, k, depth + 1)) : (n.props[k.toLowerCase()] = String(x ?? ''));
  return n;
}
function walk(n, f, trail = []) { if (f(n, trail) !== false) for (const k of n.kids) walk(k, f, [...trail, n]); }

const num = v => { const x = /^\s*(-?[\d]+(?:[.,]\d+)?)\s*(mm|cm|in|pt|px)?\s*$/i.exec(v ?? ''); return x ? +x[1].replace(',', '.') : NaN; };
const pick = (p, ...ks) => { for (const k of ks) if (p[k] !== undefined && p[k] !== '') return p[k]; };
const pnum = (p, ...ks) => { for (const k of ks) { const n = num(p[k]); if (!Number.isNaN(n)) return n; } return NaN; };

function box(n) {
  // Geometry may sit on the element itself or on a child such as <rect>, <geometry>, <pos> or <size>.
  const p = { ...Object.assign({}, ...n.kids.filter(k => /^(rect|geometry|geom|pos|position|point|size|bounds|frame|location|dimension)$/i.test(k.tag)).map(k => k.props)), ...n.props };
  const x = pnum(p, 'x', 'left', 'posx', 'xpos', 'pos_x', 'x1'), y = pnum(p, 'y', 'top', 'posy', 'ypos', 'pos_y', 'y1');
  let w = pnum(p, 'w', 'width', 'sizex', 'cx', 'dx'), h = pnum(p, 'h', 'height', 'sizey', 'cy', 'dy');
  if (Number.isNaN(w)) w = pnum(p, 'right', 'x2') - x;
  if (Number.isNaN(h)) h = pnum(p, 'bottom', 'y2') - y;
  if ([x, y, w, h].some(Number.isNaN)) for (const v of Object.values(p)) { const m = /^\s*(-?[\d.]+)[,; ]\s*(-?[\d.]+)[,; ]\s*([\d.]+)[,; ]\s*([\d.]+)\s*$/.exec(v); if (m) return { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }; }
  return { x, y, w, h };
}
export function colour(v) {
  if (v == null) return null;
  v = String(v).trim(); let m;
  if ((m = /^#([0-9a-f]{2})([0-9a-f]{6})$/i.exec(v))) return m[1].toLowerCase() === '00' ? '' : '#' + m[2].toLowerCase(); // Qt order: alpha first
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if ((m = /^(?:rgba?\()?\s*(\d{1,3})\s*[,; ]\s*(\d{1,3})\s*[,; ]\s*(\d{1,3})/.exec(v))) return '#' + m.slice(1, 4).map(x => Math.min(255, +x).toString(16).padStart(2, '0')).join('');
  if (/^\d{4,10}$/.test(v)) return '#' + ((+v) & 0xffffff).toString(16).padStart(6, '0');
  return { black: '#000000', white: '#ffffff', red: '#ff0000', blue: '#0000ff', green: '#008000', transparent: '' }[v.toLowerCase()] ?? null;
}
const KINDS = [
  ['barcode', /bar_?code|qr_?code|\bqr\b|pdf_?417|data_?matrix|aztec|code_?(128|39)|ean_?13/i], ['image', /image|photo|picture|bitmap|pixmap|logo|signature|clipart/i],
  ['text', /text|label|string|caption/i], ['ellipse', /ellipse|circle|oval/i], ['line', /line(?!ar)/i], ['rect', /rect|square|shape|box/i],
];
const HELPERS = /^(rect|geometry|geom|pos|position|point|size|bounds|frame|location|dimension|property)$/i;
function kindOf(n) {
  if (HELPERS.test(n.tag) && !n.props.type && !Object.keys(n.props).some(k => /colou?r|fill|brush|pen/.test(k))) return null;
  for (const s of [pick(n.props, 'type', 'class', 'kind', 'itemtype', 'objecttype'), n.tag, n.props.name]) if (s) for (const [k, re] of KINDS) if (re.test(s)) return k;
  return null;
}
const symbology = s => [['qrcode', /qr/i], ['datamatrix', /matrix/i], ['pdf417', /417/], ['azteccode', /aztec/i], ['code39', /39/], ['code93', /93/], ['ean13', /ean.?13/i], ['ean8', /ean.?8/i], ['upca', /upc/i], ['interleaved2of5', /2.?of.?5|itf|interleaved/i], ['rationalizedCodabar', /codabar/i], ['msi', /msi/i]].find(x => x[1].test(s))?.[0] || 'code128';

export function mapToDoc(c, fileName) {
  const doc = newDoc(), report = { mapped: 0, skipped: [], guesses: [] };
  doc.name = fileName.replace(/\.[^.]+$/, '');
  const ids = {};
  for (const im of c.images) { const id = uid(); ids[im.path] = id; doc.assets[id] = { name: im.path.split('/').pop(), url: toDataUrl(im.bytes, MIME[im.kind]) }; }
  const findImage = v => {
    if (!v) return '';
    if (v.startsWith('embedded:')) return ids[v.slice(9)] || Object.entries(ids).find(([p]) => p.startsWith(v.slice(9)))?.[1] || '';
    const n = v.split(/[\\/]/).pop().toLowerCase();
    return n.length > 2 ? Object.entries(ids).find(([p]) => p.toLowerCase().endsWith('/' + n))?.[1] || '' : '';
  };

  // The card itself: an element named like a card or page whose shape is a plausible card.
  let page = null; const found = [];
  for (const t of c.trees) walk(t.root, (n, trail) => {
    const b = box(n), ratio = Math.max(b.w, b.h) / Math.min(b.w, b.h);
    if (b.w > 0 && b.h > 0 || (n.props.width && n.props.height)) {
      const w = b.w || num(n.props.width), h = b.h || num(n.props.height), r = ratio || Math.max(w, h) / Math.min(w, h);
      if (!page && /card|page|document|layout|template/i.test(n.tag) && r > 1.3 && r < 1.8) { page = { w, h }; return; }
    }
    const kind = kindOf(n);
    if (!kind) return;
    if ([b.x, b.y, b.w, b.h].some(Number.isNaN) || (b.w <= 0 && b.h <= 0)) { if (n.kids.length === 0 || n.props.type) report.skipped.push(`${kind} (${n.tag}): no position found`); return; }
    const where = [...trail, n].map(a => `${a.tag} ${a.props.name || ''} ${a.props.side || ''} ${a.props.type || ''}`).join(' ');
    found.push({ kind, n, b, back: /\b(back|rear|verso|reverse)|(side|page|layout)[ _-]?2/i.test(where) });
    return false;
  });
  if (!found.length) { report.guesses.push(c.images.length ? 'No design objects were recognised, but the pictures were recovered.' : 'No design objects were recognised.'); return { doc, report }; }

  let scale = 1;
  if (page) {
    const portrait = page.h > page.w; if (portrait) [doc.card.w, doc.card.h] = [doc.card.h, doc.card.w];
    const long = Math.max(page.w, page.h);
    if (long >= 50 && long <= 135) { scale = 1; doc.card.w = page.w; doc.card.h = page.h; }
    else { scale = doc.card.w / page.w; report.guesses.push(`Assumed the design is a standard CR80 card (${page.w} × ${page.h} in the file's own units).`); }
  } else {
    const right = Math.max(...found.map(f => f.b.x + f.b.w)), low = Math.max(...found.map(f => f.b.y + f.b.h));
    if (low > right) [doc.card.w, doc.card.h] = [doc.card.h, doc.card.w];
    if (right > doc.card.w * 1.3 || low > doc.card.h * 1.3) scale = Math.min(doc.card.w / right, doc.card.h / low);
    report.guesses.push('No card size was found, so object sizes are estimated.');
  }
  for (const { kind, n, b, back } of found) {
    const p = { ...Object.assign({}, ...n.kids.filter(k => /font|text|brush|pen|style|data|image|barcode/i.test(k.tag)).map(k => k.props)), ...n.props };
    const o = newObject(kind, { x: b.x * scale, y: b.y * scale, w: Math.max(0.3, b.w * scale), h: Math.max(0.3, b.h * scale), rot: pnum(p, 'rotation', 'angle', 'rotate', 'rot') || 0 });
    if (n.props.name) o.name = n.props.name.slice(0, 60);
    const field = pick(p, 'field', 'fieldname', 'column', 'columnname', 'dbfield', 'datafield', 'dbcolumn');
    const words = pick(p, 'text', 'value', 'caption', 'content', 'string', 'data') ?? n.text;
    const main = colour(pick(p, 'color', 'colour', 'textcolor', 'fontcolor', 'forecolor', 'foreground', 'fill', 'fillcolor', 'brushcolor', 'backgroundcolor'));
    if (kind === 'text') {
      o.text = field ? `{${field}}` : words || ''; o.fit = 'shrink'; if (main) o.color = main;
      const f = pick(p, 'fontfamily', 'family', 'fontname', 'font', 'face'), q = f?.split(',');
      if (f) o.font = q[0].trim();
      const pt = pnum(p, 'fontsize', 'pointsize', 'font-size', 'ptsize') || (q?.length > 2 ? +q[1] : NaN); if (pt > 0 && pt < 200) o.size = pt;
      o.bold = /^(true|1|bold|[6-9]00|7[5-9]|8\d)$/i.test(pick(p, 'bold', 'fontbold', 'fontweight', 'weight') || q?.[4] || ''); o.italic = /^(true|1|italic)$/i.test(pick(p, 'italic', 'fontitalic') || q?.[5] || '');
      const al = pick(p, 'align', 'alignment', 'halign', 'horizontalalignment', 'textalign') || ''; o.align = /cent|middle/i.test(al) ? 'center' : /right/i.test(al) ? 'right' : 'left';
    } else if (kind === 'image') {
      o.asset = findImage(pick(p, 'src', 'source', 'file', 'filename', 'path', 'image', 'href', 'ref', 'resource', 'data')) || Object.values(p).map(findImage).find(Boolean) || '';
      if (field) o.src = `{${field}}`;
    } else if (kind === 'barcode') {
      o.bcid = symbology([pick(p, 'symbology', 'barcodetype', 'bartype', 'format', 'subtype', 'encoding', 'type'), n.tag].join(' ')); o.text = field ? `{${field}}` : words || '12345678';
    } else if (kind === 'line') { const s = colour(pick(p, 'pencolor', 'stroke', 'linecolor')) || main; if (s) o.stroke = s; o.h = Math.max(1, o.h); }
    else {
      o.fill = main ?? ''; const s = colour(pick(p, 'pencolor', 'stroke', 'bordercolor', 'linecolor'));
      if (s) { o.stroke = s; o.strokeW = Math.min(5, (pnum(p, 'penwidth', 'strokewidth', 'borderwidth', 'linewidth') || 0.3 / scale) * scale); } else if (!o.fill) o.strokeW = 0.3;
    }
    for (const k of ['x', 'y', 'w', 'h', 'size', 'strokeW']) if (k in o) o[k] = Math.round(o[k] * 100) / 100;
    doc.layouts[0].sides[back ? 1 : 0].objects.push(o); if (back) doc.twoSided = true;
    if (field && !doc.data.columns.includes(field)) doc.data.columns.push(field);
    report.mapped++;
  }
  return { doc, report };
}

// A description of the file's structure for adding format support. Text, names and file names
// are replaced by their lengths, so it can be shared without exposing cardholder details.
export function diagnostics(c, bytes) {
  const mask = s => s.split('/').map(x => (/^[A-Z][a-z]+ Entry$|^#?unpacked$/.test(x) ? x : x.replace(/[^.@#:]+/g, (m, i, all) => (all.lastIndexOf('.') === i - 1 && m.length < 6 ? m : /^(card|document|content|contents|layout|front|back|data|images?|manifest|version|settings|resources?|database|preview|thumbnail)\d*$/i.test(m) ? m : `<${m.length}>`)))).join('/');
  const show = (k, v) => (/^-?[\d.,;]{1,12}$/.test(v) && !/id|number|phone|birth|date|text|value|data/i.test(k) ? v : /^(true|false)$/i.test(v) ? v : /^#[0-9a-f]{6,8}$/i.test(v) ? v : /^(type|class|kind|units?|version|align|format|symbology)$/i.test(k) && /^[\w.-]{1,24}$/.test(v) ? v : `<${v.length}>`);
  const L = ['Cardwright .card structure report v1', `size ${bytes.length}, kind ${sniff(bytes)}, encrypted ${c.encrypted}`, `head ${hex(bytes, 32)}`, '', 'ENTRIES'];
  for (const e of c.entries.slice(0, 200)) L.push(`${mask(e.path)}  ${e.kind}  ${e.size}  ${/xml|json|text/.test(e.kind) ? '' : e.head}${e.note ? '  ! ' + e.note.slice(0, 80) : ''}`);
  for (const t of c.trees.slice(0, 12)) {
    L.push('', `TREE ${mask(t.path)}`); const seen = {}; let lines = 0;
    walk(t.root, (n, trail) => {
      const path = [...trail.map(x => x.tag), n.tag].join('>'); seen[path] = (seen[path] || 0) + 1;
      if (seen[path] > 3 || lines++ > 400) return;
      L.push('  '.repeat(trail.length) + n.tag + ' ' + Object.entries(n.props).map(([k, v]) => `${k}=${show(k, v)}`).join(' ') + (n.text ? ` text<${n.text.length}>` : ''));
    });
  }
  for (const t of c.tables) L.push('', `TABLE <${t.name.length}> ${t.rows.length} rows, columns: ${t.columns.map(x => `<${x.length}>`).join(' ')}`);
  return L.join('\n');
}

export async function importCard(bytes, name) {
  const c = await openContainer(bytes, name), { doc, report } = mapToDoc(c, name);
  const t = c.tables.filter(x => x.rows.length).sort((a, b) => b.rows.length - a.rows.length)[0];
  if (t && !c.trees.length) report.guesses.push(`The file holds a database (${c.tables.length} tables). Load it from the Records panel if it contains your records.`);
  return { doc, report, container: c, kind: sniff(bytes), diagnostics: diagnostics(c, bytes), magic: ascii(bytes, 0, 4) };
}
