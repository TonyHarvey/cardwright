// Timings with a large job: 5,000 records and 1,000 matching photos. CHROMIUM=... node test/bench.mjs [app.html]
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
const file = process.argv[2] || fileURLToPath(new URL('../dist/cardwright.html', import.meta.url));
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--enable-precise-memory-info'] }), R = {};
const starts = []; let p; for (let i = 0; i < 5; i++) { p = await (await b.newContext({ viewport: { width: 1360, height: 860 } })).newPage(); await p.goto('file://' + file); await p.waitForFunction(() => window.ready); starts.push(await p.evaluate(() => performance.now())); }
R['start to usable (ms, middle of 5)'] = starts.sort((a, c) => a - c)[2];
const ev = (f, a) => p.evaluate(f, a);
await ev(async () => {
  const d = cardwright.TEMPLATES['Staff pass, two layouts'](), c = document.createElement('canvas'); c.width = 480; c.height = 620; const x = c.getContext('2d');
  for (let i = 0; i < 1000; i++) { const g = x.createLinearGradient(0, 0, 480, 620); g.addColorStop(0, `hsl(${i % 360} 60% 70%)`); g.addColorStop(1, `hsl(${(i * 7) % 360} 50% 30%)`); x.fillStyle = g; x.fillRect(0, 0, 480, 620); for (let k = 0; k < 60; k++) { x.fillStyle = `hsl(${(k * 37 + i) % 360} 50% 50%)`; x.fillRect((k * 71) % 480, (k * 97) % 620, 40, 40); } d.assets['p' + i] = { name: `HW${100000 + i}.jpg`, url: c.toDataURL('image/jpeg', 0.8) }; }
  d.data.rows = Array.from({ length: 5000 }, (_, i) => ({ ...d.data.rows[i % 3], Surname: 'Person' + i, 'Staff ID': 'HW' + (100000 + i), Photo: `HW${100000 + (i % 1000)}.jpg` })); cardwright.load(d);
});
await p.waitForTimeout(3000);
// Time from an input event until the next painted frame.
const frame = fn => ev(async s => { const f = new Function('return ' + s)(), t = []; for (let i = 0; i < 12; i++) { const a = performance.now(); await f(i); await new Promise(r => requestAnimationFrame(() => { const m = new MessageChannel(); m.port1.onmessage = r; m.port2.postMessage(0); })); t.push(performance.now() - a); await new Promise(r => setTimeout(r, 30)); } return t.sort((x, y) => x - y)[6]; }, fn.toString());
R['type a letter in a record (ms)'] = await frame(i => { const e = document.querySelector('#grid tbody input'); e.value = 'A' + i; e.dispatchEvent(new Event('input', { bubbles: true })); });
R['next record (ms)'] = await frame(() => document.querySelector('[aria-label="Next record"]').click());
R['search records, per key (ms)'] = await frame(i => { const e = document.querySelector('#find'); e.value = 'person' + i; e.dispatchEvent(new Event('input', { bubbles: true })); }); await ev(() => { const e = document.querySelector('#find'); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
await p.waitForTimeout(500); const box = await p.locator('#cv').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
await p.mouse.move(cx, cy - 60); await p.mouse.down(); await ev(() => { window.fr = []; let l = performance.now(); (function g() { const n = performance.now(); window.fr.push(n - l); l = n; window.go = requestAnimationFrame(g); })(); }); for (let i = 0; i < 90; i++) await p.mouse.move(cx + 40 * Math.sin(i / 8), cy - 60 + 25 * Math.cos(i / 8)); await p.mouse.up(); const fr = (await ev(() => window.fr)).slice(2).sort((x, y) => x - y); R['drag an object, slowest 5% of frames (ms)'] = fr[Math.floor(fr.length * 0.95)];
await p.waitForTimeout(500); let t = Date.now(); await p.locator('#bPrint').click(); await p.getByText(/5000 cards, both sides/).waitFor({ timeout: 180000 }); R['print window check (ms)'] = Date.now() - t; await p.keyboard.press('Escape');
const job = n => `cardwright.doc.data.rows.slice(0, ${n}).map((row, index) => ({ row, index }))`, time = async s => ev(`(async () => { const t = performance.now(); const r = await (${s}); return [performance.now() - t, r?.length || r?.bytes?.length || 0]; })()`);
let r = await time(`cardwright.makePdf(cardwright.doc, ${job(50)}, { layout: 'card', sides: [0, 1], dpi: 300 })`); R['PDF, 50 cards both sides (ms)'] = r[0]; R['  size (KB)'] = r[1] / 1024;
r = await time(`cardwright.makePngs(cardwright.doc, ${job(50)}, { sides: [0, 1], dpi: 300 })`); R['PNG, 50 cards both sides (ms)'] = r[0];
r = await time('Promise.resolve(cardwright.saveDoc(cardwright.doc))'); R['save design (ms)'] = r[0];
for (const [k, v] of Object.entries(R)) console.log(k.padEnd(46), Math.round(v)); await b.close();
