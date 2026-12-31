// Optional per-design script that works out extra fields for each record. It runs inside QuickJS, a
// separate interpreter with no access to the page, files or network, with time and memory limits,
// so opening someone else's design is safe.
import { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { setCompute } from './model.js';
let Q, vm, current = null, cache = new WeakMap(); export let scriptError = '';
let starting; export const initScripts = () => (starting ??= newQuickJSWASMModuleFromVariant(variant).then(q => { Q = q; }));
function prepare(code) {
  if (!Q || current === code) return; if (vm) { const old = vm, rt = vm.runtime; vm = null; try { old.dispose(); rt.dispose(); } catch { /* the engine is replaced anyway */ } } current = code; cache = new WeakMap(); scriptError = ''; if (!code.trim() || !Q) return;
  const rt = Q.newRuntime(); rt.setMemoryLimit(16 << 20); rt.setMaxStackSize(256 << 10); vm = rt.newContext();
  rt.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 500));
  const r = vm.evalCode(`globalThis.__f = function (record, number) {\n${code}\n}; 0`); if (r.error) { scriptError = why(r.error); vm = Object.assign(vm, { broken: true }); } else r.value.dispose();
}
const why = e => { const d = vm.dump(e); e.dispose(); return /interrupted/.test(d?.message) ? 'The script took too long.' : `${d?.name || 'Error'}: ${d?.message || d}`; };
export function runScript(code, row, index) {
  prepare(code); if (!vm || vm.broken) return { error: scriptError }; vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 250));
  const plain = Object.fromEntries(Object.entries(row).filter(([, v]) => !String(v).startsWith('data:')));
  const r = vm.evalCode(`JSON.stringify(__f(${JSON.stringify(plain).replace(/\u2028|\u2029/g, '')}, ${index + 1}) ?? {})`); if (r.error) return { error: why(r.error) };
  let o; try { o = JSON.parse(vm.getString(r.value)); } catch { o = null; } r.value.dispose(); if (!o || typeof o !== 'object' || Array.isArray(o)) return { error: 'The script must return fields, such as return { Full: "..." }.' };
  return { fields: Object.fromEntries(Object.entries(o).slice(0, 200).map(([k, v]) => [k, v == null ? '' : String(v)])) };
}
setCompute((doc, row, index) => {
  if (!doc.script?.trim() || !row || !Q) return row; prepare(doc.script); const hit = cache.get(row); if (hit && hit.i === index) return hit.row;
  const r = runScript(doc.script, row, index); scriptError = r.error || ''; const out = r.fields ? { ...row, ...r.fields } : row; cache.set(row, { i: index, row: out }); return out;
});
