// The Tools menu: encoding, scripts, auto-print, print server, users and the activity log.
import { merge, fullRow, checkTrack, TRACKS } from './model.js';
import { initScripts, runScript } from './script.js';
import { MagWriter } from './magstripe.js';
import { makePdf, makePngs, printCards } from './output.js';
import { toCsv } from './data.js';

export function installTools(app) {
  const { h, dialog, field, toast, alertBox, commit, refresh, download, ask } = app, D = window.desktop, doc = () => app.doc;
  const said = e => String(e?.message || e).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, ''), today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const nameOf = (r, i) => { const v = doc().data.columns.map(c => String(r?.[c] ?? '')).filter(x => x && !/^data:|^asset:/.test(x)).slice(0, 2).join(' '); return v || `record ${i + 1}`; };
  const setCells = (i, cells) => { const cols = [...doc().data.columns]; for (const c of Object.keys(cells)) if (!cols.includes(c)) cols.push(c); const rows = [...doc().data.rows]; rows[i] = { ...rows[i], ...cells }; doc().data = { columns: cols, rows }; };
  const sel = (v, opts, on) => h('select', { onchange: e => on(e.target.value) }, Object.entries(opts).map(([k, l]) => h('option', { value: k, selected: k === String(v) }, l)));

  // ---------- Activity log ----------
  // The desktop app keeps it in a file with the signed-in user. The browser keeps the last 2,000 entries for this browser.
  const log = (action, detail = '') => { if (D) return void D.log(action, doc().name, detail).catch(() => {}); try { const a = JSON.parse(localStorage.cardwrightLog || '[]'); a.push({ time: new Date().toISOString(), user: '', action, design: doc().name, detail }); localStorage.cardwrightLog = JSON.stringify(a.slice(-2000)); } catch { /* storage unavailable */ } };
  async function showLog() {
    let a; try { a = D ? await D.entries() : JSON.parse(localStorage.cardwrightLog || '[]').reverse(); } catch (e) { return alertBox('Activity log', said(e)); }
    const cols = ['Time', 'User', 'Action', 'Design', 'Detail'], rows = a.map(e => ({ Time: new Date(e.time).toLocaleString('en-GB'), User: e.user, Action: e.action, Design: e.design, Detail: e.detail }));
    await dialog('Activity log', [rows.length ? h('div', { className: 'logbox' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map(c => h('th', {}, c)))), h('tbody', {}, rows.slice(0, 500).map(r => h('tr', {}, cols.map(c => h('td', { className: 'pad' }, r[c]))))))) : h('p', { className: 'dim' }, 'Nothing has been recorded yet.'), rows.length > 500 && h('p', { className: 'dim' }, `Showing the latest 500 of ${rows.length}. Export has them all.`)], [rows.length && h('button', { className: 'box', onclick: () => download(toCsv(cols, rows), 'activity log.csv', 'text/csv') }, 'Export CSV')].filter(Boolean), 'Close');
  }

  // ---------- Script ----------
  async function scriptDialog() {
    await initScripts();
    const t = h('textarea', { value: doc().script || '', spellcheck: false, className: 'code', placeholder: "return {\n  'Full name': record['First name'] + ' ' + record.Surname,\n  Expires: Number(record.Issued.slice(0, 4)) + 2\n};" }), out = h('pre', {});
    const test = () => { if (!t.value.trim()) return (out.textContent = 'No script.'); const r = app.row; if (!r) return (out.textContent = 'Add a record to try the script on.'); const x = runScript(t.value, r, app.rec); out.textContent = x.error || Object.entries(x.fields).map(([k, v]) => `${k}: ${v}`).join('\n') || 'The script returned no fields.'; }; t.oninput = test; test();
    await dialog('Script', [h('p', { className: 'dim' }, 'JavaScript that works out extra fields for each record. Use record.Field or record["Field name"], and number for the record number. Use the results on the card like any other field, for example {Full name}.'), t, h('h3', {}, 'Result for this record'), out], [h('button', { className: 'go', onclick: () => { doc().script = t.value; commit(); app.close(); refresh(); } }, 'Save script')]);
  }

  // ---------- Encoding ----------
  let magKey = 'FFFFFFFFFFFF';
  async function encodeDialog() {
    if (doc().script?.trim()) await initScripts();
    const E = { kind: 'none', value: '', block: 4, hex: false, ...doc().encode }, S = { keyType: 'A', high: true, which: 'one', reader: '', uidField: '' }, rows = () => doc().data.rows;
    const kinds = { none: 'Choose what to write', mag: 'Magnetic stripe, USB writer', ...(D ? { url: 'NFC tag: web address', text: 'NFC tag: text', classic: 'MIFARE Classic: one block', apdu: 'Contact or contactless: custom commands', uid: 'Read card numbers into records' } : {}) };
    const box = h('div', {}), status = h('p', { className: 'big' }), prob = h('p', { className: 'err' }); let stop = false, busy = false, writer = null, readers = [];
    if (D) try { readers = await D.cards('readers'); S.reader = readers.find(r => /contactless|picc|cl\b/i.test(r)) || readers[0] || ''; } catch (e) { prob.textContent = said(e); }
    const value = i => { const r = fullRow(doc(), rows()[i], i); return E.kind === 'mag' ? doc().mag.map(m => merge(m, r, i)) : E.kind === 'url' ? encodeURI(merge(E.value, r, i)).replace(/%25([0-9A-F]{2})/gi, '%$1') : merge(E.value, r, i); };
    const show = () => {
      const chip = !['none', 'mag'].includes(E.kind), T = E.kind === 'apdu' ? 'textarea' : 'input', sample = rows().length && E.kind !== 'none' && E.kind !== 'uid' ? value(Math.max(0, app.rec)) : null;
      box.replaceChildren(...[field('Write', sel(E.kind, kinds, v => { E.kind = v; show(); })), !D && h('p', { className: 'dim' }, 'Chip and contactless cards need the desktop app.'),
        E.kind === 'mag' && [h('p', { className: 'dim' }, 'For MSR206 and MSR605 type writers. The track contents come from the Card tab.'), field('Card type', sel(S.high ? '1' : '0', { 1: 'High coercivity (HiCo)', 0: 'Low coercivity (LoCo)' }, v => (S.high = v === '1'))), !MagWriter.supported && h('p', { className: 'err' }, 'This browser cannot reach USB writers. Use Chrome, Edge or the desktop app.')],
        chip && field('Reader', readers.length ? sel(S.reader, Object.fromEntries(readers.map(r => [r, r])), v => (S.reader = v)) : h('span', { className: 'err' }, 'No reader is connected')),
        ['url', 'text', 'classic', 'apdu'].includes(E.kind) && field(E.kind === 'apdu' ? 'Commands' : 'Data', h(T, { value: E.value, spellcheck: false, placeholder: { url: 'https://example.com/id/{Staff ID}', text: '{Staff ID}', classic: '{Staff ID}', apdu: '00 A4 04 00 07 A0000000031010 => 9000\nEach line is one command in hexadecimal. => is the expected answer.' }[E.kind], oninput: e => { E.value = e.target.value; preview(); } })),
        E.kind === 'classic' && [field('Block', h('input', { type: 'number', min: 1, max: 254, value: E.block, oninput: e => (E.block = +e.target.value) }), sel(S.keyType, { A: 'Key A', B: 'Key B' }, v => (S.keyType = v))), field('Key', h('input', { type: 'password', value: magKey, autocomplete: 'off', oninput: e => (magKey = e.target.value) })), h('label', { className: 'chk' }, h('input', { type: 'checkbox', checked: E.hex, onchange: e => (E.hex = e.target.checked) }), 'The data is hexadecimal'), h('p', { className: 'dim' }, 'The key is not saved with the design. Blocks that hold keys cannot be overwritten.')],
        chip && field('Save number to', sel(S.uidField, { '': E.kind === 'uid' ? 'Card number (new field)' : 'Do not save', ...(E.kind === 'uid' ? {} : { 'Card number': 'Card number' }), ...Object.fromEntries(doc().data.columns.map(c => [c, c])) }, v => (S.uidField = v))),
        E.kind !== 'none' && field('Records', sel(S.which, { one: `Only record ${app.rec + 1}`, all: `All ${rows().length}`, todo: 'Not encoded yet' }, v => (S.which = v))), sample !== null && h('p', { className: 'dim', id: 'encPrev' })].flat(2).filter(Boolean)); preview(); go.hidden = E.kind === 'none';
    };
    const preview = () => { const p = box.querySelector('#encPrev'); if (!p) return; const v = value(Math.max(0, app.rec)); p.textContent = `This record: ${Array.isArray(v) ? v.map((x, i) => x && `track ${i + 1} ${x}`).filter(Boolean).join(', ') || 'no track data' : v || 'nothing'}`; };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    async function run() {
      if (!rows().length) return void (prob.textContent = 'Add a record first.'); doc().encode = { kind: E.kind, value: E.value, block: E.block, hex: E.hex }; commit('encode');
      const list = S.which === 'one' ? [app.rec] : rows().map((_, i) => i).filter(i => S.which === 'all' || !String(rows()[i].Encoded ?? '')); if (!list.length) return void (prob.textContent = 'Every record is already encoded.');
      busy = true; stop = false; go.disabled = true; box.inert = true; prob.textContent = ''; let done = 0, last = null;
      try {
        if (E.kind === 'mag') { for (const i of list) value(i).forEach((t, n) => { const bad = t && checkTrack(n, t); if (bad) throw new Error(`Record ${i + 1}, track ${n + 1} ${bad}.`); }); writer ??= await MagWriter.open(); await writer.coercivity(S.high); }
        else if (!S.reader) throw new Error('No reader is connected.');
        for (const i of list) {
          const who = nameOf(rows()[i], i);
          for (;;) {
            if (stop) return; status.textContent = E.kind === 'mag' ? `Swipe the card for ${who}` : `Put the card for ${who} on the reader`;
            try {
              if (E.kind === 'mag') { await writer.write(value(i)); setCells(i, { Encoded: today() }); }
              else {
                const c = await D.cards('present', S.reader); if (!c) { last = null; await wait(350); continue; } if (last !== null && c.uid === last) { status.textContent = `Take that card off, then put the card for ${who} on the reader`; await wait(350); continue; }
                const r = await D.cards('encode', { reader: S.reader, kind: E.kind, value: value(i), block: E.block, hex: E.hex, key: magKey, keyType: S.keyType, expect: c.uid }); last = c.uid; const cells = E.kind === 'uid' ? {} : { Encoded: today() }; const f = S.uidField || (E.kind === 'uid' ? 'Card number' : ''); if (f) cells[f] = r.uid; setCells(i, cells);
              }
              commit('encode'); refresh(); log(E.kind === 'uid' ? 'Read card number' : 'Encoded card', who); done++; prob.textContent = ''; break;
            } catch (e) { prob.textContent = `${said(e)} Try ${who} again.`; if (/unplugged|not connected|not running/.test(said(e))) throw e; last = null; await wait(1200); }
          }
        }
        status.textContent = `Finished ${done} card${done === 1 ? '' : 's'}.`;
      } catch (e) { status.textContent = ''; prob.textContent = e.name === 'NotFoundError' ? 'No writer was chosen.' : said(e); } finally { busy = false; go.disabled = false; box.inert = false; if (stop) status.textContent = `Stopped after ${done}.`; }
    }
    const go = h('button', { className: 'go', onclick: run }, 'Start'); show();
    await dialog('Encode cards', [box, status, prob], [go], 'Close'); stop = true; doc().encode = { kind: E.kind, value: E.value, block: E.block, hex: E.hex }; const end = async () => { while (busy) await wait(200); await writer?.close(); }; end();
  }

  // ---------- Auto-print ----------
  let watch = null; const stopWatch = () => { clearInterval(watch?.timer); watch = null; app.status(''); };
  async function autoPrint() {
    if (!D) return alertBox('Auto-print', 'Auto-print needs the desktop app, because browsers always ask before printing.');
    if (watch) return dialog('Auto-print', [h('p', {}, `Watching for new records. ${watch.count} printed so far.`)], [h('button', { className: 'go', onclick: () => { stopWatch(); app.close(); toast('Auto-print is off.'); } }, 'Stop')], 'Keep watching');
    if (!app.source) return alertBox('Auto-print', 'Connect to a database or Google Sheet from Records first. Auto-print then prints a card for each new record that appears there.');
    const printers = await D.printers(), v = await ask('Auto-print', [['key', 'Unique field', '', 'select', Object.fromEntries(doc().data.columns.map(c => [c, c]))], ['every', 'Check every', '', 'select', { 15: '15 seconds', 60: 'Minute', 300: '5 minutes' }], ['device', 'Printer', '', 'select', { '': 'Default printer', ...Object.fromEntries(printers.map(p => [p.name, p.label])) }]], 'Records already loaded are not printed. New ones print straight away using this design.'); if (!v) return;
    const seen = new Set(doc().data.rows.map(r => String(r[v.key]))), w = (watch = { count: 0, timer: 0 }); let on = false;
    const tick = async () => {
      if (on || watch !== w) return; on = true;
      try { const t = await app.source(), fresh = t.rows.filter(r => String(r[v.key] ?? '') !== '' && !seen.has(String(r[v.key]))); if (watch !== w) return; if (fresh.length) { const at = doc().data.rows.length; doc().data = { columns: doc().data.columns, rows: [...doc().data.rows, ...fresh] }; fresh.forEach(r => seen.add(String(r[v.key]))); const [nj, moveOn] = numbered(fresh.map((row, i) => ({ row, index: at + i }))); await printCards(app.printDoc(), nj, { layout: 'card', sides: app.sides(), dpi: 300, device: v.device, silent: true }); moveOn(); w.count += fresh.length; commit(); refresh(); log('Auto-printed', fresh.map((r, i) => nameOf(r, at + i)).join('; ')); } app.status(`Auto-print on, ${w.count} printed`); }
      catch (e) { app.status(`Auto-print: ${said(e)}`); } finally { on = false; }
    };
    w.timer = setInterval(tick, v.every * 1000); w.tick = tick; app.status('Auto-print on'); toast('Auto-print is on. Keep Cardwright open.');
  }

  // ---------- Print server ----------
  async function serverDialog() {
    if (!D) return alertBox('Print server', 'The print server needs the desktop app.'); let c; try { c = await D.server('get'); } catch (e) { return alertBox('Print server', said(e)); }
    const printers = await D.printers(), port = h('input', { type: 'number', value: c.port, min: 1024, max: 65535 }), lan = h('input', { type: 'checkbox', checked: c.lan }), dev = sel(c.device, { '': 'Default printer', ...Object.fromEntries(printers.map(p => [p.name, p.label])) }, () => {}), prob = h('p', { className: 'err' });
    const act = async (w, a) => { try { c = await D.server(w, a); jobDevice = c.device; app.close(); setTimeout(serverDialog); } catch (e) { prob.textContent = said(e); } };
    await dialog('Print server', [h('p', {}, c.on ? 'Running. Other software can now send records to be printed with the design that is open here.' : 'Lets other software send records to be printed with the design that is open here.'), field('Port', port), field('Printer', dev), h('label', { className: 'chk' }, lan, 'Allow other computers on the network'), h('p', { className: 'dim' }, 'Traffic is not encrypted, so only allow this on a network you trust.'), h('h3', {}, 'Example'), h('pre', {}, `curl http://localhost:${c.port}/print \\\n  -H "Authorization: Bearer ${c.token}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"records":[{"First name":"Amira"}],"output":"print"}'`), h('p', { className: 'dim' }, 'output can be print, pdf or png. Send photos as data: addresses.'), prob], [h('button', { className: 'box', onclick: () => act('key') }, 'New access key'), c.on ? h('button', { className: 'go', onclick: () => act('stop') }, 'Stop') : h('button', { className: 'go', onclick: () => act('start', { port: +port.value, lan: lan.checked, device: dev.value }) }, 'Start')], 'Close');
  }
  // Gives each card the next counter number, and returns what to call once they have printed.
  const numbered = js => { if (!JSON.stringify(doc().layouts).includes('{counter')) return [js, () => {}]; const c = doc().counter || 1; return [js.map((j, i) => ({ ...j, row: { ...j.row, counter: c + i } })), () => { doc().counter = c + js.length; commit(); refresh(); }]; };
  let jobDevice = '';
  D?.onJob(async job => {
    const d = app.printDoc(true), base = { layout: 'card', sides: app.sides(), dpi: 300 }; if (job.status) return { bytes: new TextEncoder().encode(JSON.stringify({ design: d.name, fields: d.data.columns })), mime: 'application/json' };
    const jobs = job.records.flatMap((row, index) => Array.from({ length: job.copies }, () => ({ row, index }))); log(`Print server ${job.output}`, job.records.map(nameOf).join('; '));
    if (job.output === 'pdf') return { bytes: await makePdf(d, jobs, base), mime: 'application/pdf' }; if (job.output === 'png') return makePngs(d, jobs, base);
    const [nj, moveOn] = numbered(jobs); await printCards(d, nj, { ...base, device: jobDevice, silent: true }); moveOn(); return { printed: jobs.length };
  });

  // ---------- Users ----------
  const ROLE = { admin: 'Administrator', designer: 'Designer', operator: 'Operator' }; let me = null;
  function apply(s) { me = s.user; const op = s.enabled && s.user?.role === 'operator'; document.body.classList.toggle('operator', op); app.setOperator(op); app.who(s.enabled && s.user ? s.user.name : ''); }
  async function gate() {
    if (!D) return; let s = await D.auth('state'); if (!s.enabled || s.user) return apply(s);
    const name = h('input', { autocomplete: 'off' }), pw = h('input', { type: 'password', autocomplete: 'off' }), prob = h('p', { className: 'err' }), shade = h('div', { id: 'signin' }, h('form', { onsubmit: async e => { e.preventDefault(); try { apply(await D.auth('login', { name: name.value, password: pw.value })); shade.remove(); } catch (x) { prob.textContent = said(x); pw.value = ''; pw.focus(); } } }, h('h2', {}, 'Sign in to Cardwright'), field('Name', name), field('Password', pw), prob, h('button', { className: 'go full' }, 'Sign in')));
    document.body.append(shade); name.focus(); await new Promise(r => { const t = setInterval(() => { if (!shade.isConnected) { clearInterval(t); r(); } }, 100); });
  }
  async function users() {
    if (!D) return alertBox('Users', 'User accounts need the desktop app.'); let s = await D.auth('state');
    const list = h('div', {}), name = h('input', { autocomplete: 'off' }), pw = h('input', { type: 'password', autocomplete: 'new-password' }), prob = h('p', { className: 'err' }); let role = s.enabled ? 'operator' : 'admin';
    const act = async (w, a) => { prob.textContent = ''; try { s = await D.auth(w, a); apply(s); name.value = pw.value = ''; show(); if (s.enabled && !s.user) { app.close(); gate(); } } catch (e) { prob.textContent = said(e); } }, roleBox = sel(role, ROLE, v => (role = v));
    const show = () => list.replaceChildren(...(s.names.length ? s.names.map(u => h('div', { className: 'layer' }, h('button', { className: 'nm', onclick: () => { name.value = u.name; role = roleBox.value = u.role; pw.focus(); } }, `${u.name}, ${ROLE[u.role].toLowerCase()}`), me?.role === 'admin' && h('button', { onclick: () => act('remove', u.name) }, 'Remove'))) : [h('p', {}, 'No users yet, so anyone who opens Cardwright can do everything. Add an administrator to turn on sign-in.')])); show();
    const admin = !s.enabled || me?.role === 'admin';
    await dialog('Users', [list, admin && h('h3', {}, 'Add or change a user'), admin && field('Name', name), admin && field('Role', roleBox), admin && field('Password', pw), h('p', { className: 'dim' }, 'Operators fill in records and print. Designers can also change the design and data source. Administrators also manage users, the print server and the log. This controls the app itself, not the files: someone with full access to this computer can still open its folders.'), prob], [s.user && h('button', { className: 'box', onclick: async () => { app.close(); apply(await D.auth('logout')); gate(); } }, 'Sign out'), admin && h('button', { className: 'go', onclick: () => act('save', { name: name.value, role, password: pw.value }) }, 'Save user')].filter(Boolean), 'Close');
  }
  return { log, showLog, scriptDialog, encodeDialog, autoPrint, serverDialog, users, gate, ROLES: ROLE, get watch() { return watch; }, items: () => [['Encode cards…', encodeDialog], ['Script…', scriptDialog], ['Auto-print…', autoPrint], ['Print server…', serverDialog], null, ['Users…', users], ['Activity log…', showLog]], TRACKS };
}
