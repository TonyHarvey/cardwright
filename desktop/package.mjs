// Builds portable Windows and Linux folders in release/. Usage: npm run package [-- win32 linux]
import { packager } from '@electron/packager';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const dir = fileURLToPath(new URL('..', import.meta.url)), platform = process.argv.slice(2);
// koffi ships one compiled library per system, and npm only fetches the one for this computer.
const native = [async ({ buildPath, platform, arch }) => {
  const v = JSON.parse(readFileSync(join(dir, 'node_modules/koffi/package.json'))).version, to = join(buildPath, 'node_modules/@koromix'), name = `koffi-${platform}-${arch}`; rmSync(to, { recursive: true, force: true }); mkdirSync(join(to, name), { recursive: true });
  const f = execFileSync('npm', ['pack', `@koromix/${name}@${v}`, '--silent'], { cwd: to, encoding: 'utf8', shell: process.platform === 'win32' }).trim().split('\n').at(-1); execFileSync('tar', ['xzf', f, '-C', name, '--strip-components=1'], { cwd: to }); rmSync(join(to, f));
}];
const r = await packager({ dir, name: 'Cardwright', executableName: 'Cardwright', out: dir + 'release', overwrite: true, asar: { unpack: '**/*.node' }, afterCopy: native, prune: true, arch: 'x64', platform: platform.length ? platform : ['win32', 'linux'], icon: dir + 'desktop/icon.ico', ignore: [/^\/(src|test|vendor|release|build\.mjs|\.git|docker|docs|README|CHANGELOG|package-lock)/], appCopyright: 'MIT licence' });
// English spelling data is enough; the other language packs add about 40 MB.
for (const p of r) for (const f of readdirSync(`${p}/locales`)) if (!/^en-(GB|US)\.pak$/.test(f)) rmSync(`${p}/locales/${f}`);
console.log(r.join('\n'));
