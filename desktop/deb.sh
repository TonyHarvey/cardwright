#!/bin/sh
# Turns release/Cardwright-linux-x64 into a .deb. Run after: npm run package -- linux
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version"); R=release/deb; rm -rf "$R"
mkdir -p "$R/DEBIAN" "$R/opt" "$R/usr/bin" "$R/usr/share/applications" "$R/usr/share/mime/packages" "$R/usr/share/icons/hicolor/512x512/apps"
cp -r release/Cardwright-linux-x64 "$R/opt/Cardwright"
ln -s /opt/Cardwright/Cardwright "$R/usr/bin/cardwright"
cp desktop/icon.png "$R/usr/share/icons/hicolor/512x512/apps/cardwright.png"
cat > "$R/usr/share/applications/cardwright.desktop" <<D
[Desktop Entry]
Type=Application
Name=Cardwright
Comment=Design and print ID cards
Exec=/opt/Cardwright/Cardwright %f
Icon=cardwright
Categories=Graphics;Office;
MimeType=application/x-cardwright;application/x-cardpresso;
D
cat > "$R/usr/share/mime/packages/cardwright.xml" <<D
<?xml version="1.0"?><mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
<mime-type type="application/x-cardwright"><comment>Cardwright design</comment><glob pattern="*.cardw"/></mime-type>
<mime-type type="application/x-cardpresso"><comment>cardPresso design</comment><glob pattern="*.card"/></mime-type></mime-info>
D
cat > "$R/DEBIAN/control" <<D
Package: cardwright
Version: $V
Architecture: amd64
Maintainer: Cardwright contributors <noreply@example.com>
Depends: libgtk-3-0t64 | libgtk-3-0, libnss3, libasound2t64 | libasound2, libgbm1, libxss1, libcups2t64 | libcups2
Recommends: pcscd, unixodbc
Section: graphics
Priority: optional
Description: Open source ID card designer
 Designs and prints ID cards from spreadsheets and databases.
D
cat > "$R/DEBIAN/postinst" <<D
#!/bin/sh
set -e
chown root:root /opt/Cardwright/chrome-sandbox
chmod 4755 /opt/Cardwright/chrome-sandbox
update-mime-database /usr/share/mime 2>/dev/null || true
update-desktop-database 2>/dev/null || true
D
chmod 755 "$R/DEBIAN/postinst"
dpkg-deb --root-owner-group -Zxz --build "$R" "release/cardwright_${V}_amd64.deb"
