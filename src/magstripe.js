// USB magnetic card writers of the MSR206/MSR605 family, over Web Serial (Chrome, Edge and the desktop app).
const ESC = 0x1b, enc = s => [...s].map(c => c.charCodeAt(0));
export class MagWriter {
  constructor(port) { this.port = port; this.buf = []; }
  static get supported() { return !!navigator.serial; }
  static async open() { const w = new MagWriter(await navigator.serial.requestPort()); await w.start(); return w; }
  async start() {
    await this.port.open({ baudRate: 9600 }); this.w = this.port.writable.getWriter(); this.r = this.port.readable.getReader();
    this.pump = (async () => { try { for (;;) { const { value, done } = await this.r.read(); if (done) break; this.buf.push(...value); this.wake?.(); } } catch { /* unplugged */ } this.gone = true; this.wake?.(); })();
    await this.send([ESC, 0x61]); await this.send([ESC, 0x65]); try { await this.until(b => b[0] === ESC && b[1] === 0x79 && 2, 2000); } catch (e) { await this.close(); throw new Error('No reply from the card writer. Check it is an MSR206 or MSR605 type.'); }
  }
  send(b) { return this.w.write(new Uint8Array(b)); }
  async until(test, ms) { const end = Date.now() + ms; for (;;) { const n = test(this.buf); if (n) return this.buf.splice(0, n); if (this.gone) throw new Error('The card writer was unplugged.'); if (Date.now() > end) throw new Error('timeout'); await new Promise(r => { this.wake = r; setTimeout(r, 100); }); } }
  async coercivity(high) { this.buf = []; await this.send([ESC, high ? 0x78 : 0x79]); await this.status(3000); }
  async status(ms) { const r = await this.until(b => { const i = b.indexOf(ESC); return i >= 0 && b.length >= i + 2 && i + 2; }, ms); return String.fromCharCode(r.at(-1)); }
  // Waits for a swipe. Empty tracks are left out of the command, so the writer does not touch them.
  async write(tracks, ms = 30000) {
    this.buf = []; const body = tracks.flatMap((t, i) => (t ? [ESC, i + 1, ...enc(t)] : [])); if (!body.length) throw new Error('There is no track data to write.');
    await this.send([ESC, 0x77, ESC, 0x73, ...body, 0x3f, 0x1c]); let s; try { s = await this.status(ms); } catch (e) { await this.send([ESC, 0x61]); throw e.message === 'timeout' ? new Error('No card was swiped.') : e; }
    if (s !== '0') throw new Error({ 1: 'The card was not written properly. Swipe again.', 2: 'The writer did not accept the data.', 4: 'The writer did not accept the command.', 9: 'The swipe was not read. Swipe again.' }[s] || `The writer reported error ${s}.`);
  }
  async read(ms = 30000) {
    this.buf = []; await this.send([ESC, 0x72]); let r; try { r = await this.until(b => { for (let i = 2; i + 3 < b.length + 0; i++) if (b[i] === 0x3f && b[i + 1] === 0x1c && b[i + 2] === ESC) return i + 4; return b.length >= 2 && b[0] === ESC && b[1] !== 0x73 && 2; }, ms); } catch (e) { await this.send([ESC, 0x61]); throw e.message === 'timeout' ? new Error('No card was swiped.') : e; }
    const out = ['', '', '']; let t = -1; for (let i = 2; i < r.length - 4; i++) { if (r[i] === ESC && r[i + 1] >= 1 && r[i + 1] <= 3) { t = r[++i] - 1; continue; } if (r[i] === ESC) { i++; continue; } if (t >= 0 && !(r[i] === 0x3f && r[i + 1] === 0x1c)) out[t] += String.fromCharCode(r[i]); } return out.map(x => x.replace(/^[%;+]/, '').replace(/\?$/, ''));
  }
  async close() { try { await this.r?.cancel(); await this.pump; this.r?.releaseLock(); this.w?.releaseLock(); await this.port.close(); } catch { /* already closed */ } }
}
