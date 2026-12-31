// Generated background art and starter designs. Everything here is drawn from formulae, so it is free to reuse.
import { newDoc, newLayout, newObject as O } from './model.js';

const svg = (w, h, body) => 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 24}" height="${h * 24}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const path = (n, f) => { let d = ''; for (let i = 0; i <= n; i++) { const [x, y] = f(i / n); d += `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`; } return d; };
export const BACKGROUNDS = {
  'Side curve': (w, h, a, b) => svg(w, h, `<path d="M0 0H${w * 0.3}C${w * 0.38} ${h * 0.25} ${w * 0.2} ${h * 0.6} ${w * 0.36} ${h}H0z" fill="${b}"/><path d="M0 0H${w * 0.25}C${w * 0.33} ${h * 0.25} ${w * 0.15} ${h * 0.6} ${w * 0.31} ${h}H0z" fill="${a}"/>`),
  'Top band': (w, h, a, b) => svg(w, h, `<rect width="${w}" height="${h * 0.26}" fill="${a}"/><rect y="${h * 0.26}" width="${w}" height="${h * 0.03}" fill="${b}"/>`),
  'Bottom wave': (w, h, a, b) => svg(w, h, `<path d="M0 ${h * 0.74}C${w * 0.3} ${h * 0.58} ${w * 0.6} ${h * 0.92} ${w} ${h * 0.66}V${h}H0z" fill="${b}"/><path d="M0 ${h * 0.8}C${w * 0.3} ${h * 0.64} ${w * 0.6} ${h * 0.98} ${w} ${h * 0.74}V${h}H0z" fill="${a}"/>`),
  'Slanted corner': (w, h, a, b) => svg(w, h, `<path d="M0 0H${w * 0.5}L${w * 0.2} ${h}H0z" fill="${a}"/><path d="M${w * 0.5} 0H${w * 0.56}L${w * 0.26} ${h}H${w * 0.2}z" fill="${b}"/>`),
  'Side stripe': (w, h, a, b) => svg(w, h, `<rect width="${w * 0.06}" height="${h}" fill="${a}"/><rect x="${w * 0.06}" width="${w * 0.018}" height="${h}" fill="${b}"/>`),
  'Corner arcs': (w, h, a, b) => svg(w, h, `<circle cx="${w}" cy="0" r="${h * 0.62}" fill="${b}"/><circle cx="${w}" cy="0" r="${h * 0.48}" fill="${a}"/><circle cx="0" cy="${h}" r="${h * 0.3}" fill="${b}"/><circle cx="0" cy="${h}" r="${h * 0.2}" fill="${a}"/>`),
  // Interlaced fine lines are hard to copy cleanly, which is why passes and banknotes use them.
  'Guilloche rosette': (w, h, a, b) => svg(w, h, Array.from({ length: 16 }, (_, i) => `<path fill="none" stroke="${i % 2 ? a : b}" stroke-width=".09" d="${path(720, t => { const q = t * Math.PI * 2, r = h * (0.3 + i * 0.012) + h * 0.13 * Math.sin(12 * q + i * 0.39); return [w / 2 + r * 1.35 * Math.cos(q), h / 2 + r * Math.sin(q)]; })}"/>`).join('')),
  'Guilloche waves': (w, h, a, b) => svg(w, h, Array.from({ length: 34 }, (_, i) => `<path fill="none" stroke="${i % 2 ? a : b}" stroke-width=".09" d="${path(260, t => [t * w, h * (i / 33) + 3.2 * Math.sin(t * 9 + i * 0.32) + 1.5 * Math.sin(t * 23 - i * 0.5)])}"/>`).join('')),
  'Soft curves': (w, h, a, b) => svg(w, h, `<rect width="${w}" height="${h}" fill="#fff"/><path fill="${b}" opacity=".22" d="M0 ${h * 0.62}C${w * 0.3} ${h * 0.35} ${w * 0.55} ${h * 0.95} ${w} ${h * 0.5}V${h}H0z"/><path fill="${a}" opacity=".85" d="M0 ${h * 0.86}C${w * 0.35} ${h * 0.68} ${w * 0.6} ${h * 1.08} ${w} ${h * 0.76}V${h}H0z"/>`),
  'Diagonal split': (w, h, a, b) => svg(w, h, `<rect width="${w}" height="${h}" fill="#fff"/><path fill="${a}" d="M0 0H${w * 0.42}L${w * 0.24} ${h}H0z"/><path fill="${b}" d="M${w * 0.42} 0h${w * 0.035}L${w * 0.275} ${h}h-${w * 0.035}z"/>`),
  'Dot field': (w, h, a) => { let s = ''; for (let y = 1; y < h; y += 2.4) for (let x = 1; x < w; x += 2.4) { const r = 0.62 * Math.max(0, x / w - 0.25) * (0.5 + y / h); if (r > 0.05) s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}"/>`; } return svg(w, h, `<g fill="${a}" opacity=".5">${s}</g>`); },
};
export const microtext = words => Array(60).fill(words.toUpperCase()).join(' ');

const cols = (names, rows) => ({ columns: names, rows: rows.map(r => Object.fromEntries(names.map((c, i) => [c, r[i] ?? '']))) });
const bg = (d, l, side, kind, a, b) => { const id = 'bg' + Math.random().toString(36).slice(2, 8), { w, h } = d.card; d.assets[id] = { name: `${kind}.svg`, url: BACKGROUNDS[kind](w, h, a, b) }; l.sides[side].objects.push(O('image', { name: 'Background', asset: id, x: 0, y: 0, w, h, locked: true })); };

function staff() {
  const d = newDoc(), l = d.layouts[0]; d.name = 'Staff pass'; d.twoSided = true; l.name = 'Staff'; l.match = 'Staff'; d.layoutField = 'Card type';
  l.sides[0].objects.push(O('rect', { name: 'Band', x: 0, y: 0, w: 85.6, h: 13, fill: '#12324a', fill2: '#1b6a7d' }), O('text', { name: 'Organisation', x: 5, y: 2.5, w: 58, h: 8, text: 'Harbour Works', size: 15, bold: true, color: '#ffffff' }), O('image', { name: 'Photo', x: 5, y: 17, w: 24, h: 31, src: '{Photo}', radius: 1.5 }),
    O('text', { name: 'Name', x: 33, y: 17, w: 48, h: 8, text: '{First name} {Surname|upper}', size: 14, bold: true }), O('text', { name: 'Job title', x: 33, y: 25.5, w: 48, h: 6, text: '{Job title}', size: 10, color: '#3b4252' }), O('barcode', { name: 'Staff barcode', x: 33, y: 35, w: 48, h: 13, text: '{Staff ID}', panel: 'black' }),
    O('rect', { name: 'First aider badge', x: 66, y: 3, w: 15, h: 7, radius: 1.5, fill: '#1c8a4a', cond: { field: 'First aider', op: 'eq', value: 'Yes' } }), O('text', { name: 'First aider text', x: 66.5, y: 3, w: 14, h: 7, text: 'First aider', size: 6.5, bold: true, color: '#ffffff', align: 'center', cond: { field: 'First aider', op: 'eq', value: 'Yes' } }));
  l.sides[1].objects.push(O('rect', { name: 'Magnetic stripe area', x: 0, y: 5, w: 85.6, h: 12, fill: '#1b1b1d' }), O('text', { name: 'Return address', x: 5, y: 24, w: 52, h: 18, text: 'If found, please return to:\nHarbour Works, 1 Example Quay\nIssued {Issued|date:D MMMM YYYY}', size: 7.5, valign: 'top', fit: 'wrap' }), O('barcode', { name: 'QR code', bcid: 'qrcode', x: 62, y: 23, w: 19, h: 19, text: 'ID:{Staff ID}' }));
  const v = newLayout('Contractor', 'Contractor'); d.layouts.push(v); bg(d, v, 0, 'Diagonal split', '#8f3b12', '#f0b429');
  v.sides[0].objects.push(O('text', { name: 'Card type', x: 3, y: 43, w: 22, h: 6, text: 'Contractor', size: 9, bold: true, color: '#ffffff' }), O('image', { name: 'Photo', x: 4, y: 6, w: 24, h: 31, src: '{Photo}', radius: 1.5 }), O('text', { name: 'Name', x: 38, y: 8, w: 43, h: 8, text: '{First name} {Surname|upper}', size: 14, bold: true }), O('text', { name: 'Job title', x: 38, y: 17, w: 43, h: 6, text: '{Job title}', size: 10 }), O('barcode', { name: 'Staff barcode', x: 36, y: 34, w: 46, h: 13, text: '{Staff ID}', panel: 'black' }));
  v.sides[1] = structuredClone(l.sides[1]);
  d.data = cols(['First name', 'Surname', 'Job title', 'Staff ID', 'Issued', 'First aider', 'Card type', 'Photo'], [['Amira', 'Haddad', 'Site manager', 'HW100234', '2026-11-02', 'Yes', 'Staff'], ['Tom', 'Birch', 'Crane operator', 'HW100235', '2026-11-02', 'No', 'Contractor'], ['Oluwaseun', 'Adeyemi-Featherstone', 'Health and safety adviser', 'HW100236', '2026-12-14', 'Yes', 'Staff']]);
  d.mag = ['', '{Staff ID|last:6}', '']; return d;
}
function member() {
  const d = newDoc(), l = d.layouts[0]; d.name = 'Membership card'; bg(d, l, 0, 'Soft curves', '#5b1f56', '#d9487d');
  l.sides[0].objects.push(O('text', { name: 'Club', x: 6, y: 5, w: 60, h: 9, text: 'Riverside Club', size: 18, bold: true, color: '#5b1f56', font: 'Georgia' }), O('text', { name: 'Member', x: 6, y: 18, w: 56, h: 7, text: '{Name}', size: 13 }), O('text', { name: 'Expiry', x: 6, y: 25, w: 50, h: 5, text: 'Valid until {Expires|date:MMMM YYYY}', size: 8 }), O('text', { name: 'Number', x: 6, y: 45, w: 50, h: 6, text: 'Member {Number|pad:6}', size: 10, bold: true, color: '#ffffff' }), O('barcode', { name: 'QR code', bcid: 'qrcode', x: 65, y: 5, w: 16, h: 16, text: '{Number|pad:6}' }));
  d.data = cols(['Name', 'Number', 'Expires'], [['Jo Marsh', '412', '2027-12-31'], ['Dev Patel', '413', '2027-12-31']]); return d;
}
function student() {
  const d = newDoc(), l = d.layouts[0]; d.name = 'Student card'; [d.card.w, d.card.h] = [d.card.h, d.card.w]; bg(d, l, 0, 'Guilloche waves', '#9fc3e6', '#cfe0f2');
  l.sides[0].objects.push(O('rect', { name: 'Band', x: 0, y: 0, w: 54, h: 15, fill: '#0b3d91' }), O('text', { name: 'School', x: 3, y: 3, w: 48, h: 9, text: 'Example College', size: 14, bold: true, color: '#ffffff', align: 'center' }), O('image', { name: 'Photo', x: 14, y: 19, w: 26, h: 32, src: '{Photo}', strokeW: 0.4, stroke: '#0b3d91' }), O('text', { name: 'Name', x: 3, y: 53, w: 48, h: 7, text: '{Name}', size: 13, bold: true, align: 'center' }), O('text', { name: 'Course', x: 3, y: 60, w: 48, h: 5, text: '{Course}', size: 9, align: 'center' }), O('barcode', { name: 'Barcode', x: 5, y: 69, w: 44, h: 12, text: '{Student no}', panel: 'black' }));
  d.data = cols(['Name', 'Course', 'Student no', 'Photo'], [['Ellis Grant', 'Mechanical engineering', '20260117'], ['Priya Nair', 'Graphic design', '20260118']]); return d;
}
function visitor() {
  const d = newDoc(), l = d.layouts[0]; d.name = 'Visitor pass'; d.card = { w: 86, h: 124, r: 3 };
  l.sides[0].objects.push(O('rect', { name: 'Header', x: 0, y: 0, w: 86, h: 34, fill: '#c62828' }), O('text', { name: 'Title', x: 5, y: 8, w: 76, h: 18, text: 'VISITOR', size: 44, bold: true, color: '#ffffff', align: 'center' }), O('text', { name: 'Name', x: 5, y: 44, w: 76, h: 15, text: '{Name}', size: 28, bold: true, align: 'center' }), O('text', { name: 'Company', x: 5, y: 60, w: 76, h: 9, text: '{Company}', size: 16, align: 'center' }), O('text', { name: 'Host', x: 5, y: 72, w: 76, h: 7, text: 'Visiting {Host}', size: 12, align: 'center' }), O('text', { name: 'Date', x: 5, y: 82, w: 76, h: 7, text: '{today|date:D MMMM YYYY}', size: 12, align: 'center' }), O('barcode', { name: 'QR code', bcid: 'qrcode', x: 32, y: 95, w: 22, h: 22, text: '{Name} {today}' }));
  d.data = cols(['Name', 'Company', 'Host'], [['Sam Okafor', 'Northgate Lifts', 'Reception']]); return d;
}
export const TEMPLATES = { 'Staff pass, two layouts': staff, 'Membership card': member, 'Student card, portrait': student, 'Visitor pass, large': visitor };

// Simple line drawings, made for Cardwright. Each is a 24-unit square path, drawn in the colour chosen.
export const CLIPART = {
  Phone: 'M6 3h4l1.500 5-2.500 1.500a11 11 0 0 0 5.500 5.500l1.500-2.500 5 1.500v4a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2z', Email: 'M3 6h18v12H3zM3 7l9 6 9-6', Place: 'M12 21s-6.500-6-6.500-11a6.500 6.500 0 0 1 13 0c0 5-6.500 11-6.500 11zM12 8a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z', Web: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18',
  Person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4-5.500 8-5.500s7 1.500 8 5.500', People: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c.5-3 2.500-4.500 6-4.500s5.500 1.500 6 4.500M16 11a3 3 0 1 0-1-5.800M17 14.500c2.500.3 3.700 1.800 4 4.500', Home: 'M4 11 12 4l8 7M6 10v10h12V10M10 20v-6h4v6', Building: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3M16.500 13h.01M16.500 17h.01',
  Star: 'm12 3 2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100-4.400-4.300 6.100-.9z', Heart: 'M12 20S4 14.500 4 9a4.300 4.300 0 0 1 8-2.200A4.300 4.300 0 0 1 20 9c0 5.500-8 11-8 11z', Tick: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.500l3 3 5-6', Cross: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6',
  Warning: 'M12 4 2.500 20h19zM12 10v5M12 17.500h.01', 'First aid': 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z', Shield: 'M12 3c2.500 1.500 5 2 7.500 2 0 7-2.500 12-7.500 16C7 17 4.500 12 4.500 5c2.500 0 5-.5 7.500-2z', Key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12.500 20 4M16 8l3 3M18 6l2 2',
  Lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', Clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2', Calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', Car: 'M3 16v-4l2-5h14l2 5v4M3 16h18M6 16v2.500M18 16v2.500M5 12h14M7.500 14h.01M16.500 14h.01',
  Wifi: 'M3 9a13 13 0 0 1 18 0M6 12.500a8.500 8.500 0 0 1 12 0M9 16a4.300 4.300 0 0 1 6 0M12 19.500h.01', Leaf: 'M5 19C5 9 10 4 20 4c0 10-5 15-15 15zM5 19 14 10', Bolt: 'M13 3 5 13.500h6L10 21l8-10.500h-6z', Flag: 'M5 21V4M5 4c5-2 7 2 14 0v9c-7 2-9-2-14 0',
};
export const clipart = (name, colour) => 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 24 24"><path d="${CLIPART[name]}" fill="none" stroke="${colour}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
