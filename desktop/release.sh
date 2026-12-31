#!/bin/sh
# Builds every download for a release, plus update.json, into release/publish. Needs nsis and dpkg-deb.
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version"); P=release/publish; rm -rf release; mkdir -p "$P"
npm run package
cp README.md THIRD-PARTY.txt release/Cardwright-win32-x64/
sh desktop/deb.sh
makensis -V2 -DVERSION="$V" desktop/installer.nsi
mv release/Cardwright-Setup.exe "release/cardwright_${V}_amd64.deb" "$P/"
cp dist/cardwright.html "$P/"
node -e '
const fs = require("fs"), c = require("crypto"), [v, p] = process.argv.slice(1), f = name => { const b = fs.readFileSync(p + "/" + name); return { name, sha256: c.createHash("sha256").update(b).digest("hex"), size: b.length }; };
const s = fs.readFileSync("CHANGELOG.md", "utf8").split(/^## /m).slice(1), m = s.find(x => x.split("\n")[0].trim() === v); if (!m) throw new Error("CHANGELOG.md has no section for " + v);
const notes = m.split("\n").slice(1).join("\n").trim(); fs.writeFileSync(p + "/update.json", JSON.stringify({ version: v, notes, files: { win32: f("Cardwright-Setup.exe"), linux: f("cardwright_" + v + "_amd64.deb") } }, null, 1)); fs.writeFileSync("release/notes.md", notes + "\n");
' "$V" "$P"
ls -l "$P"
